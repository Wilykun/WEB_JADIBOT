import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = await fs.readFile(path.join(ROOT, 'public/index.html'), 'utf8');
const js = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
const css = await fs.readFile(path.join(ROOT, 'public/style.css'), 'utf8');

test('menu samping: daftar menu yang scroll, Keluar tetap di bawah panel', () => {
  const nav = css.match(/\.side-nav\{[^}]*\}/);
  assert.ok(nav, 'harus ada aturan dasar .side-nav');
  assert.ok(nav[0].includes('flex:1'), '.side-nav harus mengisi sisa tinggi panel');
  assert.ok(nav[0].includes('min-height:0'), '.side-nav harus boleh mengecil supaya panel tidak meluber');
  assert.ok(nav[0].includes('overflow-y:auto'), 'daftar menu harus jadi area scroll sendiri');
  assert.ok(nav[0].includes('overscroll-behavior:contain'), 'scroll menu tidak boleh diteruskan ke halaman');
  const panel = css.match(/\.sidebar\{[^}]*top:76px[^}]*\}/);
  assert.ok(panel, 'harus ada aturan panel .sidebar');
  assert.ok(!panel[0].includes('overflow:auto'), 'panel sidebar sendiri tidak boleh scroll supaya Keluar tidak ikut bergeser');
  assert.ok(panel[0].includes('overflow:hidden'), 'panel sidebar harus overflow:hidden, yang scroll hanya daftar menunya');
});

test('menu samping: label kategori memakai font unik Chakra Petch', () => {
  assert.ok(html.includes('fonts.googleapis.com/css2?family=Chakra+Petch'), 'index.html harus memuat font Chakra Petch dari Google Fonts');
  assert.ok(css.includes("'Chakra Petch'"), 'style.css harus memakai Chakra Petch');
  const labels = css.match(/\.workspace-label,\.side-nav-label\{[^}]*\}/);
  assert.ok(labels, 'harus ada aturan font untuk label kategori menu samping');
  assert.ok(labels[0].includes("font-family:'Chakra Petch'"), 'label kategori (WORKSPACE, UTAMA, BOT, INFO, ADMIN) harus memakai Chakra Petch');
});

test('menu samping: teks nama menu dan tombol Keluar memakai font Chakra Petch yang tegas', () => {
  const nav = css.match(/\.nav-item\{font-family:'Chakra Petch'[^}]*\}/);
  assert.ok(nav, 'harus ada aturan font untuk teks nama menu (Server, List Bot, List Pengguna, Pembaruan, dan lainnya)');
  assert.ok(nav[0].includes("font-family:'Chakra Petch'"), 'nama menu harus memakai Chakra Petch');
  assert.ok(nav[0].includes('font-weight:600'), 'nama menu harus tebal (600) supaya tampil unik dan tegas');
  const keluar = css.match(/\.logout-button\{font-family:'Chakra Petch'[^}]*\}/);
  assert.ok(keluar, 'tombol Keluar harus memakai font yang sama dengan nama menu');
  assert.ok(keluar[0].includes('font-weight:600'), 'tombol Keluar harus tebal seperti nama menu');
});

test('menu samping: Member jadi List Pengguna, Info Update jadi Pembaruan', () => {
  assert.ok(html.includes('id="admin-nav" class="nav-item hidden" href="#admin"><span class="nav-icon">⋮</span>List Pengguna</a>'), 'menu Member harus berganti jadi List Pengguna');
  assert.ok(html.includes('href="#infoupdate"><span class="nav-icon">✦</span>Pembaruan</a>'), 'menu Info Update harus berganti jadi Pembaruan');
  assert.ok(js.includes("admin: 'List Pengguna'"), 'workspacePageTitles harus memuat admin: List Pengguna');
  assert.ok(js.includes("infoupdate: 'Pembaruan'"), 'workspacePageTitles harus memuat infoupdate: Pembaruan');
  assert.ok(html.includes('<h2 id="infoupdate-title">Pembaruan</h2>'), 'judul halaman Pembaruan harus ikut berganti');
  assert.ok(!html.includes('>Member</a>') && !html.includes('>Info Update</a>'), 'tidak boleh ada lagi label menu lama Member / Info Update');
});

test('halaman Member: badge Admin Utama beranimasi listrik seperti Obrolan, admin biasa denyut beda', () => {
  const utama = css.match(/\.member-account-chip\.is-role\.is-main-admin\{[^}]*\}/);
  assert.ok(utama, 'harus ada aturan animasi untuk badge Admin Utama');
  assert.ok(utama[0].includes('animation:chat-chip-electric-gold'), 'Admin Utama memakai animasi listrik emas seperti chip Obrolan');
  assert.ok(utama[0].includes('position:relative'), 'badge Admin Utama harus relative supaya cincin energinya menempel');
  const ring = css.match(/\.member-account-chip\.is-role\.is-main-admin::before\{[^}]*\}/);
  assert.ok(ring, 'badge Admin Utama harus punya cincin energi ::before');
  assert.ok(ring[0].includes('conic-gradient(from var(--chip-angle)'), 'cincin energi harus berputar seperti di Obrolan');
  assert.ok(ring[0].includes('animation:chat-chip-spin'), 'cincin energi harus berputar');
  assert.ok(css.includes('@keyframes member-admin-pulse'), 'harus ada keyframes denyut untuk admin biasa');
  const biasa = css.match(/\.member-account-chip\.is-role\.is-admin:not\(\.is-main-admin\)\{[^}]*\}/);
  assert.ok(biasa, 'harus ada aturan animasi untuk admin biasa yang berbeda dari Admin Utama');
  assert.ok(biasa[0].includes('animation:member-admin-pulse'), 'admin biasa memakai denyut lembut, bukan cincin listrik');
  assert.ok(!biasa[0].includes('chat-chip-electric'), 'admin biasa tidak boleh memakai animasi listrik Admin Utama');
});

test('halaman Server: uptime memakai format Indonesia (hari jam mnt)', () => {
  const fn = js.match(/function formatServerUptime\(value\) \{[\s\S]*?\n\}/);
  assert.ok(fn, 'harus ada fungsi formatServerUptime');
  assert.ok(fn[0].includes('hari'), 'uptime berhari-hari harus memakai kata hari');
  assert.ok(fn[0].includes('jam'), 'uptime harus memakai kata jam');
  assert.ok(fn[0].includes('mnt'), 'uptime harus memakai kata mnt');
  assert.ok(!fn[0].includes('${days}h'), 'format lama Xh Yj tidak boleh dipakai lagi');
  assert.ok(fn[0].includes('seconds % 60}dtk'), 'detik tetap memakai dtk');
});

test('halaman Server: RAM total GB dan persen bebas tampil, tanpa IP', () => {
  assert.ok(js.includes("formatServerSize(status.systemTotalMemoryBytes)"), 'RAM sistem harus menampilkan total dalam GB');
  assert.ok(js.includes('% bebas'), 'RAM bebas harus menampilkan persen sisanya');
  assert.ok(js.includes('% terpakai'), 'RAM terpakai harus tetap menampilkan persennya');
  assert.ok(!js.includes('workspace-server-ip'), 'halaman Server tidak boleh menampilkan IP');
});

test('halaman Server: grup detail jadi spoiler tombol berikon, CPU dan Memori terbuka', () => {
  assert.equal((html.match(/<details class="workspace-server-spoiler"/g) || []).length, 4, 'harus ada 4 spoiler grup detail Server');
  assert.equal((html.match(/<span class="server-spoiler-icon" aria-hidden="true"><svg/g) || []).length, 4, 'setiap spoiler harus punya ikon sesuai grupnya');
  assert.ok(html.includes('<details class="workspace-server-spoiler" open><summary class="workspace-server-subhead"><span class="server-spoiler-icon"'), 'spoiler CPU terbuka secara default');
  assert.ok(html.includes('</span>CPU</summary>'), 'spoiler CPU harus berlabel CPU');
  assert.ok(html.includes('</span>Memori</summary>'), 'spoiler Memori harus berlabel Memori dan terbuka secara default');
  assert.ok(html.includes('<details class="workspace-server-spoiler"><summary class="workspace-server-subhead"><span class="server-spoiler-icon"'), 'spoiler Disk tertutup secara default');
  assert.ok(html.includes('</span>Disk</summary>') && html.includes('</span>Waktu server</summary>'), 'spoiler Disk dan Waktu server harus ada dan tertutup secara default');
  assert.ok(css.includes('.workspace-server-spoiler summary.workspace-server-subhead'), 'spoiler harus punya gaya summary sendiri');
  assert.ok(css.includes('.server-spoiler-icon{'), 'ikon spoiler harus punya gaya sendiri');
  const summary = css.match(/\.workspace-server-spoiler summary\.workspace-server-subhead\{[^}]*\}/);
  assert.ok(summary, 'harus ada aturan summary spoiler');
  assert.ok(summary[0].includes('border-radius:12px'), 'spoiler harus tampil seperti tombol berbingkai');
  assert.ok(summary[0].includes('padding:11px 14px'), 'spoiler harus punya ruang klik yang lega');
  assert.ok(css.includes('.workspace-server-spoiler[open] summary.workspace-server-subhead{border-color:rgba(82,226,146,.35)'), 'spoiler yang terbuka harus ditandai dengan garis hijau');
  assert.ok(css.includes('.workspace-server-hero-icon'), 'judul Server harus punya ikon hero');
  assert.ok(css.includes('.workspace-server-grid > div{text-align:center'), 'isi sel statistik Server harus rata tengah');
});
