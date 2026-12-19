import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { buildPdf } from '../app/lib/pdf.js';
import { sheetToSvg } from '../app/lib/svg.js';

const page = {
  width: 612, height: 792,
  lines: [{ x1: 100, y1: 100, x2: 200, y2: 100, w: 0.75 }, { x1: 100, y1: 100, x2: 100, y2: 200, w: 0.6 }],
  texts: [{ x: 306, y: 780, size: 18, text: 'FIG. 1', align: 'middle' }, { x: 50, y: 50, size: 14, text: 'a(b)\\c', align: 'start' }],
  images: [{ x: 300, y: 300, w: 80, h: 40, bitmap: { width: 10, height: 5, bits: Uint8Array.from({ length: 50 }, (_, i) => i % 3 === 0 ? 1 : 0) } }],
  labels: [],
};
const make = (pages = [page]) => buildPdf(pages, { deflate: (b) => zlib.deflateSync(b), title: 'Test (drawings)', date: new Date('2026-01-02T03:04:05Z') });

test('the PDF is well formed: every object is where the index says', async () => {
  const pdf = Buffer.from(await make([page, page]));
  const s = pdf.toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4'));
  assert.ok(s.endsWith('%%EOF\n'));
  const start = Number(/startxref\n(\d+)/.exec(s)[1]);
  assert.equal(s.slice(start, start + 4), 'xref');
  const [, count] = /xref\n0 (\d+)/.exec(s);
  const rows = s.slice(start).split('\n').slice(2, 2 + Number(count));
  rows.slice(1).forEach((row, i) => {
    const at = Number(row.slice(0, 10));
    assert.equal(s.slice(at, at + `${i + 1} 0 obj`.length), `${i + 1} 0 obj`, `object ${i + 1}`);
  });
  assert.match(s, /\/Count 2/);
  assert.match(s, /\/Title \(Test \\\(drawings\\\)\)/);
  assert.match(s, /\/CreationDate \(D:20260102030405Z\)/);
});

test('pages hold the lines, text and a 1-bit line art image', async () => {
  const s = Buffer.from(await make()).toString('latin1');
  assert.match(s, /\/Subtype \/Image \/Width 10 \/Height 5 \/ImageMask true \/BitsPerComponent 1 \/Decode \[1 0\]/);
  const streams = [...s.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => zlib.inflateSync(Buffer.from(m[1], 'latin1')));
  const content = streams.map((b) => b.toString('latin1')).find((t) => t.includes('BT'));
  assert.match(content, /0\.75 w\n100 692 m 200 692 l\nS/);
  assert.match(content, /0\.6 w\n100 692 m 100 592 l\nS/);
  assert.match(content, /\(FIG\. 1\) Tj/);
  assert.match(content, /\(a\\\(b\\\)\\\\c\) Tj/);
  assert.match(content, /q 80 0 0 40 300 452 cm \/Im1 Do Q/);
  const image = streams.find((b) => b.length === 10); // 2 bytes a row, 5 rows
  assert.ok(image);
});

test('centred text is placed by its Helvetica width', async () => {
  const s = Buffer.from(await make()).toString('latin1');
  const content = [...s.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1')).find((t) => t.includes('FIG'));
  const x = Number(/BT \/F1 18 Tf ([\d.]+) 12 Td \(FIG\. 1\)/.exec(content)[1]);
  assert.ok(Math.abs(x - (306 - (0.611 + 0.278 + 0.778 + 0.278 + 0.278 + 0.556) * 18 / 2)) < 0.01);
});

test('the SVG matches the sheet and escapes text', () => {
  const svg = sheetToSvg({ ...page, texts: [{ x: 1, y: 2, size: 14, text: '<10>&', align: 'middle' }] }, { title: 'FIG. 1 "x"', imageHref: () => 'data:image/png;base64,AAAA' });
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="612pt" height="792pt" viewBox="0 0 612 792">/);
  assert.match(svg, /<title>FIG. 1 &quot;x&quot;<\/title>/);
  assert.match(svg, />&lt;10&gt;&amp;<\/text>/);
  assert.match(svg, /stroke-width="0.75"/);
  assert.match(svg, /<image x="300" y="300" width="80" height="40" preserveAspectRatio="none" href="data:image\/png;base64,AAAA"\/>/);
});
