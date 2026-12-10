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

  // Placeholder textarea dipersingkat sesuai permintaan Wily.
  assert.ok(html.includes('placeholder="Tambahkan emoji di sini"'), 'placeholder textarea harus "Tambahkan emoji di sini"');
  assert.ok(!html.includes('Tempel beberapa emoji'), 'placeholder lama tidak boleh lagi tampil');
  // Petunjuk cara tempel tetap ada di bawah kolom.
  assert.ok(html.includes('Bisa tempel banyak emoji sekaligus: satu per baris atau pisahkan dengan koma.'), 'teks bantuan cara tempel harus tetap ada');

  // Penghitung total emoji tepat di atas textarea (sebelum .emoji-add-row).
  assert.ok(html.includes('id="story-emoji-count"'), 'penghitung total emoji harus ada di halaman');
  assert.ok(html.indexOf('story-emoji-count') < html.indexOf('id="story-emoji-input"'), 'penghitung harus berada di atas textarea');
  assert.ok(html.includes('Total emoji:'), 'penghitung harus menampilkan label Total emoji');

  // renderEmojiPool memperbarui penghitung dari jumlah opsi emoji — satu
  // jalur ini dipakai saat halaman dimuat (applyStorySettings), saat tambah
  // (addStoryEmoji) dan saat hapus (klik .emoji-remove), jadi angkanya
  // selalu realtime.
  assert.ok(js.includes("document.querySelector('#story-emoji-count')"), 'JS harus membaca elemen penghitung');
  assert.ok(js.includes('`Total emoji: ${unique.length}`'), 'penghitung harus diisi jumlah opsi emoji');

  // Gaya penghitung: rapi, rata kanan, font pas; tetap terbaca di tema terang.
  assert.ok(css.includes('.emoji-count{margin:10px 0 0;color:#809589;font-size:11px;font-weight:700;text-align:right}'), 'penghitung harus punya gaya sendiri');
  assert.ok(css.includes('html[data-theme="light"] .emoji-count,'), 'penghitung harus tetap terbaca di tema terang');
});
