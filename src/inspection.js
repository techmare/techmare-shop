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
export const RESULTS = { ok: "OK", defect: "Defect", na: "N/A" };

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
    .filter(([key]) => rec.checks[key] && rec.checks[key][0] !== "na")
    .map(([key, , fr]) => ({ key, label: fr, result: rec.checks[key][0], note: rec.checks[key][1] || "" }));
  return rows.length ? { date: rec.date, rows, defects: rows.filter((r) => r.result === "defect").length } : null;
}

// Inventory reference of a physical unit, from its product id: stable, unique, nothing to type.
export const invRef = (p) => `TM-U${String(p.id).padStart(4, "0")}`;
