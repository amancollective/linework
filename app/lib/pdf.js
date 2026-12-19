// Writes a PDF from laid-out sheets (see sheet.js), with no other library.
// Lines are vectors, text is Helvetica (built into every PDF reader, so nothing is
// embedded), and line art from sketches and photos is a 1-bit image: black lines,
// nothing else, as patent drawings need.

import { packBits } from './lineart.js';
import { textWidth } from './sheet.js';

const enc = new TextEncoder();
const n2 = (v) => (Math.round(v * 100) / 100).toString();
const pdfText = (s) => `(${String(s).replace(/[^\x20-\x7e]/g, '?').replace(/([()\\])/g, '\\$1')})`;
const pdfDate = (d) => `D:${d.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`;

/**
 * @param {ReturnType<import('./sheet.js').layoutSheet>[]} pages
 * @param {{ deflate: (bytes: Uint8Array) => Uint8Array|Promise<Uint8Array>, title?: string, date?: Date }} o
 *   deflate: zlib compression. In Node, zlib.deflateSync; in the browser, CompressionStream('deflate').
 * @returns {Promise<Uint8Array>}
 */
export async function buildPdf(pages, { deflate, title = 'Patent drawings', date = new Date() }) {
  const objects = []; // index + 1 is the object number
  const add = (body) => { objects.push(body); return objects.length; };
  const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const pagesId = add(null); // filled in at the end
  const pageIds = [];

  for (const p of pages) {
    const H = p.height;
    const ops = ['0 0 0 RG 0 0 0 rg 1 J 1 j'];
    const xobjects = [];
    for (const im of p.images) {
      const bm = im.bitmap;
      if (!bm.bits) continue;
      const data = await deflate(packBits(bm));
      const id = add({ dict: `<< /Type /XObject /Subtype /Image /Width ${bm.width} /Height ${bm.height} /ImageMask true /BitsPerComponent 1 /Decode [1 0] /Interpolate true /Filter /FlateDecode /Length ${data.length} >>`, data });
      const name = `Im${xobjects.length + 1}`;
      xobjects.push(`/${name} ${id} 0 R`);
      ops.push(`q ${n2(im.w)} 0 0 ${n2(im.h)} ${n2(im.x)} ${n2(H - im.y - im.h)} cm /${name} Do Q`);
    }
    // Group lines by thickness so each group is one path.
    const byWeight = new Map();
    for (const l of p.lines) {
      const key = n2(l.w);
      if (!byWeight.has(key)) byWeight.set(key, []);
      byWeight.get(key).push(`${n2(l.x1)} ${n2(H - l.y1)} m ${n2(l.x2)} ${n2(H - l.y2)} l`);
    }
    for (const [w, path] of byWeight) ops.push(`${w} w`, ...path, 'S');
    for (const t of p.texts) {
      const width = t.align === 'start' ? 0 : textWidthOf(t);
      const x = t.align === 'middle' ? t.x - width / 2 : t.align === 'end' ? t.x - width : t.x;
      ops.push(`BT /F1 ${n2(t.size)} Tf ${n2(x)} ${n2(H - t.y)} Td ${pdfText(t.text)} Tj ET`);
    }
    const content = await deflate(enc.encode(ops.join('\n')));
    const contentId = add({ dict: `<< /Filter /FlateDecode /Length ${content.length} >>`, data: content });
    const resources = `<< /Font << /F1 ${fontId} 0 R >>${xobjects.length ? ` /XObject << ${xobjects.join(' ')} >>` : ''} >>`;
    pageIds.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${n2(p.width)} ${n2(p.height)}] /Resources ${resources} /Contents ${contentId} 0 R >>`));
  }
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((i) => `${i} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  const infoId = add(`<< /Title ${pdfText(title)} /Producer (Linework) /CreationDate (${pdfDate(date)}) >>`);

  // Put it together, noting where each object starts for the index at the end.
  const chunks = [];
  let length = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); length += b.length; };
  push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  const offsets = [];
  objects.forEach((o, i) => {
    offsets.push(length);
    if (typeof o === 'string') push(`${i + 1} 0 obj\n${o}\nendobj\n`);
    else { push(`${i + 1} 0 obj\n${o.dict}\nstream\n`); push(o.data); push('\nendstream\nendobj\n'); }
  });
  const xref = length;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  push(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

const textWidthOf = (t) => textWidth(t.text, t.size);

/** zlib compression in the browser. */
export async function browserDeflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
