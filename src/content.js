// Editable notes (buying guides) and the small text format used for them in the backoffice.
//
// Storage, in the `settings` table (already loaded into memory for every page):
//   note:<slug>        the published note (JSON), overriding the built-in one in guides.js if any
//   note_draft:<slug>  the draft being edited (JSON), never shown on the store
//   notes_order        slugs in display order
// Published versions are also kept in `revisions` (kind "note:<slug>") so an older one can be restored.
//
// Text format (no HTML, so nothing typed in the backoffice can run on the store):
//   ## Heading          a section title
//   - item              a bullet list (consecutive lines)
//   **bold**  [text](/path or https://…)
//   | A | B | C |       a comparison table (first row = column titles, one line per row)
//   blank line          new paragraph

import { GUIDES } from "./guides-data.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function inline(t) {
  return esc(t)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\((\/[^\s)]*|https:\/\/[^\s)]+)\)/g, (_, label, href) => `<a href="${href}"${href.startsWith("https://") ? ' target="_blank" rel="noopener"' : ""}>${label}</a>`);
}

export function markupToHtml(text) {
  const blocks = String(text || "").replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return blocks.map((b) => {
    const lines = b.split("\n").map((l) => l.trim());
    if (lines.length === 1 && lines[0].startsWith("## ")) return `<h2>${inline(lines[0].slice(3))}</h2>`;
    if (lines.every((l) => l.startsWith("- "))) return `<ul class="points">${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join("")}</ul>`;
    // A comparison table: lines starting with « | ». First row = column titles; a « |---| » line is optional.
    // The first column stays visible while the rest scrolls sideways on a phone.
    if (lines.length >= 2 && lines.every((l) => l.startsWith("|"))) {
      const rows = lines.filter((l) => !/^\|[\s:|-]+\|?$/.test(l)).map((l) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
      const [head, ...body] = rows;
      const n = head.length;
      return `<div class="note-tbl-wrap" role="region" aria-label="Tableau comparatif" tabindex="0"><table class="note-tbl"><thead><tr>${head.map((h, i) => `<th scope="col"${i ? "" : ' class="lead"'}>${inline(h)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${Array.from({ length: n }, (_, i) => (i ? `<td>${inline(r[i] || "")}</td>` : `<th scope="row">${inline(r[i] || "")}</th>`)).join("")}</tr>`).join("")}</tbody></table></div>`;
    }
    // A heading followed by text without a blank line between them.
    if (lines[0].startsWith("## ")) return `<h2>${inline(lines[0].slice(3))}</h2>\n${markupToHtml(lines.slice(1).join("\n"))}`;
    return `<p>${lines.map(inline).join("<br>")}</p>`;
  }).join("\n");
}

// Built-in guides are written in HTML; this turns them into the text format for editing.
export function htmlToMarkup(html) {
  const dec = (s) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const inl = (s) => dec(s.replace(/<b>(.*?)<\/b>/g, "**$1**").replace(/<a href="([^"]+)"[^>]*>(.*?)<\/a>/g, "[$2]($1)").replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, ""));
  const out = [];
  const re = /<(h2|p|ul|ol)[^>]*>([\s\S]*?)<\/\1>/g;
  let m;
  while ((m = re.exec(String(html || "")))) {
    if (m[1] === "h2") out.push(`## ${inl(m[2]).trim()}`);
    else if (m[1] === "p") out.push(inl(m[2]).trim());
    else out.push([...m[2].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((x) => `- ${inl(x[1]).trim()}`).join("\n"));
  }
  return out.join("\n\n");
}

const linksToText = (links) => (links || []).map(([l, h]) => `${l} | ${h}`).join("\n");
function textToLinks(t) {
  return String(t || "").split("\n").map((l) => l.split("|").map((x) => x.trim())).filter(([l, h]) => l && h && (/^\/[^/]/.test(h) || /^https:\/\//.test(h))).slice(0, 8);
}

export const slugify = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

// What the editor sends → a clean note (all text, limited lengths).
export function cleanNote(b) {
  const t = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
  const note = { title: t(b.title, 90), teaser: t(b.teaser, 160), description: t(b.description, 200), body: t(b.body, 20000), links: textToLinks(b.links) };
  if (!note.title) throw new Error("A note needs a title");
  if (!note.body) throw new Error("A note needs some text");
  return note;
}

const parse = (v) => { try { return v ? JSON.parse(v) : null; } catch { return null; } };
const builtIn = (slug) => GUIDES.find((g) => g.slug === slug) || null;
export const noteOrder = (st) => {
  const own = String(st.notes_order || "").split(",").filter(Boolean);
  const extra = Object.keys(st).filter((k) => k.startsWith("note:") || k.startsWith("note_draft:")).map((k) => k.split(":")[1]);
  return [...new Set([...(own.length ? own : GUIDES.map((g) => g.slug)), ...GUIDES.map((g) => g.slug), ...extra])];
};

// The note as the store shows it (or null when hidden / never published).
function published(st, slug, { draft = false } = {}) {
  const d = draft ? parse(st[`note_draft:${slug}`]) : null;
  const own = d || parse(st[`note:${slug}`]);
  if (own) {
    if (own.hidden && !d) return null;
    return { slug, title: own.title, teaser: own.teaser, description: own.description || own.teaser, body: markupToHtml(own.body), links: own.links || [] };
  }
  const g = builtIn(slug);
  return g && !st[`note_hidden:${slug}`] ? g : null;
}

// Notes on the store, in order. With preview, drafts replace the published text (signed-in staff only).
export function readNotes(st, { preview = false } = {}) {
  return noteOrder(st).map((slug) => published(st, slug, { draft: preview })).filter(Boolean);
}

// Backoffice: one row per note with its state.
export function notesAdmin(st) {
  return noteOrder(st).map((slug) => {
    const own = parse(st[`note:${slug}`]), draft = parse(st[`note_draft:${slug}`]), g = builtIn(slug);
    const live = own ? !own.hidden : !!g && !st[`note_hidden:${slug}`];
    return { slug, title: (draft || own || g || {}).title || slug, live, draft: !!draft, edited: !!own, builtin: !!g, hidden: own ? !!own.hidden : !!st[`note_hidden:${slug}`] };
  });
}

// Backoffice editor values: the draft if there is one, else what is published, in the text format.
export function noteForm(st, slug) {
  const draft = parse(st[`note_draft:${slug}`]), own = parse(st[`note:${slug}`]), g = builtIn(slug);
  const src = draft || own;
  if (src) return { slug, title: src.title, teaser: src.teaser, description: src.description, body: src.body, links: linksToText(src.links), draft: !!draft, live: own ? !own.hidden : !!g, builtin: !!g };
  if (!g) return null;
  return { slug, title: g.title, teaser: g.teaser, description: g.description, body: htmlToMarkup(g.body), links: linksToText(g.links), draft: false, live: !st[`note_hidden:${slug}`], builtin: true };
}
