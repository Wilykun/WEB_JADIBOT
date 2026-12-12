// Drawer: kartu dukungan + footer DMCA/Ketentuan + halaman DMCA/Ketentuan in-panel.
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

test('kartu dukungan ada di area menu drawer dan tautannya benar', () => {
  const navEnd = html.indexOf('</nav>', html.indexOf('id="botcontrol-nav"'));
  const cards = html.indexOf('class="sidebar-support"');
  assert.ok(cards > -1 && cards < navEnd, 'kartu dukungan harus di dalam area menu yang menggulir');
  const block = html.slice(cards, navEnd);
  assert.ok(block.includes('Dukung ReactionSw'), 'kartu donasi harus ada');
  assert.ok(block.includes('Donasi seikhlasnya'), 'subteks donasi harus akurat');
  assert.ok(block.includes('data-workspace-link="donasi"'), 'kartu donasi membuka halaman Donasi');
  assert.ok(block.includes('Hubungi Admin'), 'kartu admin harus ada');
  assert.ok(block.includes('href="https://wa.me/6289688206739"'), 'kartu admin ke WhatsApp admin');
  assert.equal((block.match(/sidebar-support-card/g) || []).length, 2, 'harus dua kartu dukungan');
  assert.ok((block.match(/<svg/g) || []).length >= 4, 'tile dan panah harus SVG');
  assert.ok(css.includes('.sidebar .sidebar-support-card'), 'gaya kartu dukungan harus ada');
  assert.ok(css.includes('html[data-theme="light"] .sidebar .sidebar-support-card'), 'tema terang kartu harus diatur');
});

test('footer drawer memuat versi akurat dan tautan DMCA + Ketentuan', () => {
  const start = html.indexOf('class="sidebar-bottom"');
  const block = html.slice(start, html.indexOf('</aside>', start));
  assert.ok(block.includes('READSTORYWA BY WILYKUN'), 'nama footer tetap ada');
  assert.ok(block.includes('js-panel-version'), 'versi footer dari sumber panel');
  assert.ok(block.includes('data-workspace-link="dmca"'), 'tautan DMCA di footer drawer');
  assert.ok(block.includes('data-workspace-link="ketentuan"'), 'tautan Ketentuan di footer drawer');
  assert.ok(js.includes("dmca: 'DMCA'") && js.includes("ketentuan: 'Ketentuan'"), 'judul breadcrumb terdaftar');
  assert.ok(js.includes("querySelectorAll('[data-workspace-link]')"), 'handler tautan drawer ada');
  assert.ok(js.includes('setWorkspacePage(link.dataset.workspaceLink)'), 'tautan membuka halaman workspace');
});

test('halaman DMCA dan Ketentuan terdaftar di router dengan isi akurat', () => {
  for (const [id, title] of [['dmca', 'DMCA'], ['ketentuan', 'Ketentuan Penggunaan']]) {
    const start = html.indexOf(`<section id="${id}"`);
    assert.ok(start > -1, `section ${id} harus ada`);
    const page = html.slice(start, html.indexOf('</section>', start));
    assert.ok(page.includes(`data-page-view="${id}"`), `${id} ikut router workspace`);
    assert.ok(!page.includes('data-linked-only'), `${id} tidak boleh linked-only`);
    assert.ok(page.includes(title), `${id} memuat judulnya`);
    assert.ok(page.includes('https://wa.me/6289688206739'), `${id} memuat kontak WhatsApp admin`);
    assert.ok((page.match(/<svg/g) || []).length >= 4, `${id} berikon SVG`);
  }
  const dmca = html.slice(html.indexOf('<section id="dmca"'), html.indexOf('<section id="ketentuan"'));
  assert.ok(dmca.includes('hak cipta'), 'DMCA menjelaskan hak cipta');
  assert.ok(dmca.includes('Cara melaporkan'), 'DMCA menjelaskan cara melaporkan');
  assert.ok(dmca.includes('agen DMCA resmi'), 'DMCA tidak mengarang agen resmi');
  const ket = html.slice(html.indexOf('<section id="ketentuan"'), html.indexOf('<section class="connection-callout'));
  assert.ok(ket.includes('milikmu sendiri'), 'Ketentuan soal nomor sendiri');
  assert.ok(ket.includes('spam'), 'Ketentuan melarang spam');
  assert.ok(ket.includes('apa adanya'), 'Ketentuan layanan apa adanya');
  assert.ok(ket.includes('Pembaruan'), 'perubahan ketentuan dicatat di Pembaruan');
});

test('halaman mandiri /dmca dan /terms tidak lagi basi', () => {
  const dmca = read('public/dmca.html');
  const terms = read('public/terms.html');
  assert.ok(dmca.includes('12 Desember 2026'), 'tanggal DMCA mandiri diperbarui');
  assert.ok(terms.includes('12 Desember 2026'), 'tanggal Ketentuan mandiri diperbarui');
  assert.ok(!terms.includes('placeholder'), 'Online 24 Jam tidak lagi disebut placeholder');
  assert.ok(terms.includes('Donasi yang tersedia bersifat sukarela'), 'donasi sukarela akurat');
});
