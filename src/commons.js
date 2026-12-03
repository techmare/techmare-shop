// Free-licensed product photos from Wikimedia Commons.
// Licence and author are read live from the Commons API at import time, and anything that is not
// a free licence (CC0, CC BY, CC BY-SA, public domain) is rejected. The credit is saved with the photo
// and shown under it on the product page, as those licences require.

const API = "https://commons.wikimedia.org/w/api.php";
const UA = "TechmareShop/1.0 (online store; product photos with attribution)";
const FREE = /^(cc0|cc[ -]by(-sa)?[ -]?\d(\.\d)?|cc[ -]by(-sa)?$|public domain|pd\b|no restrictions)/i;

// Hand-picked files for some demo products, plus a search for the others.
// `must` keeps only file names that actually name the product (so "photos taken WITH a GoPro" are skipped).
export const PHOTO_HINTS = {
  "A7 IV (boîtier nu)": { titles: ["File:Sony A7 IV (ILCE-7M4) - by Henry Söderlund (51739988735).jpg", "File:Sony.alpha.7IV.G-Master.24-105mm.DSC00141.jpg"], q: "Sony ILCE-7M4", must: /7m4|a7 ?iv|7iv/i },
  "EOS R6": { titles: ["File:Canon EOS R6 15.jpg", "File:Canon EOS R6 16.jpg"], q: "Canon EOS R6 camera", must: /eos r6(?! ?mark)/i },
  "Z6 II": { titles: ["File:Nikon Z 6 II with Nikkor Z 24-70mm F4 S - by Henry Söderlund (50573312713).jpg"], q: "Nikon Z 6II", must: /z ?6 ?ii|z6ii/i },
  "X-T4": { titles: ["File:Fujifilm X-T4 29 apr 2020a.jpg"], q: "Fujifilm X-T4", must: /x-?t4/i },
  "EOS 2000D + 18-55mm": { q: "Canon EOS 2000D", must: /2000d|rebel t7|kiss x90/i },
  "ZV-E10 + 16-50mm": { titles: ["File:Sony ZV-E10 with Sony E 16-50mm F3.5-5.6 OSS PZ - by Henry Söderlund (51375243603).jpg"], q: "Sony ZV-E10", must: /zv-?e10/i },
  "FE 24-70mm f/2.8 GM": { q: "Sony FE 24-70mm F2.8 GM", must: /24-?70.*gm|gm.*24-?70/i },
  "16mm f/1.4 DC DN Contemporary": { q: "Sigma 16mm F1.4 DC DN", must: /sigma.*16 ?mm/i },
  "RF 24-105mm f/4L IS USM": { q: "Canon RF 24-105mm F4L", must: /rf ?24-?105/i },
  "33mm f/1.4 AF": { q: "Viltrox 33mm", must: /viltrox/i },
  "RS 4 Mini (stabilisateur)": { q: "DJI RS 3 Mini gimbal", must: /dji.*(rs|ronin)/i },
  "HERO12 Black": { q: "GoPro HERO12 camera", must: /gopro.*hero ?1[12]|hero ?12/i },
  "Panneau LED SL60W": { q: "Godox SL60W", must: /godox/i },
  "Micro VideoMic GO II": { q: "Rode VideoMic", must: /videomic/i },
  "Trépied Befree Advanced": { q: "Manfrotto Befree tripod", must: /manfrotto/i },
  "Carte SD Extreme PRO 128 Go": { q: "SanDisk Extreme PRO SD card", must: /sandisk.*(extreme|sd)/i },
  "Sac à dos photo 20 L": { q: "Lowepro camera backpack", must: /lowepro/i },
  "Batterie NP-FZ100": { q: "Sony NP-FZ100 battery", must: /np-?fz100/i },
};

const strip = (html) => String(html || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

async function api(params) {
  const url = `${API}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  const res = await fetch(url, { headers: { "User-Agent": UA, "Api-User-Agent": UA } });
  if (!res.ok) throw new Error(`Wikimedia API error ${res.status}`);
  return res.json();
}

function toCandidate(page) {
  const ii = page.imageinfo?.[0];
  if (!ii || !/^image\/(jpeg|png|webp)$/.test(ii.mime)) return null;
  const m = ii.extmetadata || {};
  const license = strip(m.LicenseShortName?.value);
  if (!FREE.test(license)) return null;
  const author = strip(m.Artist?.value) || "Unknown author";
  return {
    title: page.title,
    thumb: ii.thumburl || ii.url,
    page: ii.descriptionurl,
    author: author.slice(0, 120),
    license,
    width: ii.width,
    height: ii.height,
  };
}

const INFO = { prop: "imageinfo", iiprop: "url|mime|size|extmetadata", iiextmetadatafilter: "LicenseShortName|Artist|LicenseUrl", iiurlwidth: "480" };

// Candidate photos for a product (pinned titles first, then a search), free licences only.
export async function findCandidates(product) {
  const hint = PHOTO_HINTS[product.name] || { q: `${product.brand || ""} ${product.name}`.trim() };
  const out = [];
  const seen = new Set();
  const add = (c) => { if (c && !seen.has(c.title)) { seen.add(c.title); out.push(c); } };
  if (hint.titles?.length) {
    const data = await api({ action: "query", titles: hint.titles.join("|"), ...INFO });
    for (const p of data.query?.pages || []) add(toCandidate(p));
  }
  if (out.length < 4 && hint.q) {
    const data = await api({ action: "query", generator: "search", gsrsearch: `${hint.q} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "12", ...INFO });
    const pages = (data.query?.pages || []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    for (const p of pages) if (!hint.must || hint.must.test(p.title)) add(toCandidate(p));
  }
  return out.slice(0, 4);
}

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function download(url) {
  if (!/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(url)) throw new Error("Only Wikimedia images can be imported");
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`Image download failed (${res.status})`);
  const mime = (res.headers.get("content-type") || "").split(";")[0];
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error("Unexpected image type");
  const buf = await res.arrayBuffer();
  if (buf.byteLength > 1_000_000) throw new Error("Image too large");
  return { data: toBase64(buf), mime };
}

// 800px version of an already-imported Commons photo (for photos imported before medium sizes existed).
export async function fetchMid(creditUrl) {
  const m = String(creditUrl || "").match(/^https:\/\/commons\.wikimedia\.org\/wiki\/(File:[^?#]+)$/);
  if (!m) return null;
  const r = await api({ action: "query", titles: decodeURIComponent(m[1]), ...INFO, iiurlwidth: "800" });
  const url = r.query?.pages?.[0]?.imageinfo?.[0]?.thumburl;
  return url ? download(url) : null;
}

// Re-reads the licence from Commons (never trusts the browser), downloads a 1400px and a 480px version.
export async function fetchForImport(title) {
  if (!/^File:/.test(title)) throw new Error("Invalid file");
  const big = await api({ action: "query", titles: title, ...INFO, iiurlwidth: "1400" });
  const page = big.query?.pages?.[0];
  const cand = page && toCandidate(page);
  if (!cand) throw new Error("This photo is not freely licensed or not available");
  const small = await api({ action: "query", titles: title, ...INFO, iiurlwidth: "480" });
  const thumbUrl = small.query?.pages?.[0]?.imageinfo?.[0]?.thumburl || cand.thumb;
  const medium = await api({ action: "query", titles: title, ...INFO, iiurlwidth: "800" });
  const midUrl = medium.query?.pages?.[0]?.imageinfo?.[0]?.thumburl;
  const full = await download(cand.thumb);
  const thumb = await download(thumbUrl);
  const mid = midUrl ? await download(midUrl) : null;
  if (full.mime !== thumb.mime) throw new Error("Image type mismatch");
  return {
    data: full.data,
    thumb: thumb.data,
    mid: mid && mid.mime === full.mime ? mid.data : null,
    mime: full.mime,
    credit: `Photo : ${cand.author}, ${cand.license}, via Wikimedia Commons`,
    credit_url: cand.page,
  };
}
