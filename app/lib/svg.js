// Draws a laid-out sheet (see sheet.js) as SVG: on screen while you edit, and as
// an SVG file to export. Text uses Helvetica, the same font as the PDF.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const n2 = (v) => Math.round(v * 100) / 100;

/**
 * @param {ReturnType<import('./sheet.js').layoutSheet>} d
 * @param {{ imageHref?: (bitmap: object) => string, title?: string }} o
 *   imageHref gives a picture address for line art, usually the PNG kept with the sheet.
 */
export function sheetToSvg(d, o = {}) {
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${n2(d.width)}pt" height="${n2(d.height)}pt" viewBox="0 0 ${n2(d.width)} ${n2(d.height)}">`];
  if (o.title) out.push(`<title>${esc(o.title)}</title>`);
  out.push(`<rect width="${n2(d.width)}" height="${n2(d.height)}" fill="#ffffff"/>`);
  for (const im of d.images) {
    const href = o.imageHref ? o.imageHref(im.bitmap) : im.bitmap.png;
    if (href) out.push(`<image x="${n2(im.x)}" y="${n2(im.y)}" width="${n2(im.w)}" height="${n2(im.h)}" preserveAspectRatio="none" href="${esc(href)}"/>`);
  }
  const byWeight = new Map();
  for (const l of d.lines) {
    const k = n2(l.w);
    if (!byWeight.has(k)) byWeight.set(k, []);
    byWeight.get(k).push(`M${n2(l.x1)} ${n2(l.y1)}L${n2(l.x2)} ${n2(l.y2)}`);
  }
  for (const [w, parts] of byWeight) out.push(`<path d="${parts.join('')}" fill="none" stroke="#000000" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`);
  for (const t of d.texts) {
    out.push(`<text x="${n2(t.x)}" y="${n2(t.y)}" font-family="Helvetica, Arial, sans-serif" font-size="${n2(t.size)}" text-anchor="${t.align || 'start'}" fill="#000000">${esc(t.text)}</text>`);
  }
  out.push('</svg>');
  return out.join('');
}
