// Turns a sketch or a photo into black-and-white line art.
//
// Sketch: evens out the paper (shadows, yellowed paper, uneven light), then keeps the
//   pen and pencil strokes and drops specks.
// Photo: finds the edges of things (Canny edge detection), keeps the longer ones and
//   drops texture and noise.
//
// Works on plain { width, height, data } pictures (RGBA, like a canvas ImageData),
// so it runs the same in the browser and in tests.

/**
 * @typedef {{ width: number, height: number, bits: Uint8Array }} Bitmap  1 means black
 * @param {{ width: number, height: number, data: Uint8ClampedArray|Uint8Array }} img
 * @param {{ mode?: 'sketch'|'photo', detail?: number, weight?: number }} o
 *   detail: 0 (only the strongest lines) to 1 (every faint line). Default 0.5.
 *   weight: line thickness in pixels added around each line, 0 to 4. Default 0 for sketches, 1 for photos.
 * @returns {Bitmap}
 */
export function toLineArt(img, o = {}) {
  const { width: w, height: h } = img;
  if (!(w > 0 && h > 0) || img.data.length < w * h * 4) throw new Error('That picture is empty.');
  const detail = clamp(o.detail ?? 0.5, 0, 1);
  const gray = toGray(img);
  let bits = o.mode === 'photo' ? photoEdges(gray, w, h, detail) : sketchStrokes(gray, w, h, detail);
  const minArea = Math.max(3, Math.round(Math.max(w, h) * (o.mode === 'photo' ? 0.03 : 0.004) * (1.4 - detail)));
  bits = dropSmall(bits, w, h, minArea);
  const weight = Math.round(clamp(o.weight ?? (o.mode === 'photo' ? 1 : 0), 0, 4));
  for (let i = 0; i < weight; i++) bits = thicken(bits, w, h);
  return { width: w, height: h, bits };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, Number(v) || 0));

/** Grey from 0 (black) to 255 (white), with see-through parts treated as white paper. */
export function toGray(img) {
  const n = img.width * img.height;
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = img.data[i * 4 + 3] / 255;
    const y = 0.299 * img.data[i * 4] + 0.587 * img.data[i * 4 + 1] + 0.114 * img.data[i * 4 + 2];
    g[i] = y * a + 255 * (1 - a);
  }
  return g;
}

/** A fast blur: the average of a square around each pixel, using a summed table. */
export function boxBlur(src, w, h, r) {
  const S = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += src[y * w + x];
      S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const sum = S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0];
      out[y * w + x] = sum / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

function sketchStrokes(g, w, h, detail) {
  // The paper's brightness around each pixel, from a wide blur. Dividing by it
  // turns shadows and tinted paper white while strokes stay dark.
  const r = Math.max(6, Math.round(Math.min(w, h) / 25));
  const paper = boxBlur(boxBlur(g, w, h, r), w, h, r);
  const cut = 0.62 + 0.28 * detail; // how much darker than the paper a stroke must be
  const bits = new Uint8Array(w * h);
  for (let i = 0; i < g.length; i++) bits[i] = g[i] / Math.max(paper[i], 1) < cut ? 1 : 0;
  return bits;
}

function photoEdges(g, w, h, detail) {
  const r = Math.max(1, Math.round(Math.max(w, h) / 900));
  const blur = boxBlur(boxBlur(g, w, h, r), w, h, r);
  const mag = new Float32Array(w * h), dir = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = -blur[i - w - 1] - 2 * blur[i - 1] - blur[i + w - 1] + blur[i - w + 1] + 2 * blur[i + 1] + blur[i + w + 1];
      const gy = -blur[i - w - 1] - 2 * blur[i - w] - blur[i - w + 1] + blur[i + w - 1] + 2 * blur[i + w] + blur[i + w + 1];
      mag[i] = Math.hypot(gx, gy);
      const a = ((Math.atan2(gy, gx) * 180) / Math.PI + 180) % 180;
      dir[i] = a < 22.5 || a >= 157.5 ? 0 : a < 67.5 ? 1 : a < 112.5 ? 2 : 3;
    }
  }
  // Keep only the crest of each edge, one pixel wide.
  const thin = new Float32Array(w * h);
  const step = [[1, 0], [1, 1], [0, 1], [-1, 1]];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, [dx, dy] = step[dir[i]];
      if (mag[i] >= mag[i + dy * w + dx] && mag[i] >= mag[i - dy * w - dx]) thin[i] = mag[i];
    }
  }
  // Strong edges start lines; weaker ones continue them. Thresholds come from the
  // picture itself, so dark and bright photos behave alike.
  // Edges weaker than a share of the strongest ones are texture, not shape.
  const strong = Math.max(percentile(thin, 1 - (0.04 + 0.16 * detail)), percentile(thin, 0.99) * (0.5 - 0.4 * detail));
  const weak = strong * 0.45;
  const bits = new Uint8Array(w * h);
  const stack = [];
  for (let i = 0; i < thin.length; i++) if (thin[i] >= strong && thin[i] > 0) { bits[i] = 1; stack.push(i); }
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = yy * w + xx;
      if (!bits[j] && thin[j] >= weak && thin[j] > 0) { bits[j] = 1; stack.push(j); }
    }
  }
  return bits;
}

function percentile(values, p) {
  const nz = [];
  for (let i = 0; i < values.length; i++) if (values[i] > 0) nz.push(values[i]);
  if (!nz.length) return Infinity;
  nz.sort((a, b) => a - b);
  return nz[Math.min(nz.length - 1, Math.floor(p * nz.length))];
}

/** Removes groups of black pixels smaller than minArea (specks, dust, texture). */
export function dropSmall(bits, w, h, minArea) {
  if (minArea <= 1) return bits;
  const out = new Uint8Array(bits);
  const seen = new Uint8Array(w * h);
  const group = [];
  for (let s = 0; s < bits.length; s++) {
    if (!bits[s] || seen[s]) continue;
    group.length = 0;
    const stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const i = stack.pop();
      group.push(i);
      const x = i % w, y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (bits[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    if (group.length < minArea) for (const i of group) out[i] = 0;
  }
  return out;
}

/** Makes every line one pixel thicker on each side. */
export function thicken(bits, w, h) {
  const out = new Uint8Array(bits);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!bits[y * w + x]) continue;
    if (x > 0) out[y * w + x - 1] = 1;
    if (x < w - 1) out[y * w + x + 1] = 1;
    if (y > 0) out[(y - 1) * w + x] = 1;
    if (y < h - 1) out[(y + 1) * w + x] = 1;
  }
  return out;
}

/** The smallest box around the black pixels, with a little space, so empty paper is cut off. */
export function cropBox(bm, pad = 4) {
  let x0 = bm.width, y0 = bm.height, x1 = -1, y1 = -1;
  for (let y = 0; y < bm.height; y++) for (let x = 0; x < bm.width; x++) {
    if (!bm.bits[y * bm.width + x]) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  return { x: Math.max(0, x0 - pad), y: Math.max(0, y0 - pad), w: Math.min(bm.width, x1 + pad + 1) - Math.max(0, x0 - pad), h: Math.min(bm.height, y1 + pad + 1) - Math.max(0, y0 - pad) };
}

/** Cuts a box out of a bitmap. */
export function crop(bm, box) {
  const bits = new Uint8Array(box.w * box.h);
  for (let y = 0; y < box.h; y++) bits.set(bm.bits.subarray((box.y + y) * bm.width + box.x, (box.y + y) * bm.width + box.x + box.w), y * box.w);
  return { width: box.w, height: box.h, bits };
}

/** Packs a bitmap into rows of bits, 1 for black, as PDFs and PNGs store them. */
export function packBits(bm) {
  const rowBytes = Math.ceil(bm.width / 8);
  const out = new Uint8Array(rowBytes * bm.height);
  for (let y = 0; y < bm.height; y++) for (let x = 0; x < bm.width; x++) {
    if (bm.bits[y * bm.width + x]) out[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
  }
  return out;
}
