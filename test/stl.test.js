import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStl, writeStl, bounds, StlError } from '../app/lib/stl.js';
import { cube } from './helpers.js';

test('binary STL files read back exactly', () => {
  const tris = cube(10);
  const m = parseStl(writeStl(tris).buffer);
  assert.equal(m.count, 12);
  assert.deepEqual(Array.from(m.positions), Array.from(tris));
});

test('a binary file whose header starts with "solid" is still read as binary', () => {
  const bytes = writeStl(cube(2), 'solid but binary');
  assert.equal(parseStl(bytes).count, 12);
});

test('text STL files read too', () => {
  const text = `solid demo
  facet normal 0 0 1
    outer loop
      vertex 0 0 0
      vertex 1 0 0
      vertex 0 1.5e0 -2
    endloop
  endfacet
endsolid demo`;
  const m = parseStl(new TextEncoder().encode(text));
  assert.equal(m.count, 1);
  assert.deepEqual(Array.from(m.positions), [0, 0, 0, 1, 0, 0, 0, 1.5, -2]);
});

test('broken files get a plain answer', () => {
  assert.throws(() => parseStl(new Uint8Array(4)), StlError);
  assert.throws(() => parseStl(new TextEncoder().encode('hello, this is not a model at all, sorry')), /doesn't look like an STL/);
  assert.throws(() => parseStl(new TextEncoder().encode('solid x\nendsolid x')), /no triangles/);
  assert.throws(() => parseStl(new TextEncoder().encode('solid x\nvertex 0 0 0\nvertex 1 1 1\nendsolid')), /cut short/);
  const bad = writeStl(Float32Array.from([0, 0, 0, 1, 0, 0, NaN, 1, 0]));
  assert.throws(() => parseStl(bad), /broken numbers/);
});

test('bounds', () => {
  const b = bounds(cube(4));
  assert.deepEqual(b.min, [0, 0, 0]);
  assert.deepEqual(b.max, [4, 4, 4]);
  assert.ok(Math.abs(b.size - Math.sqrt(48)) < 1e-9);
});
