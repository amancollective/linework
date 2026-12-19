// A Linework project and how each sheet is laid out.
//
// Everything that ends up on paper is worked out here, once, as a plain list of
// lines, text and pictures in points (1/72 inch, from the top left). The screen
// (svg.js) and the PDF (pdf.js) both draw that same list, so what you see is
// what you file.
//
// Page sizes and margins follow the US rules for patent drawings, 37 CFR 1.84:
// A4 or 8.5 x 11 inch paper, and a top margin of at least 2.5 cm, left 2.5 cm,
// right 1.5 cm and bottom 1.0 cm. Reference numerals are at least 0.32 cm tall.
// The person filing still checks every sheet against the rules of their office.

const CM = 72 / 2.54;
export const PAGES = {
  letter: { name: 'US Letter (8.5 × 11 in)', width: 612, height: 792 },
  a4: { name: 'A4 (21 × 29.7 cm)', width: 595.28, height: 841.89 },
};
export const MARGINS = { top: 2.5 * CM, left: 2.5 * CM, right: 1.5 * CM, bottom: 1.0 * CM };
export const SIZES = { numeral: 14, figure: 18, sheetNumber: 12 };

// Helvetica widths, in thousandths of the text size, for the characters drawings use.
const WIDTHS = { ' ': 278, '.': 278, '/': 278, '-': 333, "'": 191, F: 611, I: 278, G: 778, A: 667, B: 667, C: 722, D: 722, E: 667 };
for (const d of '0123456789') WIDTHS[d] = 556;
export const textWidth = (text, size) => [...String(text)].reduce((sum, c) => sum + (WIDTHS[c] ?? (c >= 'a' && c <= 'z' ? 520 : 640)), 0) * size / 1000;

export function newProject() {
  return { app: 'linework', version: 1, page: 'letter', parts: [], sheets: [] };
}

let counter = 0;
export const newId = (prefix) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** The next free numeral: 10, 12, 14 and so on, the usual patent style. */
export function nextNumeral(project) {
  const used = project.parts.map((p) => Number(p.numeral)).filter(Number.isFinite);
  return used.length ? Math.max(...used) + 2 : 10;
}

export function addPart(project, name = '') {
  const part = { id: newId('p'), numeral: nextNumeral(project), name };
  project.parts.push(part);
  return part;
}

/** Numbers the parts 10, 12, 14... in the order they first appear on the sheets. */
export function renumber(project) {
  const order = [];
  for (const s of project.sheets) for (const c of s.callouts) if (!order.includes(c.part)) order.push(c.part);
  for (const p of project.parts) if (!order.includes(p.id)) order.push(p.id);
  const byId = new Map(project.parts.map((p) => [p.id, p]));
  project.parts = order.map((id, i) => ({ ...byId.get(id), numeral: 10 + i * 2 })).filter((p) => p.id);
  return project;
}

/** Problems worth fixing before export, in plain words. */
export function checkProject(project) {
  const problems = [];
  const seen = new Map();
  for (const p of project.parts) {
    if (!/^\d{1,4}[a-z]?$/i.test(String(p.numeral))) problems.push(`"${p.numeral}" isn't a usable reference numeral. Use numbers like 10, 12 or 12a.`);
    if (seen.has(String(p.numeral))) problems.push(`${p.numeral} is used for both "${seen.get(String(p.numeral)) || 'a part'}" and "${p.name || 'a part'}". Each part needs its own numeral.`);
    seen.set(String(p.numeral), p.name);
  }
  const used = new Set(project.sheets.flatMap((s) => s.callouts.map((c) => c.part)));
  for (const p of project.parts) if (!used.has(p.id)) problems.push(`${p.numeral} ${p.name ? `(${p.name}) ` : ''}isn't on any sheet yet.`);
  if (!project.sheets.length) problems.push('Add a sketch, photo or 3D model first.');
  return problems;
}

/** The area where drawings may go, inside the margins. */
export function sight(pageKey) {
  const page = PAGES[pageKey] ?? PAGES.letter;
  return { x: MARGINS.left, y: MARGINS.top, w: page.width - MARGINS.left - MARGINS.right, h: page.height - MARGINS.top - MARGINS.bottom };
}

/** Where the figure itself sits on the sheet, keeping its shape. */
export function figureBox(pageKey, figure) {
  const s = sight(pageKey);
  const area = { x: s.x + 48, y: s.y + 40, w: s.w - 96, h: s.h - 40 - 60 };
  const k = Math.min(area.w / figure.width, area.h / figure.height);
  const w = figure.width * k, h = figure.height * k;
  return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h, scale: k };
}

/** A good spot for a new numeral: straight out from the middle, just past the drawing. */
export function suggestLabel(ax, ay) {
  let dx = ax - 0.5, dy = ay - 0.5;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) { dx = 1; dy = 0; } else { dx /= len; dy /= len; }
  const tx = dx > 0 ? (1 - ax) / dx : dx < 0 ? ax / -dx : Infinity;
  const ty = dy > 0 ? (1 - ay) / dy : dy < 0 ? ay / -dy : Infinity;
  const t = Math.min(tx, ty) + 0.09;
  return { lx: ax + dx * t, ly: ay + dy * t };
}

/**
 * Everything on one sheet, ready to draw.
 * @returns {{ width: number, height: number, lines: {x1:number,y1:number,x2:number,y2:number,w:number}[],
 *   texts: {x:number,y:number,size:number,text:string,align:'start'|'middle'|'end'}[],
 *   images: {x:number,y:number,w:number,h:number,bitmap:object}[], fig: object, labels: object[] }}
 */
export function layoutSheet(project, index) {
  const page = PAGES[project.page] ?? PAGES.letter;
  const sheet = project.sheets[index];
  const s = sight(project.page);
  const total = project.sheets.length;
  const d = { width: page.width, height: page.height, lines: [], texts: [], images: [], fig: null, labels: [] };
  if (total > 1) d.texts.push({ x: s.x + s.w / 2, y: s.y + SIZES.sheetNumber, size: SIZES.sheetNumber, text: `${index + 1}/${total}`, align: 'middle' });
  if (!sheet) return d;

  const fig = figureBox(project.page, sheet.figure);
  d.fig = fig;
  if (sheet.figure.kind === 'lines') {
    const seg = sheet.figure.segments;
    const w = Number(sheet.lineWeight) || 0.75;
    for (let i = 0; i + 3 < seg.length; i += 4) {
      d.lines.push({ x1: fig.x + seg[i] * fig.scale, y1: fig.y + seg[i + 1] * fig.scale, x2: fig.x + seg[i + 2] * fig.scale, y2: fig.y + seg[i + 3] * fig.scale, w });
    }
  } else if (sheet.figure.kind === 'bitmap') {
    d.images.push({ x: fig.x, y: fig.y, w: fig.w, h: fig.h, bitmap: sheet.figure });
  }
  d.texts.push({ x: s.x + s.w / 2, y: s.y + s.h - 16, size: SIZES.figure, text: `FIG. ${index + 1}`, align: 'middle' });

  // Numerals and their lead lines.
  const parts = new Map(project.parts.map((p) => [p.id, p]));
  const lead = 0.6;
  for (const c of sheet.callouts) {
    const part = parts.get(c.part);
    if (!part) continue;
    const ax = fig.x + c.ax * fig.w, ay = fig.y + c.ay * fig.h;
    const text = String(part.numeral);
    const tw = textWidth(text, SIZES.numeral), th = SIZES.numeral * 0.72;
    const lx = clamp(fig.x + c.lx * fig.w, s.x + tw / 2 + 2, s.x + s.w - tw / 2 - 2);
    const ly = clamp(fig.y + c.ly * fig.h, s.y + 30, s.y + s.h - 40);
    // Start the lead line at the edge of the numeral, on the side facing the part.
    const dx = ax - lx, dy = ay - ly, dist = Math.hypot(dx, dy);
    const ux = dist ? dx / dist : 0, uy = dist ? dy / dist : 0;
    const reach = Math.min(Math.abs(ux) > 1e-9 ? (tw / 2) / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-9 ? (th / 2) / Math.abs(uy) : Infinity) + 3;
    if (dist > reach + 2) d.lines.push({ x1: lx + ux * reach, y1: ly + uy * reach, x2: ax, y2: ay, w: lead });
    d.texts.push({ x: lx, y: ly + th / 2, size: SIZES.numeral, text, align: 'middle' });
    d.labels.push({ callout: c, part, ax, ay, lx, ly, w: tw, h: th });
  }
  return d;
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Page points back to the figure's 0-to-1 space, for dragging on screen. */
export function toFigure(fig, x, y) {
  return { x: (x - fig.x) / fig.w, y: (y - fig.y) / fig.h };
}

/** Reads a saved project, checking what it can, so a bad file can't break the app. */
export function readProject(json) {
  let p;
  try { p = typeof json === 'string' ? JSON.parse(json) : json; } catch { throw new Error("This file isn't a Linework project."); }
  if (!p || p.app !== 'linework' || !Array.isArray(p.sheets) || !Array.isArray(p.parts)) throw new Error("This file isn't a Linework project.");
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const parts = p.parts.map((x) => ({ id: String(x.id), numeral: String(x.numeral ?? '').slice(0, 8), name: String(x.name ?? '').slice(0, 200) }));
  const ids = new Set(parts.map((x) => x.id));
  const sheets = p.sheets.map((s) => {
    const f = s.figure ?? {};
    let figure;
    if (f.kind === 'lines') figure = { kind: 'lines', width: num(f.width) || 1, height: num(f.height) || 1, segments: (Array.isArray(f.segments) ? f.segments : []).map(num) };
    else if (f.kind === 'bitmap' && typeof f.png === 'string' && f.png.startsWith('data:image/png;base64,')) figure = { kind: 'bitmap', width: num(f.width) || 1, height: num(f.height) || 1, png: f.png };
    else throw new Error('A sheet in this project has a drawing Linework can\'t read.');
    return {
      id: String(s.id ?? newId('s')),
      name: String(s.name ?? '').slice(0, 80),
      figure,
      lineWeight: num(s.lineWeight) || 0.75,
      source: s.source && typeof s.source === 'object' ? { type: String(s.source.type), view: s.source.view ? String(s.source.view) : undefined, mode: s.source.mode ? String(s.source.mode) : undefined, detail: num(s.source.detail), weight: num(s.source.weight), crease: num(s.source.crease), file: String(s.source.file ?? '').slice(0, 200) } : null,
      callouts: (Array.isArray(s.callouts) ? s.callouts : []).filter((c) => ids.has(String(c.part))).map((c) => ({ part: String(c.part), ax: num(c.ax), ay: num(c.ay), lx: num(c.lx), ly: num(c.ly) })),
    };
  });
  return { app: 'linework', version: 1, page: PAGES[p.page] ? p.page : 'letter', parts, sheets };
}
