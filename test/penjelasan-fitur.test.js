// Halaman Penjelasan Fitur: panduan spoiler mode story + emoji Single/Gabung.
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

test('menu Penjelasan Fitur ada di grup Bot dan terbuka untuk semua akun login', () => {
  const modeIndex = html.indexOf('href="#mode"');
  const navIndex = html.indexOf('id="penjelasan-fitur-nav"');
  const pairingIndex = html.indexOf('id="pairing-nav"');
  assert.ok(navIndex > modeIndex && navIndex < pairingIndex, 'menu harus sesudah Fitur Bot dan sebelum Pairing');
  const nav = html.slice(navIndex, html.indexOf('</a>', navIndex));
  assert.ok(nav.includes('href="#penjelasan-fitur"'), 'menu harus membuka halaman Penjelasan Fitur');
  assert.ok(nav.endsWith('Penjelasan Fitur'), 'nama menu harus Penjelasan Fitur');
  assert.ok(nav.includes('<svg'), 'menu harus berikon SVG');
  assert.ok(!(nav.match(/class="([^"]*)"/)?.[1] || '').split(/\s+/).includes('hidden'), 'menu tidak boleh tersembunyi');
  assert.ok(!nav.includes('data-linked-only'), 'menu tidak boleh dikunci linked-only');
  assert.ok(js.includes("'penjelasan-fitur': 'Penjelasan Fitur'"), 'judul breadcrumb harus terdaftar');
});

test('halaman berisi spoiler Read Only, ReadSW, Online, Single, Gabung, dan mode aktif', () => {
  const start = html.indexOf('<section id="penjelasan-fitur"');
  const end = html.indexOf('<section class="connection-callout', start);
  assert.ok(start > -1 && end > start, 'section Penjelasan Fitur harus ada');
  const page = html.slice(start, end);
  assert.ok(page.includes('data-page-view="penjelasan-fitur"'), 'halaman harus ikut router workspace');
  assert.ok(!page.includes('data-linked-only'), 'halaman informasi tidak boleh linked-only');
  for (const title of ['Read Only', 'ReadSW + ReactionSW', 'Online 24 Jam', 'Emoji Single', 'Emoji Gabung', 'Mode emoji aktif']) {
    assert.ok(page.includes(`<strong>${title}</strong>`), `spoiler ${title} harus ada`);
  }
  assert.equal((page.match(/<details class="penjelasan-spoiler/g) || []).length, 6, 'harus ada enam spoiler konteks');
  assert.ok(page.includes('<s>reaksi emoji</s> tidak dikirim'), 'Read Only harus akurat tanpa reaksi');
  assert.ok(page.includes('satu reaksi'), 'ReadSW harus akurat satu reaksi');
  assert.ok(page.includes('<em>presence</em> <code>available</code>'), 'Online harus menjelaskan presence berkala');
  assert.ok(page.includes('tepat 1 emoji'), 'Single harus tepat satu emoji');
  assert.ok(page.includes('utuh sebagai satu reaksi'), 'Gabung harus dikirim utuh');
  assert.ok(page.includes('Single saja') && page.includes('Gabung saja') && page.includes('Keduanya'), 'mode aktif harus lengkap');
  assert.ok(page.includes('<strong>'), 'penjelasan harus memakai teks tebal sesuai konteks');
  assert.ok(page.includes('<em>story</em>'), 'penjelasan harus memakai teks miring sesuai konteks');
  assert.ok(page.includes('<s>halo</s>'), 'contoh teks yang ditolak di Single harus dicoret');
  assert.ok(page.includes('<code>☀️⭐⚡</code>'), 'contoh tempel emoji harus berkode sebaris');
  assert.ok(page.includes('<code>UANG MELEMAH 🐚</code>'), 'contoh gabung teks + emoji harus berkode sebaris');
  assert.ok(page.includes('<ol class="penjelasan-steps">'), 'alur ReadSW harus memakai daftar bernomor');
  assert.ok((page.match(/<ul>/g) || []).length >= 5, 'bagian penjelasan harus memakai daftar berpoin');
  assert.equal((page.match(/<blockquote class="penjelasan-quote">/g) || []).length, 6, 'tiap bagian harus punya kutipan konteks');
  assert.ok((page.match(/<svg/g) || []).length >= 12, 'tiap bagian harus punya simbol SVG konteks');
});

test('gambar contoh Single dan Gabung ada di folder baru dan disajikan server', () => {
  const files = [
    ['contoh-single.jpg', 'satu emoji dinosaurus'],
    ['contoh-gabung-teks.jpg', 'UANG MELEMAH CUY'],
    ['contoh-gabung-emoji.jpg', 'lima emoji anak ayam'],
  ];
  for (const [file, altPart] of files) {
    const full = path.join(root, 'public/penjelasan-fitur', file);
    assert.ok(fs.existsSync(full) && fs.statSync(full).size > 1000, `${file} harus ada di folder penjelasan-fitur`);
    assert.ok(html.includes(`src="/penjelasan-fitur/${file}"`), `${file} harus tampil di halaman`);
    assert.ok(html.includes(altPart), `alt/keterangan ${file} harus akurat`);
    assert.ok(server.includes(`['/penjelasan-fitur/${file}', ['penjelasan-fitur/${file}', 'image/jpeg']]`), `${file} harus masuk allowlist assets`);
  }
  assert.ok(html.includes('>Contoh Single<'), 'keterangan contoh Single harus ada');
  assert.equal((html.match(/>Contoh Gabung</g) || []).length, 2, 'dua contoh Gabung harus berketerangan');
});

test('gaya spoiler berwarna konteks, rapi mobile, dan terbaca tema terang', () => {
  for (const cls of ['penjelasan-readonly', 'penjelasan-readsw', 'penjelasan-online', 'penjelasan-single', 'penjelasan-gabung', 'penjelasan-mode']) {
    assert.ok(css.includes(`.${cls}{--penjelasan-accent:`), `${cls} harus punya warna aksen sendiri`);
  }
  assert.ok(css.includes('.penjelasan-figure img{display:block;width:100%;max-width:100%;height:auto'), 'gambar tidak boleh overflow');
  assert.ok(css.includes('.penjelasan-figure{width:min(520px,100%);max-width:520px'), 'gambar contoh desktop harus ukuran normal, bukan besar full-width');
  assert.ok(css.includes('.penjelasan-spoiler summary:hover{background:var(--penjelasan-accent-soft)}'), 'header spoiler harus terasa interaktif ala accordion dokumentasi');
  assert.ok(css.includes('box-shadow:inset 3px 0 0 color-mix(in srgb,var(--penjelasan-accent) 72%,transparent)'), 'spoiler harus punya aksen kiri berwarna konteks');
  assert.ok(css.includes('.penjelasan-figure{width:100%;max-width:100%;margin-top:14px'), 'gambar contoh HP harus penuh-pas tanpa overflow');
  assert.ok(css.includes('@media(max-width:560px)'), 'harus ada aturan mobile');
  assert.ok(css.includes('.penjelasan-body{padding:0 14px 15px'), 'isi spoiler harus pas di HP');
  assert.ok(css.includes('html[data-theme="light"] .penjelasan-spoiler'), 'tema terang harus diatur');
  assert.ok(css.includes('.penjelasan-body code{'), 'kode sebaris harus bergaya khusus');
  assert.ok(css.includes('overflow-wrap:anywhere'), 'kode sebaris panjang tidak boleh merusak baris mobile');
  assert.ok(css.includes('.penjelasan-body s{'), 'teks coret harus bergaya konteks');
  assert.ok(css.includes('.penjelasan-steps li::before{content:counter(penjelasan-step)'), 'daftar bernomor harus berpenanda angka');
  assert.ok(css.includes('.penjelasan-quote{'), 'kutipan harus bergaya khusus');
  assert.ok(css.includes('html[data-theme="light"] .penjelasan-body code'), 'kode sebaris tema terang harus terbaca');
});
