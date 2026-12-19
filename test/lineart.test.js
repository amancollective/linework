import test from 'node:test';
import assert from 'node:assert/strict';
import { toLineArt, toGray, boxBlur, dropSmall, thicken, cropBox, crop, packBits } from '../app/lib/lineart.js';
import { picture } from './helpers.js';

const count = (bits) => bits.reduce((a, b) => a + b, 0);

/** A pencil square on paper that gets darker toward one corner, with a few specks. */
function sketch() {
  const p = picture(200, 160);
  for (let y = 0; y < 160; y++) for (let x = 0; x < 200; x++) {
    const shade = 235 - 70 * (x / 200) * (y / 160);
    p.data.set([shade, shade, shade * 0.92, 255], (y * 200 + x) * 4);
  }
  for (let i = 40; i <= 160; i++) for (let t = 0; t < 2; t++) { p.set(i, 40 + t, 80); p.set(i, 120 + t, 80); }
  for (let j = 40; j <= 120; j++) for (let t = 0; t < 2; t++) { p.set(40 + t, j, 80); p.set(160 + t, j, 80); }
  p.set(15, 15, 120); p.set(185, 150, 120); p.set(100, 80, 120);
  return p;
}

test('sketches keep the strokes and lose the paper, shading and specks', () => {
  const bm = toLineArt(sketch(), { mode: 'sketch' });
  const at = (x, y) => bm.bits[y * bm.width + x];
  assert.equal(at(100, 40), 1, 'top stroke');
  assert.equal(at(160, 80), 1, 'right stroke');
  assert.equal(at(190, 150), 0, 'shaded corner is paper');
  assert.equal(at(15, 15), 0, 'speck dropped');
  assert.equal(at(100, 80), 0, 'speck in the middle dropped');
  const n = count(bm.bits);
  assert.ok(n > 700 && n < 1100, `black pixels ${n}`);
});

test('photos become outlines', () => {
  const p = picture(160, 160, [200, 200, 200]);
  for (let y = 50; y < 110; y++) for (let x = 50; x < 110; x++) p.set(x, y, 60);
  const bm = toLineArt(p, { mode: 'photo', weight: 0 });
  const at = (x, y) => bm.bits[y * bm.width + x];
  assert.equal(at(80, 80), 0, 'the middle of a solid shape stays white');
  assert.ok(at(49, 80) || at(50, 80) || at(51, 80), 'its left edge is a line');
  assert.ok(at(80, 49) || at(80, 50) || at(80, 51), 'its top edge is a line');
  assert.equal(at(10, 10), 0);
});

test('more detail keeps more lines, and weight thickens them', () => {
  const few = count(toLineArt(sketch(), { mode: 'sketch', detail: 0 }).bits);
  const many = count(toLineArt(sketch(), { mode: 'sketch', detail: 1 }).bits);
  assert.ok(many >= few);
  const thick = count(toLineArt(sketch(), { mode: 'sketch', weight: 2 }).bits);
  assert.ok(thick > count(toLineArt(sketch(), { mode: 'sketch' }).bits) * 2);
});

test('see-through pixels count as white paper', () => {
  const g = toGray({ width: 1, height: 1, data: new Uint8ClampedArray([0, 0, 0, 0]) });
  assert.equal(g[0], 255);
});

test('helpers: blur, specks, thicken, crop and pack', () => {
  const b = boxBlur(Float32Array.from([0, 0, 9, 0, 0]), 5, 1, 1);
  assert.deepEqual(Array.from(b), [0, 3, 3, 3, 0]);
  const bits = Uint8Array.from([1, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0]);
  assert.deepEqual(Array.from(dropSmall(bits, 4, 3, 2)), [0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0]);
  assert.equal(count(thicken(Uint8Array.from([0, 0, 0, 0, 1, 0, 0, 0, 0]), 3, 3)), 5);
  const bm = { width: 10, height: 10, bits: new Uint8Array(100) };
  bm.bits[3 * 10 + 4] = 1;
  bm.bits[6 * 10 + 7] = 1;
  const box = cropBox(bm, 1);
  assert.deepEqual(box, { x: 3, y: 2, w: 6, h: 6 });
  const c = crop(bm, box);
  assert.equal(c.bits[1 * 6 + 1], 1);
  assert.equal(cropBox({ width: 2, height: 2, bits: new Uint8Array(4) }), null);
  assert.deepEqual(Array.from(packBits({ width: 10, height: 1, bits: Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 1, 1, 0]) })), [0b10000001, 0b10000000]);
});

test('an empty picture is refused', () => {
  assert.throws(() => toLineArt({ width: 0, height: 0, data: new Uint8ClampedArray(0) }), /empty/);
});
