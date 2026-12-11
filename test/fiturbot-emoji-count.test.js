import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function read(file) {
  return fs.readFile(path.join(ROOT, file), 'utf8');
}

test('kolom emoji Fitur Bot: placeholder singkat + penghitung total emoji realtime', async () => {
  const html = await read('public/index.html');
  const js = await read('public/app.js');
  const css = await read('public/style.css');

  // Placeholder kolom tambah Single: emoji saja, boleh banyak sekaligus
  // (aturan tepat 1 emoji hanya untuk edit entri Single).
  assert.ok(html.includes('placeholder="Tambahkan emoji di sini, boleh banyak sekaligus"'), 'placeholder single harus jelas boleh banyak emoji');
  assert.ok(!html.includes('Tambahkan 1 emoji di sini'), 'placeholder lama 1 emoji tidak boleh lagi tampil di kolom tambah');
  // Petunjuk cara tempel tetap ada di bawah kolom.
  assert.ok(html.includes('Emoji saja, boleh banyak sekaligus'), 'teks bantuan single harus jelas emoji saja boleh banyak');
  assert.ok(html.includes('☀️⭐⚡'), 'teks bantuan single harus mencontohkan tempel banyak emoji tanpa pemisah');
  assert.ok(js.includes('function parseSingleEmojiInput('), 'parser kolom tambah Single harus ada');

  // Penghitung total emoji tepat di atas textarea (sebelum .emoji-add-row).
  assert.ok(html.includes('id="story-emoji-count"'), 'penghitung total emoji harus ada di halaman');
  assert.ok(html.indexOf('story-emoji-count') < html.indexOf('id="story-emoji-input"'), 'penghitung harus berada di atas textarea');
  assert.ok(html.includes('Total emoji:'), 'penghitung harus menampilkan label Total emoji');

  // renderEmojiPool memperbarui penghitung dari jumlah opsi emoji — satu
  // jalur ini dipakai saat halaman dimuat (applyStorySettings), saat tambah
  // (addStoryEmoji/addStoryGabungEmoji) dan saat hapus (klik .emoji-remove),
  // jadi angkanya selalu realtime. Formatnya kini Single · Gabung · Total
  // sejak ada kategori Emoji Gabung.
  assert.ok(js.includes("document.querySelector('#story-emoji-count')"), 'JS harus membaca elemen penghitung');
  assert.ok(js.includes('Single: ${singles.length} · Gabung: ${gabung.length} · Total emoji: ${unique.length}'), 'penghitung harus diisi jumlah single, gabung, dan total opsi emoji');

  // Penghitung 3 kartu statistik berikon SVG (Single · Gabung · Total
  // emoji): angka per kartu diisi realtime, aria-label bacaan lengkap.
  assert.ok(html.includes('id="story-emoji-count-single"'), 'angka Single di kartu penghitung harus ada');
  assert.ok(html.includes('id="story-emoji-count-gabung"'), 'angka Gabung di kartu penghitung harus ada');
  assert.ok(html.includes('id="story-emoji-count-total"'), 'angka Total di kartu penghitung harus ada');
  assert.equal((html.match(/class="emoji-count-item/g) || []).length, 3, 'penghitung harus 3 kartu');
  assert.ok(html.includes('emoji-count-total'), 'kartu Total harus ditonjolkan');
  assert.ok(js.includes("document.querySelector('#story-emoji-count-single')"), 'JS harus mengisi angka Single penghitung');
  assert.ok(js.includes("document.querySelector('#story-emoji-count-gabung')"), 'JS harus mengisi angka Gabung penghitung');
  assert.ok(js.includes("document.querySelector('#story-emoji-count-total')"), 'JS harus mengisi angka Total penghitung');
  assert.ok(css.includes('.emoji-count{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))'), 'penghitung harus grid 3 kartu rapi');
  assert.ok(css.includes('.emoji-count-item svg{'), 'ikon SVG penghitung harus punya gaya');
  assert.ok(css.includes('html[data-theme="light"] .emoji-count-item{'), 'penghitung harus tetap terbaca di tema terang');

  // Tab kategori mengikuti mode aktif realtime: mode Single saja
  // menyembunyikan tab Gabung, mode Gabung saja menyembunyikan tab
  // Single, Keduanya menampilkan dua-duanya; tab yang sedang terbuka
  // ikut hilang -> otomatis pindah ke tab yang tampil.
  assert.ok(js.includes('function syncEmojiTabsVisibility('), 'sinkronisasi visibilitas tab per mode harus ada');
  assert.ok(js.includes('function activateEmojiTab('), 'helper aktivasi tab harus ada');
  assert.ok(js.includes("const showSingle = selectedEmojiMode !== 'gabung'"), 'mode Gabung saja harus menyembunyikan tab Single');
  assert.ok(js.includes("const showGabung = selectedEmojiMode !== 'single'"), 'mode Single saja harus menyembunyikan tab Gabung');
  assert.ok(js.includes("activateEmojiTab(showSingle ? 'single' : 'gabung')"), 'tab terbuka yang hilang harus pindah otomatis');
  assert.ok(js.includes('syncEmojiTabsVisibility();'), 'ganti mode/render harus menyinkronkan tab realtime');
  assert.ok(js.includes('function gabungTabHintSuffix('), 'petunjuk tab Gabung harus akurat saat tabnya hilang');
});
