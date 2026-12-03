import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function read(file) {
  return fs.readFile(path.join(ROOT, file), 'utf8');
}

test('kartu detail Member di HP: dua kartu pertama selebar grid supaya Status akun di tengah', async () => {
  const css = await read('public/style.css');

  // Aturan pelebar harus ada di blok media HP/touch terakhir (yang juga memuat
  // aturan rata tengah), supaya mengalahkan grid 2 kolom di HP.
  const wide = css.match(/@media \(max-width:560px\),\(max-width:1100px\) and \(hover:none\)\{[\s\S]*?\.member-page \.member-detail-grid \.member-detail-item:first-child,\s*\.member-page \.member-detail-grid \.member-detail-item:nth-child\(2\)\{grid-column:1\/-1\}/);
  assert.ok(wide, 'harus ada aturan pelebar 2 kartu pertama di blok media HP/touch');
  assert.ok(css.includes('.member-page .member-detail-grid .member-detail-item:first-child,'), 'aturan harus menarget kartu pertama');
  assert.ok(css.includes('.member-page .member-detail-grid .member-detail-item:nth-child(2){grid-column:1/-1}'), 'kartu kedua harus ikut selebar grid');

  // Aturan rata tengah yang sudah ada tidak boleh hilang.
  assert.ok(css.includes('.member-page .member-detail-grid .member-detail-item dt{justify-content:center}'), 'label kartu detail harus tetap rata tengah di HP');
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
