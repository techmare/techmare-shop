// Inspection record for used items: what was checked on this exact unit, per kind of product.
// Stored as JSON in products.inspection: {"date":"2026-12-06","checks":{"sensor":["ok",""],"shutter":["defect","…"]}}.
// The backoffice shows the English labels, the store the French ones. Nothing is shown that the shop didn't record.

export const CHECKLISTS = {
  boitier: [
    ["sensor", "Sensor: clean, no dead pixels", "Capteur"],
    ["shutter", "Shutter fires at every speed", "Obturateur"],
    ["screen", "Screen and viewfinder", "Écran et viseur"],
    ["buttons", "Buttons, dials and ports", "Boutons, molettes et prises"],
    ["autofocus", "Autofocus", "Autofocus"],
    ["battery", "Battery holds its charge", "Batterie et charge"],
  ],
  objectif: [
    ["glass", "Glass clean, front and back", "Lentilles"],
    ["fungus", "No fungus", "Champignons"],
    ["haze", "No haze", "Voile"],
    ["scratches", "Scratches on the glass", "Rayures"],
    ["aperture", "Aperture blades", "Diaphragme"],
    ["autofocus", "Autofocus", "Autofocus"],
    ["stabilization", "Stabilization", "Stabilisation"],
  ],
  audio: [
    ["sound", "Clean sound, no hiss or crackle", "Son, sans souffle ni grésillement"],
    ["connectors", "Jack and USB connectors", "Connectique"],
    ["power", "Power and battery", "Alimentation"],
    ["controls", "Switches and controls", "Commandes"],
  ],
  eclairage: [
    ["output", "Turns on, full power range", "Allumage et puissance"],
    ["color", "Colour temperature steady", "Température de couleur"],
    ["fan", "Fan noise", "Ventilation"],
    ["controls", "Controls and remote", "Commandes et télécommande"],
  ],
  support: [
    ["locks", "Leg and head locks", "Verrouillages"],
    ["movement", "Smooth pan and tilt", "Mouvements"],
    ["motors", "Motors and calibration (gimbals)", "Moteurs et calibration"],
    ["parts", "Feet, plate and screws", "Patins, plateau et vis"],
  ],
  accessoire: [
    ["works", "Works as it should", "Fonctionnement"],
    ["body", "Body and contacts", "Boîtier et contacts"],
  ],
};

// ok = checked and fine · defect = something to disclose (a note is required) · na = does not apply to this unit.
export const RESULTS = { ok: "OK", defect: "Defect", na: "N/A", nt: "Not tested" };

const parse = (v) => {
  if (v && typeof v === "object") return v;
  try { return JSON.parse(v || "null"); } catch { return null; }
};

// Validates what the backoffice (or MCP) sends. Returns a JSON string, or null when nothing was recorded.
export function cleanInspection(input, category, condition) {
  if (condition !== "occasion") return null;
  const raw = parse(input);
  if (!raw || typeof raw !== "object") return null;
  const list = CHECKLISTS[category] || [];
  const checks = {};
  for (const [key, en] of list) {
    const c = raw.checks?.[key];
    if (!Array.isArray(c) || !RESULTS[c[0]]) continue;
    const note = String(c[1] || "").trim().slice(0, 160);
    if (c[0] === "defect" && !note) throw new Error(`Inspection: describe the defect for "${en}"`);
    if (c[0] === "nt" && !note) throw new Error(`Inspection: say why "${en}" was not tested`);
    checks[key] = [c[0], c[0] === "na" ? "" : note];
  }
  if (!Object.keys(checks).length) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw.date || "") ? raw.date : null;
  return JSON.stringify({ date, checks });
}

// What the store shows: the checks in checklist order, with their French label.
export function inspectionFor(p) {
  const rec = parse(p.inspection);
  if (!rec || !rec.checks) return null;
  const rows = (CHECKLISTS[p.category] || [])
    .filter(([key]) => rec.checks[key] && !["na", "nt"].includes(rec.checks[key][0]))
    .map(([key, , fr]) => ({ key, label: fr, result: rec.checks[key][0], note: rec.checks[key][1] || "" }));
  return rows.length ? { date: rec.date, rows, defects: rows.filter((r) => r.result === "defect").length } : null;
}

// How far the inspection of a unit has gone. Every check of the category must have a result; « not tested » counts
// as recorded but keeps the inspection incomplete (it is never shown to customers as checked).
export function inspectionStatus(p) {
  const list = CHECKLISTS[p.category] || [];
  const rec = parse(p.inspection) || {};
  const checks = rec.checks || {};
  const results = list.map(([k]) => (checks[k] || [""])[0]);
  const recorded = results.filter(Boolean).length;
  const notTested = results.filter((r) => r === "nt").length;
  return { total: list.length, recorded, notTested, defects: results.filter((r) => r === "defect").length, date: rec.date || null,
    complete: list.length > 0 && recorded === list.length && notTested === 0 };
}

// Unit photos needed before a used unit may go on the store.
export const UNIT_PHOTOS_MIN = 3;
// Why a used unit can't be published yet (empty = it can). ownPhotos = its uploaded, uncredited photos.
export function publishProblems(p, ownPhotos) {
  const s = inspectionStatus(p);
  const out = [];
  if (!s.recorded) out.push("No inspection recorded yet");
  else if (!s.complete) out.push(s.notTested ? `${s.notTested} check${s.notTested > 1 ? "s" : ""} not tested` : `Inspection incomplete (${s.recorded} of ${s.total} checks)`);
  if (!p.grade) out.push("No grade");
  if (!(p.price > 0)) out.push("No price");
  if (p.demo || (ownPhotos || 0) < UNIT_PHOTOS_MIN) out.push(`${p.demo ? 0 : ownPhotos || 0} of ${UNIT_PHOTOS_MIN} photos of the unit itself`);
  if (p.unit_status === "repair") out.push("Marked « needs repair »");
  return out;
}

// Where a used unit is in its life: from the record, nothing typed by hand.
export const UNIT_STAGES = {
  awaiting: "Awaiting inspection", inspecting: "Under inspection", repair: "Needs repair", photos: "Ready for photos",
  ready: "Ready to publish", live: "On the store", reserved: "Reserved in an order", sold: "Sold",
};
export function unitStage(p, ownPhotos) {
  if (p.stock <= 0) return p.open_orders > 0 ? "reserved" : "sold";
  if (p.unit_status === "repair") return "repair";
  if (p.active) return "live";
  const s = inspectionStatus(p);
  if (!s.recorded) return "awaiting";
  if (!s.complete) return "inspecting";
  return publishProblems(p, ownPhotos).length ? "photos" : "ready";
}

// Inventory reference of a physical unit, from its product id: stable, unique, nothing to type.
export const invRef = (p) => `TM-U${String(p.id).padStart(4, "0")}`;
