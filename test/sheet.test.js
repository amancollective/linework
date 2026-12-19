import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../app/lib/sheet.js';

const lines = (w = 100, h = 50) => ({ kind: 'lines', width: w, height: h, segments: [0, 0, w, 0, w, 0, w, h] });
function project() {
  const p = S.newProject();
  p.sheets.push({ id: 's1', name: 'Front', figure: lines(), lineWeight: 0.75, callouts: [] }, { id: 's2', name: 'Top', figure: lines(40, 80), lineWeight: 0.75, callouts: [] });
  return p;
}

test('margins follow 37 CFR 1.84 and numerals are tall enough', () => {
  const cm = (pt) => (pt / 72) * 2.54;
  assert.ok(Math.abs(cm(S.MARGINS.top) - 2.5) < 1e-9);
  assert.ok(Math.abs(cm(S.MARGINS.left) - 2.5) < 1e-9);
  assert.ok(Math.abs(cm(S.MARGINS.right) - 1.5) < 1e-9);
  assert.ok(Math.abs(cm(S.MARGINS.bottom) - 1.0) < 1e-9);
  // Helvetica digits are 0.72 of the text size tall. They must be at least 0.32 cm.
  assert.ok(cm(S.SIZES.numeral * 0.72) >= 0.32);
  assert.equal(S.PAGES.letter.width, 612);
  assert.ok(Math.abs(S.PAGES.a4.width / 72 * 2.54 - 21) < 0.01);
});

test('figures fit inside the margins and keep their shape', () => {
  for (const page of ['letter', 'a4']) for (const f of [lines(1000, 10), lines(10, 1000), lines(3, 4)]) {
    const s = S.sight(page), b = S.figureBox(page, f);
    assert.ok(b.x >= s.x && b.y >= s.y && b.x + b.w <= s.x + s.w + 1e-9 && b.y + b.h <= s.y + s.h + 1e-9);
    assert.ok(Math.abs(b.w / b.h - f.width / f.height) < 1e-9);
  }
});

test('numerals go 10, 12, 14 and renumber in the order they appear', () => {
  const p = project();
  const a = S.addPart(p, 'Lid'), b = S.addPart(p, 'Body'), c = S.addPart(p, 'Spare');
  assert.deepEqual([a.numeral, b.numeral, c.numeral], [10, 12, 14]);
  p.sheets[0].callouts.push({ part: b.id, ax: 0.5, ay: 0.5, lx: 1.1, ly: 0.5 }, { part: a.id, ax: 0.1, ay: 0.1, lx: -0.1, ly: -0.1 });
  S.renumber(p);
  assert.deepEqual(p.parts.map((x) => `${x.numeral} ${x.name}`), ['10 Body', '12 Lid', '14 Spare']);
});

test('problems are listed in plain words', () => {
  const p = project();
  const a = S.addPart(p, 'Lid');
  const b = S.addPart(p, 'Body');
  b.numeral = '10';
  p.sheets[0].callouts.push({ part: a.id, ax: 0, ay: 0, lx: 0, ly: 0 });
  const problems = S.checkProject(p);
  assert.ok(problems.some((x) => /10 is used for both "Lid" and "Body"/.test(x)));
  assert.ok(problems.some((x) => /isn't on any sheet yet/.test(x)));
  b.numeral = 'twelve';
  assert.ok(S.checkProject(p).some((x) => /isn't a usable reference numeral/.test(x)));
  assert.deepEqual(S.checkProject(S.newProject()), ['Add a sketch, photo or 3D model first.']);
});

test('a sheet has its number, figure label, lines and numerals with lead lines', () => {
  const p = project();
  const part = S.addPart(p, 'Lid');
  p.sheets[1].callouts.push({ part: part.id, ax: 0.5, ay: 0.1, ...S.suggestLabel(0.5, 0.1) });
  const d = S.layoutSheet(p, 1);
  assert.equal(d.width, 612);
  assert.ok(d.texts.some((t) => t.text === '2/2'));
  assert.ok(d.texts.some((t) => t.text === 'FIG. 2'));
  const num = d.texts.find((t) => t.text === '10');
  assert.equal(num.size, 14);
  assert.equal(d.lines.filter((l) => l.w === 0.75).length, 2);
  const lead = d.lines.find((l) => l.w === 0.6);
  assert.ok(lead, 'a lead line');
  assert.ok(Math.abs(lead.x2 - (d.fig.x + d.fig.w * 0.5)) < 1e-9 && Math.abs(lead.y2 - (d.fig.y + d.fig.h * 0.1)) < 1e-9, 'it ends on the part');
  assert.ok(lead.y1 < lead.y2, 'it starts at the numeral, above the drawing');
  // Everything stays inside the margins.
  const s = S.sight('letter');
  for (const t of d.texts) assert.ok(t.y > s.y && t.y < s.y + s.h, t.text);
  // One sheet alone has no sheet number.
  p.sheets.pop();
  assert.ok(!S.layoutSheet(p, 0).texts.some((t) => /\//.test(t.text)));
});

test('a numeral placed off the page is pulled back inside the margins', () => {
  const p = project();
  const part = S.addPart(p, 'Lid');
  p.sheets[0].callouts.push({ part: part.id, ax: 0.5, ay: 0.5, lx: 9, ly: -9 });
  const d = S.layoutSheet(p, 0);
  const s = S.sight('letter');
  const lab = d.labels[0];
  assert.ok(lab.lx + lab.w / 2 <= s.x + s.w && lab.ly >= s.y);
});

test('suggested numerals sit just outside the drawing', () => {
  const r = S.suggestLabel(0.9, 0.5);
  assert.ok(r.lx > 1 && Math.abs(r.ly - 0.5) < 1e-9);
  const c = S.suggestLabel(0.5, 0.5);
  assert.ok(c.lx > 1);
  assert.deepEqual(S.toFigure({ x: 10, y: 20, w: 100, h: 50 }, 60, 45), { x: 0.5, y: 0.5 });
});

test('saved projects are checked when opened', () => {
  assert.throws(() => S.readProject('nope'), /isn't a Linework project/);
  assert.throws(() => S.readProject({ app: 'other', sheets: [], parts: [] }), /isn't a Linework project/);
  assert.throws(() => S.readProject({ app: 'linework', parts: [], sheets: [{ figure: { kind: 'bitmap', png: 'javascript:alert(1)' } }] }), /can't read/);
  const p = S.readProject(JSON.stringify({ app: 'linework', page: 'tabloid', parts: [{ id: 'a', numeral: 10, name: 'Lid' }], sheets: [{ name: 'x', figure: { kind: 'lines', width: 2, height: 2, segments: [0, 0, 'bad', 1] }, callouts: [{ part: 'a', ax: 0.5, ay: 0.5, lx: 1, ly: 1 }, { part: 'ghost', ax: 0, ay: 0, lx: 0, ly: 0 }] }] }));
  assert.equal(p.page, 'letter');
  assert.deepEqual(p.sheets[0].figure.segments, [0, 0, 0, 1]);
  assert.equal(p.sheets[0].callouts.length, 1);
  assert.equal(p.parts[0].numeral, '10');
});

test('text widths match Helvetica', () => {
  assert.equal(S.textWidth('10', 10), 11.12);
  assert.ok(Math.abs(S.textWidth('FIG. 1', 10) - (6.11 + 2.78 + 7.78 + 2.78 + 2.78 + 5.56)) < 1e-9);
});
