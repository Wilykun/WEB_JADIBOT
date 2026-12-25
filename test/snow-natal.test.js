// Animasi salju Natal: canvas ringan, default nyala, saklar pojok dekat
// nama akun, pengaturan tersimpan per akun di server.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('public/index.html');
const js = read('public/app.js');
const css = read('public/style.css');
const server = read('server/index.js');

test('saklar salju ada di pojok header dekat nama akun, ikon SVG, default nyala', () => {
  const toggleIndex = html.indexOf('id="snow-toggle"');
  const chipIndex = html.indexOf('class="user-chip"');
  assert.ok(toggleIndex > -1 && chipIndex > toggleIndex, 'saklar salju harus tepat sebelum chip nama akun');
  const toggle = html.slice(toggleIndex, html.indexOf('</button>', toggleIndex));
  assert.ok(toggle.includes('<svg'), 'ikon saklar harus SVG kepingan salju');
  assert.ok(toggle.includes('aria-pressed="true"'), 'keadaan awal saklar harus nyala');
  assert.ok(toggle.includes('Salju Natal'), 'label saklar harus akurat Salju Natal');
  assert.ok(css.includes('.snow-toggle.is-on'), 'keadaan nyala harus terlihat jelas');
  assert.ok(css.includes('html[data-theme="light"] .snow-toggle'), 'saklar harus rapi di tema terang');
});

test('canvas salju ringan: pointer-events none, keping terbatas, jeda tab tersembunyi', () => {
  assert.ok(css.includes('.snow-canvas{display:block;position:fixed;inset:0'), 'canvas harus menutupi layar');
  assert.ok(/\.snow-canvas\{[^}]*pointer-events:none/.test(css), 'canvas tidak boleh mengganggu klik/scroll');
  assert.ok(js.includes('requestAnimationFrame(drawSnowFrame)'), 'animasi harus memakai requestAnimationFrame');
  assert.ok(js.includes('Math.min(72'), 'jumlah keping harus dibatasi maksimal 72');
  assert.ok(js.includes("document.addEventListener('visibilitychange'"), 'animasi harus jeda saat tab tersembunyi');
  assert.ok(js.includes('prefers-reduced-motion: reduce'), 'harus menghormati prefers-reduced-motion');
  assert.ok(js.includes('const dpr = 1;'), 'DPR harus 1 supaya ringan');
  assert.ok(js.includes('makeSnowSprite'), 'sprite keping digambar sekali lalu dipakai ulang');
});

test('pengaturan salju tersimpan per akun di server, default nyala', () => {
  assert.ok(server.includes('snowEnabled: user.snowEnabled !== false'), 'akun belum mengatur harus default nyala');
  assert.ok(server.includes("typeof body.snowEnabled !== 'boolean'"), 'server hanya menerima boolean');
  assert.ok(server.includes('record.snowEnabled = body.snowEnabled'), 'saklar harus tersimpan di record akun sendiri');
  assert.ok(js.includes("body: JSON.stringify({ snowEnabled: next })"), 'klien harus menyimpan saklar ke server');
  assert.ok(js.includes('applySnowSetting(user.snowEnabled !== false)'), 'login harus menerapkan pengaturan akun itu');
  assert.ok(js.includes('stopSnow();\n  activeWorkspacePage = null;'), 'halaman Masuk tanpa salju');
});
