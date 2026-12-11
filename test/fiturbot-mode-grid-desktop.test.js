import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function read(file) {
  return fs.readFile(path.join(ROOT, file), 'utf8');
}

test('mode cards sit side by side in 3 columns on desktop, single column below it', async () => {
  const css = await read('public/style.css');

  // Aturan dasar tetap satu kolom terpusat (dipakai HP + tablet): jangan hilang.
  assert.ok(css.includes('.plan-grid[data-page-view="mode"]{grid-template-columns:minmax(0,1fr);max-width:720px;margin-left:auto;margin-right:auto}'), 'the mode grid base must stay a single centered column');
  // Blok HP tetap satu kolom tanpa scroll horizontal.
  assert.ok(css.includes('@media (max-width: 560px) {\n  .plan-grid[data-page-view="mode"] {\n    display: grid;'), 'the mobile grid must stay a grid, not a flex row');
  assert.ok(css.includes('overflow-x: visible;'), 'the mobile grid must not scroll sideways');

  // Desktop (di atas breakpoint 1120px panel): 3 kolom berdampingan, lebar penuh.
  const desktop = css.indexOf('@media (min-width: 1121px) {');
  assert.ok(desktop >= 0, 'a desktop breakpoint rule must exist for the mode grid');
  const block = css.slice(desktop, css.indexOf('/* Kartu mode Fitur Bot di HP', desktop));
  assert.ok(block.includes('.plan-grid[data-page-view="mode"] {'), 'the desktop block must target the mode grid');
  assert.ok(block.includes('grid-template-columns: repeat(3, minmax(0, 1fr));'), 'the desktop mode grid must be 3 columns');
  assert.ok(block.includes('max-width: none;'), 'the desktop mode grid must not keep the 720px cap');
  assert.ok(block.includes('align-items: stretch;'), 'the desktop cards must stretch to equal height');
  assert.ok(block.includes('flex-wrap: wrap;'), 'the card footer must wrap so the switch never overflows a narrow column');
  assert.ok(block.includes('margin-top: auto;'), 'the card footer must sit at the bottom of equal-height cards');

  // Blok desktop harus muncul SETELAH aturan dasar (spesifisitas sama, yang
  // belakangan menang) dan SEBELUM blok HP supaya tidak tertimpa aturan HP.
  const base = css.indexOf('.plan-grid[data-page-view="mode"]{grid-template-columns:minmax(0,1fr);max-width:720px');
  assert.ok(base >= 0 && desktop > base, 'the desktop rule must come after the base rule');
});
