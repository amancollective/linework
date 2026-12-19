// Shapes for tests.
export function cube(s = 10) {
  const v = [[0, 0, 0], [s, 0, 0], [s, s, 0], [0, s, 0], [0, 0, s], [s, 0, s], [s, s, s], [0, s, s]];
  // Each face as two triangles, wound so they face outward.
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const out = [];
  for (const [a, b, c, d] of faces) out.push(...v[a], ...v[b], ...v[c], ...v[a], ...v[c], ...v[d]);
  return Float32Array.from(out);
}

export function cylinder(r = 10, h = 20, n = 48) {
  const out = [];
  const p = (j, z) => [r * Math.cos((2 * Math.PI * j) / n), r * Math.sin((2 * Math.PI * j) / n), z];
  for (let j = 0; j < n; j++) {
    out.push(...p(j, 0), ...p(j + 1, 0), ...p(j + 1, h), ...p(j, 0), ...p(j + 1, h), ...p(j, h));
    out.push(0, 0, h, ...p(j, h), ...p(j + 1, h));
    out.push(0, 0, 0, ...p(j + 1, 0), ...p(j, 0));
  }
  return Float32Array.from(out);
}

/** An RGBA picture filled with a colour, with a helper to paint. */
export function picture(w, h, fill = [240, 236, 225]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...fill, 255], i * 4);
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < w && y < h) data.set([c, c, c, 255], (y * w + x) * 4); };
  return { width: w, height: h, data, set };
}
