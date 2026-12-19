import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMesh, drawView, camera, joinSegments, VIEWS } from '../app/lib/views.js';
import { cube, cylinder } from './helpers.js';

const total = (seg) => { let s = 0; for (let i = 0; i < seg.length; i += 4) s += Math.hypot(seg[i + 2] - seg[i], seg[i + 3] - seg[i + 1]); return s; };

test('corners are joined so each edge knows its two faces', () => {
  const m = buildMesh(cube(10));
  assert.equal(m.verts.length / 3, 8);
  assert.equal(m.tris.length / 3, 12);
  assert.equal(m.edges.length, 18); // 12 cube edges and 6 face diagonals
  assert.ok(m.edges.every((e) => e.faces.length === 2));
});

test('camera directions for the standard views', () => {
  const f = camera(VIEWS.front.toward);
  assert.deepEqual(f.right.map((x) => Math.round(x) + 0), [1, 0, 0]);
  assert.deepEqual(f.up.map((x) => Math.round(x) + 0), [0, 0, 1]);
  const t = camera(VIEWS.top.toward);
  assert.deepEqual(t.right.map((x) => Math.round(x) + 0), [1, 0, 0]);
  assert.deepEqual(t.up.map((x) => Math.round(x) + 0), [0, 1, 0]);
});

test('a cube from the front is a square, without the face diagonals', () => {
  const v = drawView(buildMesh(cube(10)), { view: 'front' });
  assert.ok(Math.abs(v.width - 10) < 1e-6 && Math.abs(v.height - 10) < 1e-6);
  assert.ok(Math.abs(total(v.segments) - 40) < 1, `outline length ${total(v.segments)}`);
  assert.equal(v.name, 'Front view');
});

test('hidden edges are removed: an isometric cube shows 9 of its 12 edges', () => {
  const v = drawView(buildMesh(cube(10)), { view: 'iso' });
  // Each edge of a 10 mm cube seen this way is a little shorter than 10; 9 visible edges
  // add up to well under 12 edges' worth.
  const len = total(v.segments);
  const edge = 10 * Math.sqrt(2 / 3) ; // a horizontal edge in this view
  assert.ok(len > 7 * edge && len < 10.5 * edge, `length ${len}`);
});

test('smooth curved sides draw no lines, but their outline does', () => {
  const m = buildMesh(cylinder(10, 20, 48));
  const front = drawView(m, { view: 'front' });
  // Two sides, a top and a bottom: about 20 + 20 + 20 + 20 (the rims seen edge-on).
  assert.ok(Math.abs(total(front.segments) - 80) < 4, `front ${total(front.segments)}`);
  const top = drawView(m, { view: 'top' });
  assert.ok(Math.abs(total(top.segments) - 2 * Math.PI * 10) < 2, `top ${total(top.segments)}`);
  // With a tiny crease angle every facet edge shows.
  assert.ok(total(drawView(m, { view: 'front', crease: 1 }).segments) > total(front.segments) * 2);
});

test('straight runs are joined, and pieces going back the other way are not', () => {
  assert.deepEqual(joinSegments([0, 0, 1, 0, 1, 0, 2, 0]), [0, 0, 2, 0]);
  assert.deepEqual(joinSegments([0, 0, 2, 0, 2, 0, 1, 0]), [0, 0, 2, 0, 2, 0, 1, 0]);
  assert.deepEqual(joinSegments([0, 0, 1, 0, 1, 0, 1, 1]), [0, 0, 1, 0, 1, 0, 1, 1]);
});
