// Backoffice authentication.
//
// - Accounts in the database, passwords hashed with PBKDF2-SHA256 (100k rounds, random salt)
// - Sessions: random 256-bit token in an HttpOnly/Secure cookie; only its SHA-256 hash is stored,
//   so a leaked database can't be used to log in. Sessions expire and can be revoked.
// - CSRF token per session, required on every backoffice API call
// - Brute-force protection: per-IP rate limit + per-account lockout
// - Optional 2FA (TOTP, works with Google Authenticator / Authy / 2FAS)
// - Roles: owner (everything) and staff (orders + products)

const enc = new TextEncoder();
const COOKIE = "__Host-tm_sess";
const SESSION_DAYS = 14;
const PBKDF2_ROUNDS = 100_000; // max allowed by Workers WebCrypto
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
const MAX_FAILS_ALL_IPS = 40; // per email per hour, all connections together

// ---------- small crypto helpers ----------
export const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const randomToken = (bytes = 32) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));

export function safeEqual(a, b) {
  a = String(a); b = String(b);
  let r = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return r === 0;
}

async function pbkdf2(password, saltHex, rounds) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const salt = Uint8Array.from(saltHex.match(/../g), (h) => parseInt(h, 16));
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds }, key, 256));
}

export async function hashPassword(password) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return `pbkdf2$${PBKDF2_ROUNDS}$${salt}$${await pbkdf2(password, salt, PBKDF2_ROUNDS)}`;
}

async function verifyPassword(password, stored) {
  const [, rounds, salt, hash] = String(stored).split("$");
  if (!hash) return false;
  return safeEqual(await pbkdf2(password, salt, +rounds), hash);
}
// Used when the email doesn't exist, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = `pbkdf2$${PBKDF2_ROUNDS}$00000000000000000000000000000000$0`;

export function passwordProblem(pw) {
  if (typeof pw !== "string" || pw.length < 10) return "Password must be at least 10 characters.";
  if (pw.length > 200) return "Password is too long.";
  if (/^(.)\1+$/.test(pw) || /^(0123456789|1234567890|azertyuiop|qwertyuiop|password\d*|motdepasse\d*)$/i.test(pw))
    return "Password is too simple.";
  return null;
}

// ---------- rate limiting (stored in D1) ----------
async function recentCount(db, key, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare(`SELECT COUNT(*) AS n FROM rate_limits WHERE key = ? AND ts > ?`).bind(key, now - windowSec).first();
  return row.n;
}
async function record(db, ...keys) {
  const now = Math.floor(Date.now() / 1000);
  await db.batch(keys.map((k) => db.prepare(`INSERT INTO rate_limits (key, ts) VALUES (?, ?)`).bind(k, now)));
}

export async function rateLimited(db, key, max, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM rate_limits WHERE key = ? AND ts > ?`)
    .bind(key, now - windowSec)
    .first();
  if (row.n >= max) return true;
  await db.prepare(`INSERT INTO rate_limits (key, ts) VALUES (?, ?)`).bind(key, now).run();
  if (Math.random() < 0.05) await sweepExpired(db, now);
  return false;
}

// Old rows only slow the database down. Every so often (on ~5% of rate-limited
// requests) drop rate-limit hits older than a day and sign-in rows that can no
// longer be used. A failure here never blocks the request that triggered it.
export async function sweepExpired(db, now = Math.floor(Date.now() / 1000)) {
  const ms = now * 1000;
  try {
    await db.batch([
      db.prepare(`DELETE FROM rate_limits WHERE ts < ?`).bind(now - 86400),
      db.prepare(`DELETE FROM sessions WHERE expires_at < ?`).bind(ms),
      db.prepare(`DELETE FROM login_challenges WHERE expires_at < ?`).bind(ms),
      db.prepare(`DELETE FROM oauth_codes WHERE expires_at < ?`).bind(ms),
      db.prepare(`DELETE FROM oauth_tokens WHERE COALESCE(refresh_expires_at, expires_at) < ?`).bind(ms),
    ]);
  } catch (e) {
    console.error("sweepExpired", e);
  }
}

export const clientIp = (request) => request.headers.get("CF-Connecting-IP") || "local";

// ---------- audit log ----------
export async function audit(db, user, action, detail = "", ip = "") {
  await db
    .prepare(`INSERT INTO audit_log (user_id, user_email, action, detail, ip) VALUES (?, ?, ?, ?, ?)`)
    .bind(user?.id ?? null, user?.email ?? "", action, String(detail).slice(0, 300), ip)
    .run();
}

// ---------- TOTP (RFC 6238) ----------
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function newTotpSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  let bits = "", out = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
function b32decode(s) {
  let bits = "";
  for (const c of s.replace(/=+$/, "").toUpperCase()) bits += B32.indexOf(c).toString(2).padStart(5, "0");
  const out = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return out;
}
async function totpAt(secret, step) {
  const key = await crypto.subtle.importKey("raw", b32decode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const msg = new ArrayBuffer(8);
  new DataView(msg).setUint32(4, step);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const o = h[19] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, "0");
}
// Returns the matched time step (to block reuse) or null.
export async function checkTotp(secret, code, lastStep = 0) {
  code = String(code || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return null;
  const now = Math.floor(Date.now() / 30000);
  for (const step of [now - 1, now, now + 1]) {
    if (step <= lastStep) continue;
    if (safeEqual(await totpAt(secret, step), code)) return step;
  }
  return null;
}
// Recovery codes: 8 one-time codes shown once when two-step sign-in is turned on, for a lost phone.
// Only their hashes are stored. Format: abcd-efgh.
const RC = "abcdefghjkmnpqrstuvwxyz23456789";
export async function newRecoveryCodes() {
  const codes = Array.from({ length: 8 }, () => {
    const b = crypto.getRandomValues(new Uint8Array(8));
    const s = [...b].map((x) => RC[x % RC.length]).join("");
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
  return { codes, stored: JSON.stringify(await Promise.all(codes.map((c) => sha256(c)))) };
}
// The second factor: a code from the app (returns { step }) or an unused recovery code (used up here).
export async function checkSecondFactor(db, user, code) {
  const step = await checkTotp(user.totp_secret, code, user.totp_last_step);
  if (step) return { step };
  const c = String(code || "").trim().toLowerCase();
  if (!/^[a-z0-9]{4}-[a-z0-9]{4}$/.test(c)) return null;
  let list = [];
  try { list = JSON.parse(user.recovery || "[]"); } catch {}
  const h = await sha256(c);
  if (!list.includes(h)) return null;
  // Guarded update: two sign-ins racing with the same code can't both use it.
  const r = await db.prepare(`UPDATE users SET recovery = ? WHERE id = ? AND recovery = ?`).bind(JSON.stringify(list.filter((x) => x !== h)), user.id, user.recovery).run();
  if (!r.meta.changes) return null;
  await audit(db, user, "2fa.recovery_used", `${list.length - 1} left`);
  return { step: user.totp_last_step || 0, recovery: true };
}

export const totpUri = (secret, email, issuer) =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;

// ---------- accounts ----------
export async function countUsers(db) {
  return (await db.prepare(`SELECT COUNT(*) AS n FROM users`).first()).n;
}

export async function createUser(db, { email, name, password, role, mustChange = false }) {
  email = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) throw new Error("Invalid email.");
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  if (await db.prepare(`SELECT id FROM users WHERE email = ?`).bind(email).first()) throw new Error("This email is already in use.");
  // New accounts get one of the five roles (src/roles.js); "staff" only remains on accounts made before roles existed.
  if (!["owner", "admin", "inventory", "orders", "content"].includes(role)) throw new Error("Choose a role.");
  return db
    .prepare(`INSERT INTO users (email, name, role, pass_hash, must_change) VALUES (?, ?, ?, ?, ?) RETURNING id, email, name, role`)
    .bind(email, String(name || "").trim().slice(0, 60) || email.split("@")[0], role, await hashPassword(password), mustChange ? 1 : 0)
    .first();
}

// Step 2 of a 2FA login: the password was already checked, we only need the code.
async function loginWithChallenge(db, challenge, code, ip) {
  const hash = await sha256(String(challenge));
  const row = await db.prepare(`SELECT * FROM login_challenges WHERE token_hash = ?`).bind(hash).first();
  if (!row || row.expires_at < Date.now() || row.attempts >= 5) {
    if (row) await db.prepare(`DELETE FROM login_challenges WHERE token_hash = ?`).bind(hash).run();
    return { error: "Login session expired. Please start again." };
  }
  const user = await db.prepare(`SELECT * FROM users WHERE id = ?`).bind(row.user_id).first();
  const f = user && user.totp_enabled && (await checkSecondFactor(db, user, code));
  const step = f && f.step;
  if (!f) {
    await db.prepare(`UPDATE login_challenges SET attempts = attempts + 1 WHERE token_hash = ?`).bind(hash).run();
    if (user) await audit(db, user, "login.bad2fa", "", ip);
    return { error: "Incorrect 2FA code.", challenge, email: user?.email };
  }
  await db.batch([
    db.prepare(`DELETE FROM login_challenges WHERE token_hash = ?`).bind(hash),
    db.prepare(`UPDATE users SET totp_last_step = ?, failed_count = 0, locked_until = NULL, last_login = datetime('now') WHERE id = ?`).bind(step, user.id),
  ]);
  await audit(db, user, "login.ok", "2FA", ip);
  return { user };
}

// Returns { user } on success, or { error, challenge? } (challenge = password OK, now ask the 2FA code).
export async function login(db, { email, password, code, challenge }, ip, { silent = false } = {}) {
  email = String(email || "").trim().toLowerCase();
  if (await rateLimited(db, `login-ip:${ip}`, 10, 15 * 60))
    return { error: "Too many attempts. Try again in 15 minutes." };
  if (challenge) return loginWithChallenge(db, challenge, code, ip);

  const user = await db.prepare(`SELECT * FROM users WHERE email = ?`).bind(email).first();
  // Lockout is per email AND connection: an attacker who knows your email only locks themselves out,
  // not you. A wider cap per email (all connections together) still stops large-scale guessing.
  // Same message whether or not the account exists, so nobody can probe which emails have accounts.
  const kUserIp = `fail:${email}|${ip}`, kUser = `fail:${email}`;
  if ((await recentCount(db, kUserIp, LOCK_MINUTES * 60)) >= MAX_FAILS || (await recentCount(db, kUser, 3600)) >= MAX_FAILS_ALL_IPS) {
    await verifyPassword(String(password || ""), DUMMY_HASH);
    return { error: "Too many attempts. Try again in 15 minutes." };
  }
  const ok = await verifyPassword(String(password || ""), user ? user.pass_hash : DUMMY_HASH);
  if (!user || !ok) {
    await record(db, kUserIp, kUser);
    if (user) await audit(db, user, "login.failed", "", ip);
    return { error: "Incorrect email or password." };
  }
  if (user.totp_enabled) {
    if (!code) {
      if (silent) return { error: "2FA code required", need2fa: true };
      const token = randomToken();
      await db
        .prepare(`INSERT INTO login_challenges (token_hash, user_id, expires_at) VALUES (?, ?, ?)`)
        .bind(await sha256(token), user.id, Date.now() + 5 * 60000)
        .run();
      return { challenge: token, email: user.email };
    }
    const f = await checkSecondFactor(db, user, code);
    if (!f) {
      await audit(db, user, "login.bad2fa", "", ip);
      return { error: "Incorrect 2FA code.", need2fa: true };
    }
    await db.prepare(`UPDATE users SET totp_last_step = ? WHERE id = ?`).bind(f.step, user.id).run();
  }
  await db.prepare(`UPDATE users SET failed_count = 0, locked_until = NULL${silent ? "" : ", last_login = datetime('now')"} WHERE id = ?`).bind(user.id).run();
  if (!silent) await audit(db, user, "login.ok", "", ip);
  return { user };
}

// ---------- sessions ----------
export async function startSession(db, user, request) {
  const token = randomToken();
  const csrf = randomToken(24);
  const expires = Date.now() + SESSION_DAYS * 86400000;
  await db
    .prepare(`INSERT INTO sessions (token_hash, user_id, csrf, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(await sha256(token), user.id, csrf, expires, clientIp(request), (request.headers.get("User-Agent") || "").slice(0, 160))
    .run();
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}

// Sessions for the TECHMARE Ops Android app: same table, same revocation (My security › devices),
// but the token travels in an Authorization header instead of a cookie, so no CSRF token is needed.
const APP_SESSION_DAYS = 30;
export async function startAppSession(db, user, request) {
  const token = randomToken();
  const csrf = randomToken(24);
  const ua = `TECHMARE Ops Android${request.headers.get("X-App-Device") ? " · " + request.headers.get("X-App-Device").slice(0, 60) : ""}`;
  await db
    .prepare(`INSERT INTO sessions (token_hash, user_id, csrf, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(await sha256(token), user.id, csrf, Date.now() + APP_SESSION_DAYS * 86400000, clientIp(request), ua)
    .run();
  return token;
}

export const clearCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

function readToken(request) {
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)__Host-tm_sess=([A-Za-z0-9_-]{20,})/);
  return m ? m[1] : null;
}
// The app sends "Authorization: Bearer <token>" (only on /api/admin and /api/app).
function readBearer(request) {
  const m = (request.headers.get("Authorization") || "").match(/^Bearer ([A-Za-z0-9_-]{20,})$/);
  return m ? m[1] : null;
}

// Returns { user, session } or null.
export async function getSession(db, request, { bearer = false } = {}) {
  const bt = bearer ? readBearer(request) : null;
  const token = bt || readToken(request);
  if (!token) return null;
  const row = await db
    .prepare(
      `SELECT s.id AS sid, s.csrf, s.expires_at, u.id, u.email, u.name, u.role, u.must_change, u.totp_enabled
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`
    )
    .bind(await sha256(token))
    .first();
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    await db.prepare(`DELETE FROM sessions WHERE id = ?`).bind(row.sid).run();
    return null;
  }
  const { sid, csrf, expires_at, ...user } = row;
  return { user, session: { id: sid, csrf, bearer: !!bt } };
}

export async function endSession(db, request) {
  const token = readBearer(request) || readToken(request);
  if (token) await db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(await sha256(token)).run();
}

// Same-origin check for form posts (login/logout/setup).
export function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return request.headers.get("Sec-Fetch-Site") !== "cross-site";
  return origin === new URL(request.url).origin;
}
