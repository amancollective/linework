// Makes app/examples/mug.stl, the made-up travel mug used by "Try the example".
//   node scripts/make-example.mjs
import { writeFileSync } from 'node:fs';
import { writeStl } from '../app/lib/stl.js';

const tris = [];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Adds a triangle, turned so it faces away from `inside` when given. */
function tri(a, b, c, inside) {
  if (inside) {
    const n = cross(sub(b, a), sub(c, a));
    const mid = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    if (dot(n, sub(mid, inside(mid))) < 0) [b, c] = [c, b];
  }
  tris.push(...a, ...b, ...c);
}

// The body: a profile of (radius, height) turned around the z axis. Going out along
// the base, up the outside, over the rim and down the inside keeps every face outward.
const profile = [[0, 0], [40, 0], [40, 30], [41.5, 30], [41.5, 56], [40, 56], [40, 92], [38.5, 95], [36, 95], [36, 6], [0, 6]];
const N = 72;
const at = ([r, z], j) => [r * Math.cos((2 * Math.PI * j) / N), r * Math.sin((2 * Math.PI * j) / N), z];
for (let i = 0; i < profile.length - 1; i++) {
  for (let j = 0; j < N; j++) {
    const A = at(profile[i], j), B = at(profile[i + 1], j), C = at(profile[i + 1], j + 1), D = at(profile[i], j + 1);
    if (profile[i][0] > 0) tri(A, D, C);
    if (profile[i + 1][0] > 0) tri(A, C, B);
  }
}

// The handle: a tube along a C shape on the right, its ends buried in the wall.
const path = [];
path.push([37.5, 0, 24]);
for (let k = 0; k <= 32; k++) {
  const a = -Math.PI / 2 + (Math.PI * k) / 32;
  path.push([46 + 26 * Math.cos(a), 0, 50 + 26 * Math.sin(a)]);
}
path.push([37.5, 0, 76]);
const R = 5.5, M = 24;
const ring = (k) => {
  const p = path[k];
  const q = path[Math.min(k + 1, path.length - 1)], o = path[Math.max(k - 1, 0)];
  let t = sub(q, o);
  const l = Math.hypot(...t); t = t.map((x) => x / l);
  const side = [0, 1, 0];
  const n = cross(t, side);
  return Array.from({ length: M }, (_, m) => {
    const a = (2 * Math.PI * m) / M;
    return [p[0] + R * (Math.cos(a) * n[0] + Math.sin(a) * side[0]), p[1] + R * (Math.cos(a) * n[1] + Math.sin(a) * side[1]), p[2] + R * (Math.cos(a) * n[2] + Math.sin(a) * side[2])];
  });
};
const nearestOnPath = (pt) => path.reduce((best, p) => (Math.hypot(...sub(pt, p)) < Math.hypot(...sub(pt, best)) ? p : best));
for (let k = 0; k < path.length - 1; k++) {
  const r1 = ring(k), r2 = ring(k + 1);
  for (let m = 0; m < M; m++) {
    const m2 = (m + 1) % M;
    tri(r1[m], r2[m], r2[m2], nearestOnPath);
    tri(r1[m], r2[m2], r1[m2], nearestOnPath);
  }
}

const out = new URL('../app/examples/mug.stl', import.meta.url);
writeFileSync(out, writeStl(Float32Array.from(tris), 'Linework example: travel mug'));
console.log(`Wrote ${tris.length / 9} triangles to app/examples/mug.stl`);
