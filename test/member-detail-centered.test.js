import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function read(file) {
  return fs.readFile(path.join(ROOT, file), 'utf8');
}

test('kartu detail Member di HP: grid 2 kolom berdampingan — ikon+label di atas, nilai di bawah, semua rata tengah', async () => {
  const css = await read('public/style.css');

  // Aturan grid 2 kolom harus ada di blok media HP/touch terakhir (yang juga
  // memuat aturan detail member sebelumnya), supaya mengalahkan kartu
  // vertikal 2 kolom lama dan strip horizontal #110 yang menumpuk ke bawah.
  const grid2 = css.match(/@media \(max-width:560px\),\(max-width:1100px\) and \(hover:none\)\{[\s\S]*?\.member-page \.member-detail-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\);gap:8px\}/);
  assert.ok(grid2, 'harus ada aturan grid 2 kolom di blok media HP/touch');
  assert.ok(css.includes('.member-page .member-detail-grid .member-detail-item{display:grid;grid-template-columns:minmax(0,1fr);align-content:center;justify-items:center;gap:0;padding:10px 8px;text-align:center}'), 'item detail harus kartu kompak grid 2 kolom di HP');
  assert.ok(css.includes('.member-page .member-detail-grid .member-detail-item dt{display:grid;justify-items:center;gap:4px;text-align:center}'), 'ikon+label harus di atas dan rata tengah di HP');
  assert.ok(css.includes('.member-page .member-detail-grid .member-detail-item dd{margin:5px 0 0;text-align:center}'), 'nilai harus di bawah label dan rata tengah di HP');
  assert.ok(css.includes('.member-page .member-detail-grid .member-detail-item dd:has(.member-detail-note){justify-items:center}'), 'catatan aktivitas harus rata tengah');
  assert.ok(css.includes('.member-page .member-detail-grid .member-detail-item:has(.member-detail-note){grid-column:auto}'), 'item berketerangan tidak boleh membentang 2 kolom (itu yang membuat Status Akun yatim)');
  assert.ok(css.includes('.member-page .member-detail-grid .member-detail-item:last-child:nth-child(odd){grid-column:1/-1}'), 'item terakhir yang ganjil harus membentang penuh supaya tidak yatim');

  // Strip horizontal #110 sudah tidak berlaku lagi (menumpuk ke bawah).
  // (String grid 1 kolom gap:7px masih ada di blok media lama baris 1682,
  // jadi yang dicek adalah hilangnya blok #110 itu sendiri.)
  assert.ok(!css.includes('Detail akun List Pengguna jadi baris horizontal di HP (touch)'), 'blok strip #110 harus sudah dicabut');
  assert.ok(!css.includes('.member-page .member-detail-item{display:flex;align-items:center;gap:10px;padding:10px 12px}'), 'aturan strip flex #110 harus sudah dicabut');

  // Aturan pelebar 2 kartu pertama (#109) sudah tidak diperlukan lagi
  // (grid 2 kolom + item terakhir ganjil membentang penuh) dan harus sudah dicabut.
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
