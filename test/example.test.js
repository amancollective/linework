import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseStl } from '../app/lib/stl.js';
import { buildMesh, drawView } from '../app/lib/views.js';

test('the example mug opens and draws from every side', () => {
  const m = buildMesh(parseStl(fs.readFileSync(new URL('../app/examples/mug.stl', import.meta.url))).positions);
  for (const view of ['iso', 'front', 'top', 'right']) {
    const v = drawView(m, { view });
    assert.ok(v.segments.length > 100, view);
  }
});

test('the app has no scripts, fonts or styles from other sites', () => {
  const html = fs.readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
  assert.match(html, /Content-Security-Policy" content="default-src 'self'; script-src 'self'/);
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (/^https:/.test(m[1])) assert.ok(/^https:\/\/(github\.com\/amancollective|amandudeja\.com)/.test(m[1]), m[1]);
  }
});
