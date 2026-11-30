import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function read(file) {
  return fs.readFile(path.join(ROOT, file), 'utf8');
}

test('mode cards stack downward on mobile and on/off controls are iOS-style toggle switches', async () => {
  const html = await read('public/index.html');
  const js = await read('public/app.js');
  const css = await read('public/style.css');

  // Carousel HP sudah dihapus: tidak ada lagi titik indikator di HTML.
  assert.ok(!html.includes('plan-carousel-dots'), 'the carousel dot container must be gone from the page');
  assert.ok(!html.includes('plan-carousel-dot'), 'no carousel dot button may remain in the page');
  assert.ok(!css.includes('scroll-snap-type: x mandatory;'), 'no horizontal snap scrolling may remain');
  assert.ok(!css.includes('flex: 0 0 85%;'), 'no 85%-wide swipe card may remain');
  assert.ok(!css.includes('.plan-grid[data-page-view="mode"]::-webkit-scrollbar'), 'no carousel scrollbar rule may remain');
  assert.ok(!css.includes('plan-carousel-dot'), 'no carousel dot styling may remain');

  // Di HP (<=560px) kartu mode tersusun ke bawah: grid satu kolom, tanpa overflow-x.
  assert.ok(css.includes('@media (max-width: 560px) {\n  .plan-grid[data-page-view="mode"] {\n    display: grid;'), 'the mobile grid must be a grid, not a flex row');
  assert.ok(css.includes('grid-template-columns: minmax(0, 1fr);'), 'the mobile grid must be a single column');
  assert.ok(css.includes('overflow-x: visible;'), 'the mobile grid must not scroll sideways');

  // Mod menu: satu kolom di semua ukuran, terpusat maks 720px, nama fitur lebih kecil.
  assert.ok(css.includes('.plan-grid[data-page-view="mode"]{grid-template-columns:minmax(0,1fr);max-width:720px;margin-left:auto;margin-right:auto}'), 'the mode grid must be a single centered column at every width');
  assert.ok(css.includes('.plan-grid[data-page-view="mode"] .plan-card .plan-card-title{font-size:13px}'), 'the feature names must be smaller');
  assert.ok(css.includes('.plan-grid[data-page-view="mode"] .plan-card{min-height:unset;padding:14px 15px}'), 'the mode cards must be compact rows');
  assert.ok(css.includes('.plan-grid[data-page-view="mode"] .plan-icon{width:28px;height:28px;font-size:14px}'), 'the mode icons must be smaller');
  assert.ok(css.includes('.plan-grid[data-page-view="mode"] .plan-card ul{grid-template-columns:1fr 1fr;gap:6px 12px;margin-bottom:12px}'), 'the feature list must be two columns to stay compact');

  // Logika carousel sudah dihapus dari JS; helper kartu dipakai filter.
  assert.ok(!js.includes('planCarousel'), 'no planCarousel identifier may remain in JS');
  assert.ok(!js.includes('scrollToPlanCard'), 'no scrollToPlanCard helper may remain in JS');
  assert.ok(!js.includes('syncPlanCarousel'), 'no carousel sync helper may remain in JS');
  assert.ok(js.includes('function planModeCards()'), 'the card helper must exist for the filter');
  assert.ok(js.includes('function planModeVisibleCards()'), 'the visible-card helper must exist for the filter');
  assert.ok(js.includes("document.querySelector('.plan-grid[data-page-view=\"mode\"]')?.classList.toggle('is-filtered-out'"), 'the filter must toggle the grid without a dead carousel variable');

  // Saklar reaksi emoji: checkbox tersembunyi + track + kenop (pola toggle switch iOS).
  assert.ok(html.includes('<span class="fitur-toggle"><input id="story-reaction-enabled" type="checkbox"><span class="fitur-toggle-track"'), 'the emoji reaction control must be a toggle switch');
  assert.ok(html.includes('<span class="story-reaction-copy">'), 'the switch label text must keep its own wrapper');
  assert.ok(css.includes('.fitur-toggle{position:relative;flex:none;display:inline-block;width:52px;height:30px}'), 'the switch must be 52x30 like the iOS pattern');
  assert.ok(css.includes('.fitur-toggle input{position:absolute;opacity:0;width:0;height:0;margin:0}'), 'the checkbox must be visually hidden but still focusable');
  assert.ok(css.includes('.fitur-toggle input:checked + .fitur-toggle-track{background:linear-gradient(135deg,#3ee69a,#22bd78);'), 'the switch track must turn panel green when on');
  assert.ok(css.includes('.fitur-toggle input:checked + .fitur-toggle-track .fitur-toggle-knob{transform:translateX(22px)}'), 'the knob must slide right when on');
  assert.ok(css.includes('.fitur-toggle input:focus-visible + .fitur-toggle-track{outline:2px solid rgba(62,230,154,.65);outline-offset:2px}'), 'the switch must show a focus ring for keyboard users');
  assert.ok(css.includes('.fitur-toggle input:disabled + .fitur-toggle-track{opacity:.45;cursor:not-allowed}'), 'the switch must look disabled when locked');

  // Saklar Online 24 Jam: tombol penuh berisi label + track, state dari class .is-on.
  assert.ok(html.includes('<button class="fitur-toggle-btn online24-toggle" type="button" data-online24-toggle="" aria-pressed="false"><span class="fitur-toggle-label">Aktifkan</span><span class="fitur-toggle-track"'), 'Online 24 Jam must be a switch button, not a plain Aktifkan button');
  assert.ok(css.includes('.fitur-toggle-btn.is-on .fitur-toggle-track{background:linear-gradient(135deg,#3ee69a,#22bd78);'), 'the Online 24 Jam track must turn green when on');
  assert.ok(css.includes('.fitur-toggle-btn.is-on .fitur-toggle-knob{transform:translateX(22px)}'), 'the Online 24 Jam knob must slide right when on');
  assert.ok(css.includes('.fitur-toggle-btn.is-locked{opacity:.55;cursor:not-allowed}'), 'the locked member state must still dim the switch');
  assert.ok(js.includes("onlineButton.classList.toggle('is-on', online24);"), 'the render must drive the switch with the is-on class');
  assert.ok(js.includes("const onlineLabel = onlineButton.querySelector('.fitur-toggle-label');"), 'the render must update the switch label from state');
  assert.ok(js.includes("if (onlineLabel) onlineLabel.textContent = online24 ? 'Aktif' : 'Aktifkan';"), 'the switch label must read Aktif when on and Aktifkan when off');
  assert.ok(!js.includes("onlineButton.innerHTML = online24 ? 'Aktif <span>✓</span>'"), 'the old text-swap render must be gone');

  // Tombol pilih mode kini saklar yang sama seperti Online 24 Jam.
  assert.ok(html.includes('<button class="fitur-toggle-btn select-plan" type="button" data-plan="readonly" aria-pressed="false"><span class="fitur-toggle-label">Aktifkan</span><span class="fitur-toggle-track"'), 'the Read Only button must be a switch, not a plain Aktifkan button');
  assert.ok(html.includes('<button class="fitur-toggle-btn select-plan" type="button" data-plan="readonly_readsw" aria-pressed="false"><span class="fitur-toggle-label">Aktifkan</span><span class="fitur-toggle-track"'), 'the Read Only + ReadSW button must be a switch, not a plain Aktifkan button');
  assert.ok(js.includes("button.classList.toggle('is-on', active);"), 'the mode render must drive the switch with the is-on class');
  assert.ok(js.includes("const modeLabel = button.querySelector('.fitur-toggle-label');"), 'the mode render must update the switch label from state');
  assert.ok(js.includes("if (modeLabel) modeLabel.textContent = active ? 'Aktif' : 'Aktifkan';"), 'the mode switch label must read Aktif when on and Aktifkan when off');
  assert.ok(!js.includes("button.innerHTML = active ? 'Aktif <span>✓</span>'"), 'the old mode text-swap render must be gone');
  assert.ok(!html.includes('button-primary select-plan'), 'no mode button may keep the old green-button classes');
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce){.fitur-toggle-track,.fitur-toggle-knob,.fitur-toggle-btn{transition:none}}'), 'reduced motion must disable the switch animation');
});
