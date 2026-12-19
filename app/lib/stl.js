// Reads STL files, the 3D format most CAD programs and 3D printers export.
// Both kinds work: binary (most common) and text ("solid ... facet normal ...").

export class StlError extends Error {}

const MAX_TRIANGLES = 2_000_000;

/**
 * @param {ArrayBuffer|Uint8Array} input
 * @returns {{ positions: Float32Array, count: number }} 9 numbers per triangle: x1 y1 z1 x2 y2 z2 x3 y3 z3
 */
export function parseStl(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 15) throw new StlError("This file is too small to be an STL model.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // A binary STL's size is exactly 84 + 50 bytes per triangle. Check that first,
  // because some binary files also start with the word "solid".
  if (bytes.length >= 84) {
    const n = view.getUint32(80, true);
    if (84 + n * 50 === bytes.length) return readBinary(view, n);
  }
  const head = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.length, 512))).trimStart().toLowerCase();
  if (head.startsWith('solid')) return readText(new TextDecoder().decode(bytes));
  throw new StlError("This doesn't look like an STL file. Export your model as STL from your CAD program and try again.");
}

function readBinary(view, n) {
  if (n === 0) throw new StlError('This STL file has no triangles in it.');
  if (n > MAX_TRIANGLES) throw new StlError(`This model has ${n.toLocaleString('en')} triangles. Linework handles up to 2 million; export it at a lower resolution.`);
  const positions = new Float32Array(n * 9);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const o = 84 + i * 50 + 12; // skip the stored normal; it's often wrong, so we work it out ourselves
    for (let j = 0; j < 9; j++) positions[k++] = view.getFloat32(o + j * 4, true);
  }
  return finish(positions);
}

function readText(text) {
  const nums = [];
  const re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g;
  let m;
  while ((m = re.exec(text))) {
    nums.push(Number(m[1]), Number(m[2]), Number(m[3]));
    if (nums.length > MAX_TRIANGLES * 9) throw new StlError('This model has more than 2 million triangles. Export it at a lower resolution.');
  }
  if (!nums.length) throw new StlError('This STL file has no triangles in it.');
  if (nums.length % 9) throw new StlError('This STL file is cut short: a triangle is missing a corner.');
  return finish(Float32Array.from(nums));
}

function finish(positions) {
  for (let i = 0; i < positions.length; i++) {
    if (!Number.isFinite(positions[i])) throw new StlError('This STL file has broken numbers in it. Try exporting it again.');
  }
  return { positions, count: positions.length / 9 };
}

/** The smallest box around the model. */
export function bounds(positions) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      const v = positions[i + a];
      if (v < min[a]) min[a] = v;
      if (v > max[a]) max[a] = v;
    }
  }
  return { min, max, size: Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) };
}

/** Writes a binary STL, for the example model and tests. */
export function writeStl(positions, name = 'linework') {
  const n = positions.length / 9;
  const buf = new ArrayBuffer(84 + n * 50);
  const view = new DataView(buf);
  const label = new TextEncoder().encode(name.slice(0, 79));
  new Uint8Array(buf).set(label, 0);
  view.setUint32(80, n, true);
  for (let i = 0; i < n; i++) {
    const o = 84 + i * 50 + 12;
    for (let j = 0; j < 9; j++) view.setFloat32(o + j * 4, positions[i * 9 + j], true);
  }
  return new Uint8Array(buf);
}
