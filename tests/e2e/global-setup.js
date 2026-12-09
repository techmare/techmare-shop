// Runs once, after the local store is up: owner account, delivery fee, demo catalogue.
import { writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { BASE, STATE_FILE, OWNER } from "./helpers.js";

const SETUP_KEY = "e2e-setup-key-local-only";

export default async function globalSetup() {
  const form = new URLSearchParams({ setup_key: SETUP_KEY, name: OWNER.name, email: OWNER.email, password: OWNER.password });
  const r = await fetch(`${BASE}/admin/setup`, { method: "POST", body: form, redirect: "manual", headers: { origin: BASE } });
  const cookie = (r.headers.get("set-cookie") || "").split(";")[0];
  if (!cookie) throw new Error(`Owner setup failed (HTTP ${r.status})`);
  const page = await (await fetch(`${BASE}/admin`, { headers: { cookie } })).text();
  const csrf = (page.match(/"csrf":"([^"]+)"/) || [])[1];
  if (!csrf) throw new Error("No CSRF token on /admin");
  writeFileSync(STATE_FILE, JSON.stringify({ cookie, csrf }));

  const api = (method, path, body) =>
    fetch(`${BASE}/api/admin${path}`, { method, headers: { cookie, origin: BASE, "x-csrf-token": csrf, "content-type": "application/json" }, body: body && JSON.stringify(body) }).then((x) => x.json());

  // Same delivery rule as the live store: 40 DH everywhere.
  await api("PUT", "/settings", { delivery_default: 40, delivery_free_over: "", delivery_cities: "" });

  // The demo catalogue loads two products per call.
  for (let i = 0; i < 40; i++) {
    const d = await api("POST", "/demo");
    if (d.loaded >= d.total && !d.photos_to_optimise) break;
  }

  // A used unit is only for sale with photos of that unit (demo drawings don't count). The tests buy used items,
  // so all but one become "real" here; the Nikon Z6 II stays a demo unit to test the "photos coming" state.
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/e2e --command "UPDATE products SET demo = 0 WHERE condition = 'occasion' AND slug != 'nikon-z6-ii'"`, { stdio: "ignore" });
  await api("PUT", "/settings", { delivery_default: 40, delivery_free_over: "", delivery_cities: "" }); // refreshes the store's cache
}
