import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function read(file) {
  return fs.readFile(path.join(ROOT, file), 'utf8');
}

test('kartu detail Member di HP: baris horizontal — ikon+label kiri, nilai kanan, ikon rata tengah vertikal', async () => {
  const css = await read('public/style.css');

  // Aturan horizontal harus ada di blok media HP/touch terakhir (yang juga
  // memuat aturan detail member sebelumnya), supaya mengalahkan kartu
  // vertikal 2 kolom di HP.
  const horizontal = css.match(/@media \(max-width:560px\),\(max-width:1100px\) and \(hover:none\)\{[\s\S]*?\.member-page \.member-detail-grid\{grid-template-columns:minmax\(0,1fr\);gap:7px\}/);
  assert.ok(horizontal, 'harus ada aturan grid 1 kolom di blok media HP/touch');
  assert.ok(css.includes('.member-page .member-detail-item{display:flex;align-items:center;gap:10px;padding:10px 12px}'), 'item detail harus flex horizontal di HP');
  assert.ok(css.includes('.member-page .member-detail-grid .member-detail-item dt{flex:0 0 auto;justify-content:flex-start;text-align:left}'), 'label harus di kiri di HP');
  assert.ok(css.includes('.member-page .member-detail-grid .member-detail-item dd{margin:0;flex:1 1 auto;min-width:0;text-align:right}'), 'nilai harus rata kanan di HP');
  assert.ok(css.includes('.member-page .member-detail-grid .member-detail-item dd:has(.member-detail-note){display:grid;gap:2px;justify-items:end}'), 'catatan aktivitas harus menumpuk rata kanan');

  // Aturan pelebar 2 kartu pertama (#109) sudah tidak diperlukan lagi
  // (grid 1 kolom membuat semua baris selebar grid) dan harus sudah dicabut.
  assert.ok(!css.includes('.member-page .member-detail-grid .member-detail-item:first-child,'), 'aturan pelebar #109 harus sudah dicabut');
  assert.ok(!css.includes('.member-page .member-detail-grid .member-detail-item:nth-child(2){grid-column:1/-1}'), 'aturan kartu kedua selebar grid #109 harus sudah dicabut');
});

test('tombol kembali ke atas di HP: lebih kecil dan hilang sendiri saat berhenti scroll', async () => {
  const css = await read('public/style.css');
  const js = await read('public/app.js');

  // Tombol 40px di HP/touch, bukan 46px, supaya tidak menutupi kartu fitur.
  assert.ok(css.includes('.back-to-top{width:40px;height:40px;right:12px;'), 'di HP tombol harus 40px');
  // Aturan dasar desktop tetap 46px.
  assert.ok(css.includes('.back-to-top{position:fixed;right:18px;'), 'di desktop tombol tetap 46px di pojok kanan bawah');

  // Timer sembunyi otomatis: setelah 2500 ms tanpa scroll, kelas is-visible dicopot.
  assert.ok(js.includes('backToTopHideTimer'), 'harus ada timer sembunyi tombol kembali ke atas');
  assert.ok(js.includes("window.setTimeout(() => {\n      backToTopButton?.classList.remove('is-visible');\n    }, 2500);"), 'tombol harus hilang setelah 2500 ms tanpa scroll');
  assert.ok(js.includes("backToTopButton?.classList.toggle('is-visible', shouldShow);"), 'tombol tetap muncul saat halaman di-scroll ke bawah');
});
