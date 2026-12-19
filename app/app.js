// The Linework app: sheets, numerals, settings and export. The drawing work lives
// in lib/, as plain functions this file calls.
import { parseStl } from './lib/stl.js';
import { VIEWS, buildMesh, drawView } from './lib/views.js';
import { toLineArt, cropBox, crop } from './lib/lineart.js';
import { newProject, newId, addPart, renumber, checkProject, layoutSheet, suggestLabel, toFigure, readProject } from './lib/sheet.js';
import { sheetToSvg } from './lib/svg.js';
import { buildPdf, browserDeflate } from './lib/pdf.js';

const $ = (s) => document.querySelector(s);
const SVGNS = 'http://www.w3.org/2000/svg';
const STORE = 'linework-project';
const MAX_SIDE = 2400;

const state = {
  project: newProject(),
  current: 0,
  placing: null, // a part id while placing numerals
  selected: null, // { sheet, index, what: 'label'|'anchor' }
  sources: new Map(), // sheet source id -> { kind: 'image', image } | { kind: 'model', mesh }
  layout: null,
};

// ---------- small helpers ----------
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid);
  return e;
}
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}
function download(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const sheet = () => state.project.sheets[state.current];
const fileStem = () => (state.project.sheets[0]?.source?.file || 'drawings').replace(/\.[a-z0-9]+$/i, '').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'drawings';

// ---------- line art pictures ----------
/** Black lines on a see-through background, as a PNG address. */
function bitmapToPng(bm) {
  const c = el('canvas', { width: bm.width, height: bm.height });
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(bm.width, bm.height);
  for (let i = 0; i < bm.bits.length; i++) if (bm.bits[i]) img.data[i * 4 + 3] = 255;
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}
async function pngToBits(png, width, height) {
  const img = await loadImage(png);
  const c = el('canvas', { width, height });
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const bits = new Uint8Array(width * height);
  for (let i = 0; i < bits.length; i++) bits[i] = data[i * 4 + 3] > 127 ? 1 : 0;
  return bits;
}
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("This picture couldn't be opened. Try a PNG or JPG."));
    img.src = src;
  });
}
async function readPicture(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = el('canvas', { width: w, height: h });
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- making figures ----------
function imageFigure(image, src) {
  const full = toLineArt(image, { mode: src.mode, detail: src.detail, weight: src.weight });
  const box = cropBox(full, Math.round(Math.max(full.width, full.height) * 0.01) + 2);
  if (!box) throw new Error('No lines were found. Try "Photo" or more detail.');
  const bm = crop(full, box);
  return { kind: 'bitmap', width: bm.width, height: bm.height, bits: bm.bits, png: bitmapToPng(bm) };
}
function modelFigure(mesh, src) {
  const v = drawView(mesh, { view: src.view, crease: src.crease });
  return { kind: 'lines', width: v.width, height: v.height, segments: Array.from(v.segments, (x) => Math.round(x * 1000) / 1000) };
}

async function addFiles(files) {
  for (const file of files) {
    try {
      if (/\.stl$/i.test(file.name)) await addModel(file.name, await file.arrayBuffer());
      else if (/^image\//.test(file.type) || /\.(png|jpe?g|webp|gif)$/i.test(file.name)) await addPicture(file);
      else toast(`${file.name} isn't a picture or an STL file.`);
    } catch (e) {
      toast(e.message);
    }
  }
}

async function addPicture(file) {
  note(`Tracing ${file.name}…`);
  await frame();
  const image = await readPicture(file);
  const sourceId = newId('src');
  state.sources.set(sourceId, { kind: 'image', image });
  const src = { type: 'image', id: sourceId, file: file.name, mode: 'sketch', detail: 0.5, weight: 0 };
  const s = { id: newId('s'), name: file.name, figure: imageFigure(image, src), lineWeight: 0.75, source: src, callouts: [] };
  state.project.sheets.push(s);
  state.current = state.project.sheets.length - 1;
  note('');
  changed();
}

async function addModel(name, buffer, views) {
  note(`Reading ${name}…`);
  await frame();
  const mesh = buildMesh(parseStl(buffer).positions);
  const chosen = views ?? (await pickViews(name));
  if (!chosen?.length) { note(''); return; }
  const sourceId = newId('src');
  state.sources.set(sourceId, { kind: 'model', mesh });
  for (const view of chosen) {
    note(`Drawing the ${VIEWS[view].name.toLowerCase()}…`);
    await frame();
    const src = { type: 'model', id: sourceId, file: name, view, crease: 30 };
    state.project.sheets.push({ id: newId('s'), name: VIEWS[view].name, figure: modelFigure(mesh, src), lineWeight: 0.75, source: src, callouts: [] });
  }
  state.current = state.project.sheets.length - chosen.length;
  note('');
  changed();
}

/** Asks which sides of a model to draw. */
function pickViews(name) {
  return new Promise((resolve) => {
    const defaults = ['iso', 'front', 'top', 'right'];
    const boxes = Object.entries(VIEWS).map(([k, v]) => el('label', { class: 'check' }, el('input', { type: 'checkbox', value: k, checked: defaults.includes(k) }), ` ${v.name}`));
    const dialog = el('dialog', { class: 'dialog', 'aria-labelledby': 'views-title' },
      el('h2', { id: 'views-title', text: 'Which views should I draw?' }),
      el('p', { class: 'hint', text: `Each view of ${name} goes on its own sheet. You can add more later by adding the file again.` }),
      el('div', { class: 'checks' }, boxes),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'btn primary', text: 'Draw these views', onclick: () => { dialog.close('ok'); } }),
        el('button', { type: 'button', class: 'btn ghost', text: 'Cancel', onclick: () => dialog.close('cancel') })));
    dialog.addEventListener('close', () => {
      const picked = dialog.returnValue === 'ok' ? boxes.map((b) => b.querySelector('input')).filter((i) => i.checked).map((i) => i.value) : [];
      dialog.remove();
      resolve(picked);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
function note(text) { $('#mode-note').textContent = text; }

// ---------- the example ----------
const EXAMPLE_PARTS = ['Body', 'Handle', 'Grip band', 'Rim', 'Base'];
const EXAMPLE_CALLOUTS = {
  iso: [[0, 0.1, 0.8], [1, 0.97, 0.66], [2, 0.16, 0.52], [3, 0.42, 0.022], [4, 0.6, 0.985]],
  front: [[0, 0.2, 0.82], [1, 0.97, 0.5], [2, 0.3, 0.55], [3, 0.36, 0.0], [4, 0.45, 1.0]],
  top: [[1, 0.95, 0.5], [3, 0.36, 0.06]],
  right: [[1, 0.5, 0.35], [2, 0.15, 0.6], [0, 0.85, 0.85]],
};
async function loadExample() {
  if (state.project.sheets.length && !confirmReplace()) return;
  try {
    const res = await fetch('examples/mug.stl');
    if (!res.ok) throw new Error(String(res.status));
    state.project = newProject();
    state.sources.clear();
    await addModel('travel-mug.stl', await res.arrayBuffer(), ['iso', 'front', 'top', 'right']);
    const parts = EXAMPLE_PARTS.map((n) => addPart(state.project, n));
    for (const s of state.project.sheets) {
      for (const [i, ax, ay] of EXAMPLE_CALLOUTS[s.source.view] ?? []) s.callouts.push({ part: parts[i].id, ax, ay, ...suggestLabel(ax, ay) });
    }
    state.current = 0;
    changed();
    toast('This is a made-up travel mug. Drag the numerals to try it.');
  } catch {
    toast("The example couldn't be loaded.");
  }
}
function confirmReplace() {
  return window.confirm('Replace the drawings you have open? Save the project first if you want to keep them.');
}

// ---------- drawing the sheet ----------
function render() {
  const p = state.project;
  const has = p.sheets.length > 0;
  $('#empty').hidden = has;
  $('#stage-help').hidden = !has;
  $('#sheet-settings').hidden = !has;
  if (state.current >= p.sheets.length) state.current = Math.max(0, p.sheets.length - 1);
  renderSheetList();
  renderParts();
  renderSettings();
  renderProblems();
  $('#page').value = p.page;
  const paper = $('#paper');
  paper.querySelector('svg')?.remove();
  if (!has) { state.layout = null; return; }
  const d = layoutSheet(p, state.current);
  state.layout = d;
  paper.insertAdjacentHTML('beforeend', sheetToSvg(d, { title: `Sheet ${state.current + 1}: ${sheet().name}` }));
  const svg = paper.querySelector('svg');
  svg.removeAttribute('width');
  svg.removeAttribute('height');
  svg.classList.toggle('placing', Boolean(state.placing));
  // Handles for moving numerals and lead lines.
  d.labels.forEach((lab, i) => {
    const sel = state.selected && state.selected.sheet === state.current && state.selected.index === i;
    const g = document.createElementNS(SVGNS, 'g');
    g.setAttribute('class', `callout${sel ? ' selected' : ''}`);
    const box = document.createElementNS(SVGNS, 'rect');
    Object.entries({ x: lab.lx - lab.w / 2 - 4, y: lab.ly - lab.h / 2 - 4, width: lab.w + 8, height: lab.h + 8, rx: 3, class: 'grab label', tabindex: 0, role: 'button', 'aria-label': `Numeral ${lab.part.numeral}${lab.part.name ? `, ${lab.part.name}` : ''}. Arrow keys move it.` }).forEach(([k, v]) => box.setAttribute(k, v));
    box.dataset.index = i;
    box.dataset.what = 'label';
    const dot = document.createElementNS(SVGNS, 'circle');
    Object.entries({ cx: lab.ax, cy: lab.ay, r: 4, class: 'grab anchor', tabindex: 0, role: 'button', 'aria-label': `End of the line for ${lab.part.numeral}. Arrow keys move it.` }).forEach(([k, v]) => dot.setAttribute(k, v));
    dot.dataset.index = i;
    dot.dataset.what = 'anchor';
    g.append(box, dot);
    svg.append(g);
  });
  if (state.placing) {
    const part = p.parts.find((x) => x.id === state.placing);
    note(part ? `Click the ${part.name || 'part'} on the drawing to place ${part.numeral}. Press Esc when you're done.` : '');
  }
}

function renderSheetList() {
  const list = $('#sheet-list');
  list.replaceChildren(...state.project.sheets.map((s, i) => el('li', {},
    el('button', { type: 'button', class: `sheet-btn${i === state.current ? ' on' : ''}`, 'aria-current': i === state.current ? 'true' : null, onclick: () => { state.current = i; state.selected = null; render(); } },
      el('span', { class: 'fig', text: `FIG. ${i + 1}` }), el('span', { class: 'name', text: s.name || 'Sheet' })))));
}

function renderParts() {
  const ul = $('#parts');
  const onSheet = new Set((sheet()?.callouts ?? []).map((c) => c.part));
  ul.replaceChildren(...state.project.parts.map((part) => el('li', { class: `part${state.placing === part.id ? ' placing' : ''}` },
    el('input', { class: 'num', value: part.numeral, 'aria-label': 'Numeral', maxlength: 6, onchange: (e) => { part.numeral = e.target.value.trim(); changed(); } }),
    el('input', { class: 'pname', value: part.name, placeholder: 'Part name', 'aria-label': `Name of part ${part.numeral}`, maxlength: 120, onchange: (e) => { part.name = e.target.value; changed(false); renderProblems(); } }),
    el('button', { type: 'button', class: 'btn small', disabled: !sheet(), text: state.placing === part.id ? 'Done' : onSheet.has(part.id) ? 'Place again' : 'Place', onclick: () => togglePlacing(part.id) }),
    el('button', { type: 'button', class: 'icon', 'aria-label': `Delete part ${part.numeral}`, text: '×', onclick: () => deletePart(part) }))));
}

function togglePlacing(id) {
  state.placing = state.placing === id ? null : id;
  if (!state.placing) note('');
  render();
  if (state.placing) $('#paper').focus();
}

function deletePart(part) {
  const uses = state.project.sheets.reduce((n, s) => n + s.callouts.filter((c) => c.part === part.id).length, 0);
  if (uses && !window.confirm(`Remove ${part.numeral} from ${uses} place${uses === 1 ? '' : 's'} on your sheets?`)) return;
  state.project.parts = state.project.parts.filter((x) => x !== part);
  for (const s of state.project.sheets) s.callouts = s.callouts.filter((c) => c.part !== part.id);
  if (state.placing === part.id) state.placing = null;
  changed();
}

function renderSettings() {
  const s = sheet();
  if (!s) return;
  const src = s.source || {};
  const live = src.id && state.sources.has(src.id);
  $('#settings-image').hidden = src.type !== 'image';
  $('#settings-model').hidden = src.type !== 'model';
  $('#source-missing').hidden = Boolean(live) || !src.type;
  for (const i of document.querySelectorAll('#sheet-settings input, #sheet-settings select')) {
    if (i.id !== 'lineweight') i.disabled = !live;
  }
  if (src.type === 'image') {
    for (const r of document.querySelectorAll('input[name=mode]')) r.checked = r.value === src.mode;
    $('#detail').value = src.detail;
    $('#detail-val').textContent = `${Math.round(src.detail * 100)}%`;
    $('#weight').value = src.weight;
    $('#weight-val').textContent = ['thinnest', 'thin', 'medium', 'bold', 'boldest'][src.weight] ?? '';
  }
  if (src.type === 'model') {
    $('#view').value = src.view;
    $('#crease').value = src.crease;
    $('#crease-val').textContent = `bent more than ${src.crease}°`;
    $('#lineweight').value = s.lineWeight;
    $('#lw-val').textContent = `${Number(s.lineWeight).toFixed(2)} pt`;
  }
  $('#move-up').disabled = state.current === 0;
  $('#move-down').disabled = state.current >= state.project.sheets.length - 1;
}

function renderProblems() {
  const list = checkProject(state.project).filter((x) => !x.startsWith('Add a sketch'));
  $('#problems').replaceChildren(...list.slice(0, 6).map((t) => el('li', { text: t })));
}

// ---------- settings changes ----------
let redrawTimer;
function redrawSource() {
  clearTimeout(redrawTimer);
  redrawTimer = setTimeout(async () => {
    const s = sheet();
    const live = s && state.sources.get(s.source?.id);
    if (!live) return;
    note('Redrawing…');
    await frame();
    try {
      s.figure = live.kind === 'image' ? imageFigure(live.image, s.source) : modelFigure(live.mesh, s.source);
      if (live.kind === 'model') s.name = VIEWS[s.source.view].name;
    } catch (e) {
      toast(e.message);
    }
    note('');
    changed();
  }, 150);
}

function wireSettings() {
  for (const r of document.querySelectorAll('input[name=mode]')) r.addEventListener('change', () => { sheet().source.mode = r.value; sheet().source.weight = r.value === 'photo' ? 1 : 0; redrawSource(); });
  $('#detail').addEventListener('input', (e) => { sheet().source.detail = Number(e.target.value); $('#detail-val').textContent = `${Math.round(e.target.value * 100)}%`; redrawSource(); });
  $('#weight').addEventListener('input', (e) => { sheet().source.weight = Number(e.target.value); redrawSource(); });
  $('#view').replaceChildren(...Object.entries(VIEWS).map(([k, v]) => el('option', { value: k, text: v.name })));
  $('#view').addEventListener('change', (e) => { sheet().source.view = e.target.value; sheet().callouts = []; toast('The numerals on this sheet were cleared, since the view changed.'); redrawSource(); });
  $('#crease').addEventListener('input', (e) => { sheet().source.crease = Number(e.target.value); redrawSource(); });
  $('#lineweight').addEventListener('input', (e) => { sheet().lineWeight = Number(e.target.value); changed(); });
  $('#move-up').addEventListener('click', () => moveSheet(-1));
  $('#move-down').addEventListener('click', () => moveSheet(1));
  $('#delete-sheet').addEventListener('click', () => {
    if (!window.confirm(`Delete FIG. ${state.current + 1}, ${sheet().name}?`)) return;
    state.project.sheets.splice(state.current, 1);
    state.selected = null;
    changed();
  });
  $('#page').addEventListener('change', (e) => { state.project.page = e.target.value; changed(); });
  $('#add-part').addEventListener('click', () => {
    const part = addPart(state.project, '');
    if (sheet()) state.placing = part.id;
    changed();
    const names = document.querySelectorAll('#parts .pname');
    names[names.length - 1]?.focus();
  });
  $('#renumber').addEventListener('click', () => { renumber(state.project); changed(); toast('Renumbered in the order the parts appear.'); });
}

function moveSheet(by) {
  const i = state.current, j = i + by;
  const list = state.project.sheets;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  state.current = j;
  changed();
}

// ---------- placing and dragging numerals ----------
function svgPoint(evt) {
  const svg = $('#paper svg');
  const pt = svg.createSVGPoint();
  pt.x = evt.clientX;
  pt.y = evt.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}

function wireStage() {
  const paper = $('#paper');
  let drag = null;
  paper.addEventListener('pointerdown', (e) => {
    const t = e.target.closest?.('.grab');
    if (!t || !state.layout) return;
    const i = Number(t.dataset.index);
    state.selected = { sheet: state.current, index: i, what: t.dataset.what };
    drag = { i, what: t.dataset.what, moved: false };
    paper.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  paper.addEventListener('pointermove', (e) => {
    if (!drag || !state.layout?.fig) return;
    const p = svgPoint(e);
    const f = toFigure(state.layout.fig, p.x, p.y);
    const c = state.layout.labels[drag.i].callout;
    if (drag.what === 'label') { c.lx = f.x; c.ly = f.y; } else { c.ax = clamp01(f.x); c.ay = clamp01(f.y); }
    drag.moved = true;
    render();
  });
  const end = () => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    if (moved) changed();
    else render();
    focusSelected();
  };
  paper.addEventListener('pointerup', end);
  paper.addEventListener('pointercancel', end);
  paper.addEventListener('click', (e) => {
    if (!state.placing || !state.layout?.fig || e.target.closest?.('.grab')) return;
    const p = svgPoint(e);
    const f = toFigure(state.layout.fig, p.x, p.y);
    if (f.x < -0.05 || f.x > 1.05 || f.y < -0.05 || f.y > 1.05) { toast('Click on the drawing itself.'); return; }
    const ax = clamp01(f.x), ay = clamp01(f.y);
    sheet().callouts.push({ part: state.placing, ax, ay, ...suggestLabel(ax, ay) });
    state.placing = null;
    note('');
    changed();
  });
  paper.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.placing) { state.placing = null; note(''); render(); return; }
    const t = e.target.closest?.('.grab');
    if (!t) return;
    const i = Number(t.dataset.index), what = t.dataset.what;
    const c = state.layout.labels[i].callout;
    const step = e.shiftKey ? 0.05 : 0.01;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      e.preventDefault();
      const [dx, dy] = moves[e.key];
      if (what === 'label') { c.lx += dx; c.ly += dy; } else { c.ax = clamp01(c.ax + dx); c.ay = clamp01(c.ay + dy); }
      state.selected = { sheet: state.current, index: i, what };
      changed();
      focusSelected();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      sheet().callouts.splice(sheet().callouts.indexOf(c), 1);
      state.selected = null;
      changed();
      $('#paper').focus();
    }
  });
}
const clamp01 = (v) => Math.min(1, Math.max(0, v));
function focusSelected() {
  const s = state.selected;
  if (!s) return;
  document.querySelector(`#paper .grab[data-index="${s.index}"][data-what="${s.what}"]`)?.focus();
}

// ---------- saving, opening, exporting ----------
function serialise() {
  return {
    ...state.project,
    sheets: state.project.sheets.map((s) => ({ ...s, figure: s.figure.kind === 'bitmap' ? { kind: 'bitmap', width: s.figure.width, height: s.figure.height, png: s.figure.png } : s.figure })),
  };
}
let saveTimer;
function changed(redraw = true) {
  if (redraw) render();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(serialise()));
    } catch {
      toast('This project is too big to keep in the browser. Use Save project to keep it.');
    }
  }, 400);
}

async function openProject(text) {
  const p = readProject(text);
  for (const s of p.sheets) if (s.figure.kind === 'bitmap') s.figure.bits = await pngToBits(s.figure.png, s.figure.width, s.figure.height);
  state.project = p;
  state.sources.clear();
  state.current = 0;
  state.placing = null;
  state.selected = null;
  render();
}

async function exportPdf() {
  if (!state.project.sheets.length) { toast('Add a sketch, photo or 3D model first.'); return; }
  const problems = checkProject(state.project);
  if (problems.length) toast(`Check before filing: ${problems[0]}`);
  const pages = state.project.sheets.map((_, i) => layoutSheet(state.project, i));
  const bytes = await buildPdf(pages, { deflate: browserDeflate, title: `${fileStem()} drawings` });
  download(new Blob([bytes], { type: 'application/pdf' }), `${fileStem()}-drawings.pdf`);
}

function wireFiles() {
  $('#file').addEventListener('change', async (e) => { await addFiles([...e.target.files]); e.target.value = ''; });
  $('#example').addEventListener('click', loadExample);
  $('#save').addEventListener('click', () => {
    if (!state.project.sheets.length) { toast('There is nothing to save yet.'); return; }
    download(new Blob([JSON.stringify(serialise())], { type: 'application/json' }), `${fileStem()}.linework.json`);
  });
  $('#open').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (state.project.sheets.length && !confirmReplace()) return;
    try { await openProject(await file.text()); changed(false); toast(`Opened ${file.name}.`); } catch (err) { toast(err.message); }
  });
  $('#export-pdf').addEventListener('click', () => exportPdf().catch((err) => toast(`The PDF couldn't be made: ${err.message}`)));
  $('#export-svg').addEventListener('click', () => {
    if (!state.layout) return;
    download(new Blob([sheetToSvg(state.layout, { title: `FIG. ${state.current + 1}` })], { type: 'image/svg+xml' }), `${fileStem()}-fig-${state.current + 1}.svg`);
  });
  // Drop files anywhere on the page.
  document.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types ?? [])].includes('Files')) { e.preventDefault(); document.body.classList.add('dropping'); } });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
  document.addEventListener('drop', (e) => {
    document.body.classList.remove('dropping');
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    addFiles([...e.dataTransfer.files]);
  });
}

async function start() {
  wireSettings();
  wireStage();
  wireFiles();
  try {
    const saved = localStorage.getItem(STORE);
    if (saved) await openProject(saved);
  } catch {
    /* an old or broken save: start fresh */
  }
  render();
}
start();
