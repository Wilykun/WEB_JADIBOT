// Halaman Download Versi APK: versi terbaru realtime, unduhan lewat panel sendiri.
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

test('menu Download Versi APK ada di grup Info sesudah Pembaruan, terbuka semua akun login', () => {
  const infoIndex = html.indexOf('href="#infoupdate"');
  const navIndex = html.indexOf('id="download-apk-nav"');
  const serverIndex = html.indexOf('href="#server"');
  assert.ok(navIndex > infoIndex && navIndex < serverIndex, 'menu harus sesudah Pembaruan dan sebelum Server');
  const nav = html.slice(navIndex, html.indexOf('</a>', navIndex));
  assert.ok(nav.includes('href="#download-apk"'), 'menu harus membuka halaman Download Versi APK');
  assert.ok(nav.endsWith('Download Versi APK'), 'nama menu harus persis Download Versi APK');
  assert.ok(nav.includes('<svg'), 'menu harus berikon SVG');
  assert.ok(!(nav.match(/class="([^"]*)"/)?.[1] || '').split(/\s+/).includes('hidden'), 'menu tidak boleh tersembunyi');
  assert.ok(!nav.includes('data-linked-only'), 'menu tidak boleh dikunci linked-only');
  assert.ok(js.includes("'download-apk': 'Download Versi APK'"), 'judul breadcrumb harus terdaftar');
});

test('halaman berisi kartu versi, tombol unduh, cara install, dan catatan Play Protect', () => {
  const start = html.indexOf('<section id="download-apk"');
  const end = html.indexOf('<section id="developer"', start);
  assert.ok(start > -1 && end > start, 'section Download Versi APK harus ada');
  const page = html.slice(start, end);
  assert.ok(page.includes('data-page-view="download-apk"'), 'halaman harus ikut router workspace');
  assert.ok(!page.includes('data-linked-only'), 'halaman tidak boleh linked-only');
  assert.ok(page.includes('id="apk-version-name"') && page.includes('ReactionSw v1.1'), 'fallback versi terakhir diketahui harus tampil');
  assert.ok(page.includes('id="apk-download-button"'), 'tombol unduh harus ada');
  assert.ok(page.includes('href="/api/apk/download"'), 'tombol harus mengunduh lewat panel sendiri');
  assert.ok(!/github/i.test(page), 'halaman tidak boleh menyebut/menaut GitHub');
  assert.ok(page.includes('Cara install') && page.includes('install menimpa'), 'cara install + menimpa harus dijelaskan');
  assert.ok(page.includes('Play Protect') && page.includes('install tetap'), 'catatan Play Protect harus ada');
  assert.ok(page.includes('realtime'), 'penjelasan realtime mengikuti panel harus ada');
  assert.ok((page.match(/<svg/g) || []).length >= 4, 'simbol harus SVG konteks');
});

test('versi terbaru realtime lewat server, unduhan di-stream panel, URL asal tidak terekspos', () => {
  const server = read('server/index.js');
  assert.ok(js.includes("page === 'download-apk'"), 'halaman harus memuat versi saat dibuka');
  assert.ok(js.includes("'/api/apk/latest'"), 'browser mengambil versi dari endpoint panel sendiri (CSP ketat)');
  assert.ok(server.includes("route === 'GET /api/apk/latest'"), 'endpoint versi APK harus ada');
  assert.ok(server.includes('api.github.com/repos/Wilykun/WEB_JADIBOT/releases'), 'sumber versi harus API rilis repo panel (server saja)');
  assert.ok(server.includes('/^apk-v/'), 'hanya rilis bertag apk-v* yang dipakai');
  assert.ok(server.includes("route === 'GET /api/apk/download'"), 'endpoint unduhan panel harus ada');
  assert.ok(server.includes("downloadUrl: '/api/apk/download'"), 'respons klien hanya memuat URL unduhan panel');
  assert.ok(server.includes('application/vnd.android.package-archive'), 'unduhan harus bertipe APK');
  assert.ok(!js.includes('github.com'), 'app.js tidak boleh memuat URL GitHub');
  assert.ok(server.includes("source: 'fallback'"), 'kegagalan API harus fallback jujur di server');
  assert.ok(js.includes('AbortController'), 'pemeriksaan versi harus berbatas waktu');
  assert.ok(js.includes('Versi terakhir diketahui'), 'kegagalan API harus fallback jujur');
});

test('gaya kartu APK rapi mobile dan terbaca tema terang', () => {
  assert.ok(css.includes('.apk-latest-card{'), 'kartu versi harus bergaya');
  assert.ok(css.includes('.apk-download-button{'), 'tombol unduh harus bergaya');
  assert.ok(css.includes('html[data-theme="light"] .apk-latest-card'), 'tema terang harus terbaca');
  assert.ok(css.includes('@media (max-width:640px)'), 'aturan mobile harus ada');
});
