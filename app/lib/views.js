// Draws a 3D model from one side as clean lines, the way a patent drawing shows it:
// outlines, sharp edges and the edges of flat faces, with hidden lines removed.
//
// How it works:
// 1. Join the triangles into a mesh, so each edge knows the one or two faces beside it.
// 2. Keep the edges that matter: the outline (silhouette), sharp creases and open edges.
// 3. Paint every triangle into a small depth picture (a z-buffer) and drop the parts of
//    each edge that something nearer covers.

import { bounds } from './stl.js';

/** The views Linework offers. "toward" points from the model to the viewer, with z up. */
export const VIEWS = {
  iso: { name: 'Isometric view', toward: [1, -1, 0.82] },
  'iso-back': { name: 'Rear isometric view', toward: [-1, 1, 0.82] },
  front: { name: 'Front view', toward: [0, -1, 0] },
  back: { name: 'Rear view', toward: [0, 1, 0] },
  right: { name: 'Right side view', toward: [1, 0, 0] },
  left: { name: 'Left side view', toward: [-1, 0, 0] },
  top: { name: 'Top view', toward: [0, 0, 1] },
  bottom: { name: 'Bottom view', toward: [0, 0, -1] },
};

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Screen directions for a view: right, up and toward the viewer. */
export function camera(toward, upAxis = 'z') {
  const d = norm(toward);
  let up = upAxis === 'y' ? [0, 1, 0] : [0, 0, 1];
  if (Math.abs(dot(up, d)) > 0.999) up = [0, 1, 0];
  const right = norm(cross(up, d));
  return { right, up: cross(d, right), toward: d };
}

/**
 * Welds matching corners together and lists each edge with the faces beside it.
 * @param {Float32Array} positions  9 numbers per triangle
 */
export function buildMesh(positions) {
  const b = bounds(positions);
  const tol = Math.max(b.size, 1e-9) * 1e-6;
  const ids = new Map();
  const verts = [];
  const tris = [];
  const vid = (x, y, z) => {
    const key = `${Math.round(x / tol)},${Math.round(y / tol)},${Math.round(z / tol)}`;
    let id = ids.get(key);
    if (id === undefined) { id = verts.length / 3; ids.set(key, id); verts.push(x, y, z); }
    return id;
  };
  const normals = [];
  for (let i = 0; i < positions.length; i += 9) {
    const a = vid(positions[i], positions[i + 1], positions[i + 2]);
    const c1 = vid(positions[i + 3], positions[i + 4], positions[i + 5]);
    const c2 = vid(positions[i + 6], positions[i + 7], positions[i + 8]);
    if (a === c1 || c1 === c2 || a === c2) continue;
    const p = (k) => [verts[k * 3], verts[k * 3 + 1], verts[k * 3 + 2]];
    const A = p(a), B = p(c1), C = p(c2);
    const n = cross([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]);
    if (Math.hypot(...n) < tol * tol) continue; // a sliver with no area
    tris.push(a, c1, c2);
    normals.push(...norm(n));
  }
  // Each edge: its two corners and the faces that share it.
  const edgeMap = new Map();
  for (let t = 0; t < tris.length / 3; t++) {
    for (let e = 0; e < 3; e++) {
      const u = tris[t * 3 + e], v = tris[t * 3 + ((e + 1) % 3)];
      const key = u < v ? `${u},${v}` : `${v},${u}`;
      const rec = edgeMap.get(key);
      if (rec) rec.faces.push(t);
      else edgeMap.set(key, { a: Math.min(u, v), b: Math.max(u, v), faces: [t] });
    }
  }
  return { verts: Float32Array.from(verts), tris: Uint32Array.from(tris), normals: Float32Array.from(normals), edges: [...edgeMap.values()], size: b.size };
}

/**
 * The visible lines of the model from one side.
 * @param {ReturnType<typeof buildMesh>} mesh
 * @param {{ view?: string, toward?: number[], crease?: number, resolution?: number }} o
 *   crease: the angle in degrees above which an edge between two faces is drawn (default 30)
 * @returns {{ segments: Float32Array, width: number, height: number, name: string }}
 *   segments are x1 y1 x2 y2 in model units, with y pointing down the page, starting at 0,0
 */
export function drawView(mesh, o = {}) {
  const v = VIEWS[o.view] ?? VIEWS.iso;
  const cam = camera(o.toward ?? v.toward);
  const creaseCos = Math.cos(((o.crease ?? 30) * Math.PI) / 180);
  const R = o.resolution ?? 1400;

  // Project every corner: screen x, screen y (up), depth (bigger is nearer).
  const nv = mesh.verts.length / 3;
  const sx = new Float64Array(nv), sy = new Float64Array(nv), sz = new Float64Array(nv);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < nv; i++) {
    const p = [mesh.verts[i * 3], mesh.verts[i * 3 + 1], mesh.verts[i * 3 + 2]];
    sx[i] = dot(p, cam.right); sy[i] = dot(p, cam.up); sz[i] = dot(p, cam.toward);
    if (sx[i] < minX) minX = sx[i]; if (sx[i] > maxX) maxX = sx[i];
    if (sy[i] < minY) minY = sy[i]; if (sy[i] > maxY) maxY = sy[i];
  }
  const width = maxX - minX || 1e-9, height = maxY - minY || 1e-9;
  const scale = (R - 4) / Math.max(width, height);
  const W = Math.ceil(width * scale) + 4, H = Math.ceil(height * scale) + 4;
  const px = (i) => (sx[i] - minX) * scale + 2;
  const py = (i) => (maxY - sy[i]) * scale + 2;

  // 1. The depth picture.
  const zbuf = new Float32Array(W * H).fill(-Infinity);
  const nt = mesh.tris.length / 3;
  for (let t = 0; t < nt; t++) {
    const a = mesh.tris[t * 3], b = mesh.tris[t * 3 + 1], c = mesh.tris[t * 3 + 2];
    fillTriangle(zbuf, W, H, px(a), py(a), sz[a], px(b), py(b), sz[b], px(c), py(c), sz[c]);
  }

  // 2. Which edges to draw.
  const facing = new Float64Array(nt);
  for (let t = 0; t < nt; t++) facing[t] = mesh.normals[t * 3] * cam.toward[0] + mesh.normals[t * 3 + 1] * cam.toward[1] + mesh.normals[t * 3 + 2] * cam.toward[2];
  const keep = [];
  for (const e of mesh.edges) {
    if (e.faces.length !== 2) { keep.push(e); continue; } // open edges, and edges shared by 3+ faces
    const [f, g] = e.faces;
    const cos = mesh.normals[f * 3] * mesh.normals[g * 3] + mesh.normals[f * 3 + 1] * mesh.normals[g * 3 + 1] + mesh.normals[f * 3 + 2] * mesh.normals[g * 3 + 2];
    const silhouette = (facing[f] > 1e-9) !== (facing[g] > 1e-9);
    if (silhouette || cos < creaseCos) keep.push(e);
  }

  // 3. Keep only the visible parts. A point is hidden when every nearby pixel has
  // something clearly nearer than it, which stops faces beside an edge hiding it.
  const eps = Math.max(width, height) * 0.004;
  const hidden = (x, y, z) => {
    const cx = Math.round(x), cy = Math.round(y);
    let least = Infinity;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = cx + dx, yy = cy + dy;
      const d = xx < 0 || yy < 0 || xx >= W || yy >= H ? -Infinity : zbuf[yy * W + xx];
      if (d < least) least = d;
    }
    return least > z + eps;
  };
  const out = [];
  const toModel = (x, y) => [(x - 2) / scale, (y - 2) / scale];
  for (const e of keep) {
    const x1 = px(e.a), y1 = py(e.a), z1 = sz[e.a], x2 = px(e.b), y2 = py(e.b), z2 = sz[e.b];
    const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 1.5));
    let runStart = -1;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const vis = !hidden(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, z1 + (z2 - z1) * t);
      if (vis && runStart < 0) runStart = t;
      if ((!vis || s === steps) && runStart >= 0) {
        const tEnd = vis ? t : (s - 1) / steps;
        if (tEnd > runStart) {
          const [ax, ay] = toModel(x1 + (x2 - x1) * runStart, y1 + (y2 - y1) * runStart);
          const [bx, by] = toModel(x1 + (x2 - x1) * tEnd, y1 + (y2 - y1) * tEnd);
          out.push(ax, ay, bx, by);
        }
        runStart = -1;
      }
    }
  }
  const unique = dropRepeats(out, 0.5 / scale);
  return { segments: Float32Array.from(o.join === false ? unique : joinSegments(unique)), width, height, name: v.name };
}

// Paints one triangle's depth, keeping the nearest.
function fillTriangle(zbuf, W, H, x0, y0, z0, x1, y1, z1, x2, y2, z2) {
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxY = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(area) < 1e-12) return; // seen edge-on: covers nothing
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const w0 = ((x1 - x) * (y2 - y) - (x2 - x) * (y1 - y)) / area;
      const w1 = ((x2 - x) * (y0 - y) - (x0 - x) * (y2 - y)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
      const z = w0 * z0 + w1 * z1 + w2 * z2;
      const i = y * W + x;
      if (z > zbuf[i]) zbuf[i] = z;
    }
  }
}

// Edges at the back of a model often land exactly on edges at the front. Keep one.
function dropRepeats(flat, tol) {
  const seen = new Set();
  const out = [];
  const q = (v) => Math.round(v / tol);
  for (let i = 0; i < flat.length; i += 4) {
    let a = `${q(flat[i])},${q(flat[i + 1])}`, b = `${q(flat[i + 2])},${q(flat[i + 3])}`;
    if (a === b) continue;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(flat[i], flat[i + 1], flat[i + 2], flat[i + 3]);
  }
  return out;
}

// Joins pieces that continue in a straight line, so the PDF stays small.
export function joinSegments(flat) {
  const out = [];
  for (let i = 0; i < flat.length; i += 4) {
    const n = out.length;
    if (n) {
      const px1 = out[n - 4], py1 = out[n - 3], px2 = out[n - 2], py2 = out[n - 1];
      const [x1, y1, x2, y2] = [flat[i], flat[i + 1], flat[i + 2], flat[i + 3]];
      if (Math.abs(px2 - x1) < 1e-9 && Math.abs(py2 - y1) < 1e-9) {
        const c = (px2 - px1) * (y2 - py1) - (py2 - py1) * (x2 - px1);
        const len = Math.hypot(px2 - px1, py2 - py1) * Math.hypot(x2 - px1, y2 - py1);
        const forward = (px2 - px1) * (x2 - x1) + (py2 - py1) * (y2 - y1) > 0;
        if (len > 0 && forward && Math.abs(c) / len < 1e-6) { out[n - 2] = x2; out[n - 1] = y2; continue; }
      }
    }
    out.push(flat[i], flat[i + 1], flat[i + 2], flat[i + 3]);
  }
  return out;
}
