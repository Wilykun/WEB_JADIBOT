// Obrolan: chat realtime semua akun (Admin Utama, admin, member) — pesan teks
// + emoji, balas pesan, indikator mengetik, badge notif tanpa batas per akun. Media
// tidak bisa dikirim.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import fs from 'node:fs';
import { cp, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const appJs = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const serverJs = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `fungsi tidak ditemukan: ${name}`);
  let depth = 0;
  let i = source.indexOf('{', start);
  for (; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`kurung fungsi tidak seimbang: ${name}`);
}

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, `marker awal tidak ditemukan: ${startMarker}`);
  const end = source.indexOf(endMarker, start);
  assert.ok(end > start, `marker akhir tidak ditemukan: ${endMarker}`);
  return source.slice(start, end);
}

test('Obrolan: menu ada di bawah Profil akun, halaman dan judulnya benar', () => {
  assert.ok(html.includes('<a id="chat-nav" class="nav-item" href="#chat">'), 'menu Obrolan harus ada di sidebar');
  const profilePos = html.indexOf('href="#profile"');
  const chatPos = html.indexOf('href="#chat"');
  assert.ok(profilePos >= 0 && chatPos > profilePos, 'menu Obrolan harus di bawah Profil akun');
  assert.ok(html.includes('>Obrolan</a>'), 'menu harus bernama Obrolan');
  assert.ok(html.includes('<section id="chat" class="chat-page" data-page-view="chat"'), 'halaman Obrolan harus ada');
  assert.ok(html.includes('id="chat-messages"'), 'halaman harus punya daftar pesan');
  assert.ok(html.includes('id="chat-form"'), 'halaman harus punya form kirim');
  assert.ok(html.includes('id="chat-input"'), 'halaman harus punya kolom tulis');
  assert.ok(html.includes('id="chat-send"'), 'halaman harus punya tombol kirim');
  assert.ok(html.includes('id="chat-emoji-toggle"'), 'halaman harus punya tombol emoji');
  assert.ok(html.includes('id="chat-emoji-panel"'), 'halaman harus punya panel emoji');
  assert.ok(html.includes('id="chat-reply-bar"'), 'halaman harus punya bar balasan');
  assert.ok(html.includes('id="chat-typing"'), 'halaman harus punya indikator mengetik');
  assert.ok(html.includes('Media (foto, video, file) tidak bisa dikirim'), 'halaman harus menjelaskan media tidak bisa dikirim');
  const chatSection = html.slice(html.indexOf('<section id="chat"'), html.indexOf('</section>', html.indexOf('<section id="chat"')));
  assert.ok(!chatSection.includes('type="file"'), 'Obrolan tidak boleh punya tombol kirim media');
  assert.ok(appJs.includes("chat: 'Obrolan'"), 'judul halaman chat harus Obrolan');
  assert.ok(css.includes('.chat-bubble'), 'gaya bubble chat harus ada');
  assert.ok(css.includes('.chat-row.is-own'), 'pesan sendiri harus di kanan');
  assert.ok(css.includes('.chat-role-chip.is-main-admin'), 'chip Admin Utama harus ada');
});

test('Obrolan: label peran dan ikon SVG sesuai konteks', () => {
  const src = [
    extractFunction(appJs, 'chatRoleLabel'),
    extractFunction(appJs, 'chatRoleIconName'),
  ].join('\n');
  const { chatRoleLabel, chatRoleIconName } = new Function(`${src}; return { chatRoleLabel, chatRoleIconName };`)();
  assert.equal(chatRoleLabel({ isMainAdmin: true, role: 'admin' }), 'Admin Utama');
  assert.equal(chatRoleLabel({ isMainAdmin: false, role: 'admin' }), 'Admin');
  assert.equal(chatRoleLabel({ isMainAdmin: false, role: 'member' }), 'Member');
  assert.equal(chatRoleIconName({ isMainAdmin: true, role: 'admin' }), 'crown');
  assert.equal(chatRoleIconName({ isMainAdmin: false, role: 'admin' }), 'shield');
  assert.equal(chatRoleIconName({ isMainAdmin: false, role: 'member' }), 'user');
  assert.ok(appJs.includes("createMemberIcon(chatRoleIconName(user))"), 'bubble harus memakai ikon peran SVG yang sama dengan daftar Member');
});

test('Obrolan: hitungan pesan baru hanya dari orang lain setelah penanda dilihat', () => {
  const src = extractFunction(appJs, 'countNewChatMessages');
  // countNewChatMessages membaca currentUser global; setel lewat parameter eval.
  const me = { id: 'aku' };
  const fn = new Function('currentUser', `${src}; return countNewChatMessages;`)(me);
  const messages = [
    { userId: 'orang', createdAt: '2026-11-20T10:00:00.000Z' },
    { userId: 'aku', createdAt: '2026-11-20T10:01:00.000Z' },
    { userId: 'orang', createdAt: '2026-11-20T10:02:00.000Z' },
  ];
  assert.equal(fn(messages, '2026-11-20T09:59:00.000Z'), 2, 'dua pesan orang lain setelah penanda dihitung');
  assert.equal(fn(messages, '2026-11-20T10:00:30.000Z'), 1, 'pesan sendiri tidak dihitung');
  assert.equal(fn(messages, '2026-11-20T10:02:00.000Z'), 0, 'tidak ada yang baru setelah pesan terakhir');
  assert.equal(fn(messages, null), 2, 'belum pernah membuka Obrolan: semua pesan orang lain belum dibaca, pesan pertama pun memunculkan notif');
});

test('Obrolan: jam pesan memakai WIB dan pembatas hari memakai Hari ini/Kemarin', () => {
  const src = [
    extractFunction(appJs, 'formatChatTime'),
    extractFunction(appJs, 'formatChatDay'),
  ].join('\n');
  const { formatChatTime, formatChatDay } = new Function(`${src}; return { formatChatTime, formatChatDay };`)();
  assert.equal(formatChatTime('2026-11-20T10:00:00.000Z'), '05.00 PM', '10.00 UTC harus tampil 05.00 PM WIB');
  assert.equal(formatChatTime('2026-11-20T01:00:00.000Z'), '08.00 AM', '01.00 UTC harus tampil 08.00 AM WIB');
  assert.equal(formatChatTime('2026-11-20T17:00:00.000Z'), '12.00 AM', '17.00 UTC harus tampil 12.00 AM WIB');
  const now = new Date();
  assert.equal(formatChatDay(now.toISOString()), 'Hari ini', 'pesan hari ini harus berlabel Hari ini');
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  assert.equal(formatChatDay(yesterday.toISOString()), 'Kemarin', 'pesan kemarin harus berlabel Kemarin');
});

test('Obrolan: badge notif di menu, hilang saat halaman dibuka, tanpa batas', () => {
  const badge = extractFunction(appJs, 'renderChatBadge');
  assert.ok(badge.includes("document.querySelector('#chat-nav')"), 'badge menempel di menu Obrolan');
  assert.ok(badge.includes("badge.className = 'nav-badge'"), 'badge memakai gaya nav-badge yang sama dengan Log Bot');
  assert.ok(badge.includes('badge.textContent = String(chatUnreadCount);'), 'badge menampilkan angka asli tanpa batas');
  assert.ok(!badge.includes("'99+'"), 'badge tidak lagi dibatasi 99+');
  assert.ok(badge.includes('badge?.remove()'), 'badge dihapus saat hitungan nol');
  const markSeen = extractFunction(appJs, 'markChatSeen');
  assert.ok(markSeen.includes('chatUnreadCount = 0'), 'membuka halaman mereset hitungan');
  assert.ok(markSeen.includes('saveChatUnreadCount(0)'), 'membuka halaman menyimpan angka nol');
  assert.ok(markSeen.includes('saveChatSeenAt'), 'membuka halaman menyimpan penanda sudah dilihat');
  assert.ok(markSeen.includes('renderChatBadge(0)'), 'membuka halaman menghapus badge');
  const load = sliceBetween(appJs, 'async function loadChatMessages() {', '\nfunction buildChatMessageRow(');
  assert.ok(load.includes('loadChatUnreadCount()'), 'angka badge dipulihkan dari storage per akun sebelum fetch');
  assert.ok(load.includes('loadChatSeenAt()'), 'penanda sudah dilihat dibaca dari storage per akun');
  assert.ok(load.includes('countNewChatMessages(messages, chatSeenAt)'), 'pesan baru dihitung dari penanda terakhir');
  assert.ok(load.includes("activeWorkspacePage === 'chat'"), 'pesan hanya dirender saat di halaman Obrolan');
  assert.ok(load.includes('saveChatUnreadCount(chatUnreadCount)'), 'angka baru disimpan supaya refresh tidak menghilangkan');
  const page = sliceBetween(appJs, 'function setWorkspacePage(page', "if (page === 'infoupdate') {");
  assert.ok(page.includes("if (page === 'chat') {"), 'membuka halaman chat harus punya cabang sendiri');
  assert.ok(page.includes('markChatSeen();'), 'masuk halaman Obrolan harus menandai sudah dibaca');
  assert.ok(page.includes('startChatPolling();'), 'membuka halaman Obrolan harus memulai poll realtime');
  assert.ok(appJs.includes('markChatSeen: false'), 'pemulihan halaman awal setelah reload tidak boleh menghapus badge');
  assert.ok(appJs.includes('startChatPolling();\n  void loadChatMessages();'), 'poll Obrolan jalan sejak login supaya badge bertambah realtime');
  assert.ok(appJs.includes('stopChatPolling();'), 'poll Obrolan berhenti saat keluar');
});

test('Obrolan: angka badge tersimpan tanpa batas 99', () => {
  const load = extractFunction(appJs, 'loadChatUnreadCount');
  assert.ok(!load.includes('Math.min(99'), 'angka yang dipulihkan tidak dipotong 99');
  const save = extractFunction(appJs, 'saveChatUnreadCount');
  assert.ok(!save.includes('Math.min(99'), 'angka yang disimpan tidak dipotong 99');
  assert.ok(save.includes('Math.max(0, count)'), 'angka nol ke bawah tetap disimpan sebagai nol');
});

test('Obrolan: bar Balas kosong tidak boleh tampil dan kolom ketik harus selalu terlihat di HP', () => {
  // Bar Balas dan panel emoji memakai display:flex/grid — tanpa aturan
  // [hidden], atribut hidden di HTML kalah dan keduanya tampil padahal
  // belum dipakai (bar Balas kosong menutupi kolom ketik di HP).
  assert.ok(css.includes('.chat-reply-bar[hidden]'), 'bar Balas harus punya aturan [hidden]');
  assert.ok(css.includes('.chat-emoji-panel[hidden]'), 'panel emoji harus punya aturan [hidden]');
  assert.ok(css.includes('.chat-typing[hidden]'), 'indikator mengetik harus punya aturan [hidden]');
  assert.match(css, /\.chat-reply-bar\[hidden\][^{]*\{[^}]*display:\s*none\s*!important/, 'aturan [hidden] harus memaksa display:none');
  assert.ok(html.includes('<div id="chat-reply-bar" class="chat-reply-bar" hidden>'), 'bar Balas harus hidden di awal');
  assert.ok(html.includes('<div id="chat-emoji-panel" class="chat-emoji-panel" hidden>'), 'panel emoji harus hidden di awal');
  assert.ok(html.includes('<div id="chat-typing" class="chat-typing" aria-live="polite" hidden>'), 'indikator mengetik harus hidden di awal');
  // Daftar pesan desktop tetap dibatasi supaya hero + daftar + kolom ketik muat.
  // Tingginya dipegang pembungkus (.chat-messages-wrap) supaya tombol @ bisa
  // mengambang di pojok kanan bawah daftar, ala WhatsApp.
  const desktop = css.match(/\.chat-messages-wrap\{[^}]*height:clamp\((\d+)px,(\d+)vh,(\d+)px\)/);
  assert.ok(desktop, 'tinggi daftar pesan desktop harus ada di pembungkusnya');
  assert.ok(Number(desktop[2]) <= 55, `daftar pesan desktop maksimal 55vh, dapat ${desktop[2]}vh`);
  assert.match(css, /\.chat-messages\{[^}]*height:\s*100%/, 'daftar pesan harus mengisi penuh pembungkusnya');
  // Di HP halaman Obrolan setinggi layar (topbar 60px + padding konten 24+20px
  // sudah dikurangi) dan daftar pesan mengisi sisa ruang dengan flex — luas,
  // tapi kolom ketik tetap terlihat karena daftar yang menyusut, bukan halaman
  // yang memanjang.
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.chat-page\{[^}]*height:calc\(100dvh - 104px\)/, 'halaman Obrolan HP harus setinggi layar dikurangi topbar dan padding');
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.chat-messages-wrap\{[^}]*flex:\s*1 1 auto;[^}]*min-height:\s*0/, 'pembungkus daftar pesan HP harus mengisi sisa ruang dengan min-height 0 supaya bisa menyusut');
  assert.ok(css.includes('.chat-hero-copy p{display:none}'), 'deskripsi hero disembunyikan di HP supaya daftar lebih luas');
  // Kolom ketik menempel di bawah layar supaya selalu terjangkau.
  assert.match(css, /\.chat-composer\{[^}]*position:\s*sticky;bottom:\s*0/, 'kolom ketik harus sticky di bawah layar');
});

test('Obrolan: scroll tidak macet — daftar hanya dirender ulang bila pesan berubah dan posisi scroll dipertahankan', () => {
  const src = extractFunction(appJs, 'chatMessagesSignature');
  const { chatMessagesSignature } = new Function(`var currentUser = null;\n${src}; return { chatMessagesSignature };`)();
  const a = [{ id: '1', createdAt: '2026-11-20T10:00:00.000Z' }];
  const b = [{ id: '1', createdAt: '2026-11-20T10:00:00.000Z' }];
  const c = [...a, { id: '2', createdAt: '2026-11-20T10:01:00.000Z' }];
  assert.equal(chatMessagesSignature(a), chatMessagesSignature(b), 'pesan yang sama harus punya tanda yang sama');
  assert.notEqual(chatMessagesSignature(a), chatMessagesSignature(c), 'pesan baru harus mengubah tanda');
  assert.equal(chatMessagesSignature([]), ':0:none', 'daftar kosong harus punya tanda sendiri (diawali id penonton, kosong bila belum login)');
  // Ganti avatar saja (tanpa pesan baru) harus mengubah tanda supaya daftar
  // dirender ulang dan foto baru tampil — kalau tidak, pesan lama tetap
  // memakai avatar lama di layar walau profilnya sudah berubah.
  const beforeAvatar = [{ id: '1', userId: 'u1', avatar: 'avatar-01', displayName: 'A', createdAt: '2026-11-20T10:00:00.000Z' }];
  const afterAvatar = [{ id: '1', userId: 'u1', avatar: 'uploaded', displayName: 'A', createdAt: '2026-11-20T10:00:00.000Z' }];
  assert.notEqual(chatMessagesSignature(beforeAvatar), chatMessagesSignature(afterAvatar), 'ganti avatar harus mengubah tanda supaya daftar dirender ulang');
  const afterName = [{ id: '1', userId: 'u1', avatar: 'avatar-01', displayName: 'B', createdAt: '2026-11-20T10:00:00.000Z' }];
  assert.notEqual(chatMessagesSignature(beforeAvatar), chatMessagesSignature(afterName), 'ganti nama tampilan harus mengubah tanda supaya daftar dirender ulang');
  const load = sliceBetween(appJs, 'async function loadChatMessages() {', '\nfunction buildChatMessageRow(');
  assert.ok(load.includes('chatMessagesSignature(messages)'), 'poll harus menghitung tanda daftar pesan');
  assert.ok(load.includes('if (signature !== chatLastRenderedSignature) {'), 'poll hanya merender ulang bila tandanya berubah');
  assert.ok(load.includes('renderChatTyping('), 'indikator mengetik tetap diperbarui walau daftar tidak berubah');
  const render = extractFunction(appJs, 'renderChatMessages');
  assert.ok(render.includes('const previousScrollTop = list.scrollTop;'), 'render harus menyimpan posisi scroll sebelum membangun ulang');
  assert.ok(render.includes('else list.scrollTop = previousScrollTop;'), 'render harus mengembalikan posisi scroll bila pengguna tidak di bawah');
  assert.ok(render.includes('if (wasAtBottom) list.scrollTop = list.scrollHeight;'), 'render tetap menggulir ke bawah bila pengguna sudah di bawah');
});

test('Obrolan: scroll ke bawah tidak macet — daftar mengalir ke halaman dan bubble lebih lebar di HP', () => {
  // overscroll-behavior:contain mematikan scroll halaman saat daftar mencapai
  // ujungnya: pengguna yang scroll di tengah daftar tidak bisa lanjut ke bawah.
  assert.match(css, /\.chat-messages\{[^}]*overscroll-behavior:\s*auto/, 'scroll daftar harus mengalir ke halaman saat mencapai ujung');
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.chat-row\{max-width:96%/, 'bubble HP harus hampir selebar layar supaya luas');
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.chat-bubble-head\{flex-wrap:wrap/, 'baris nama+chip di HP harus bisa membungkus supaya chip peran tidak terpotong di layar sempit');
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.chat-wa-subtitle\{[^}]*-webkit-line-clamp:\s*2/, 'subjudul grup di HP harus membungkus sampai 2 baris supaya nama anggota tidak terpotong');
});

test('Obrolan: avatar pesan diambil dari data akun saat ini, bukan foto lama saat pesan dikirim', () => {
  // GET /api/chat/messages harus menyelesaikan identitas pengirim dari
  // store.users supaya pesan lama ikut ganti foto saat pemiliknya ganti
  // avatar di Profil akun — kalau tidak, Obrolan tetap memakai avatar lama.
  const get = sliceBetween(serverJs, "if (route === 'GET /api/chat/messages') {", "if (route === 'POST /api/chat/messages') {");
  assert.ok(get.includes('store.users.find((item) => item.id === message.userId)'), 'GET pesan harus mencari pengirim di data akun saat ini');
  assert.ok(get.includes('avatar: sanitizeAvatar(sender.avatar),'), 'GET pesan harus memakai avatar akun saat ini lewat sanitizeAvatar');
  assert.ok(get.includes('displayName: sender.displayName || sender.username'), 'GET pesan harus memakai nama akun saat ini');
  // Tanda daftar harus ikut berubah saat avatar/nama berubah supaya poll
  // merender ulang daftarnya (kalau tidak, foto baru tidak tampil di layar
  // walau server sudah mengembalikannya).
  const signature = extractFunction(appJs, 'chatMessagesSignature');
  assert.ok(signature.includes('message.avatar'), 'tanda daftar harus menghitung avatar tiap pesan');
  assert.ok(signature.includes('message.displayName'), 'tanda daftar harus menghitung nama tiap pesan');
});

test('Obrolan: ganti akun harus memindahkan pesan sendiri ke kanan', () => {
  // Pesan sendiri tampil di kanan, pesan orang lain di kiri (isOwn =
  // message.userId === currentUser.id). Daftar hanya dirender ulang bila
  // tandanya berubah — tanda yang tidak menghitung penonton membuat baris
  // lama tetap memakai kiri/kanan akun sebelumnya setelah ganti akun,
  // sampai ada pesan baru. Regresi: WILYKUN login, pesannya sendiri di kiri
  // dan pesan bangwily di kanan.
  const signature = extractFunction(appJs, 'chatMessagesSignature');
  assert.ok(signature.includes('currentUser'), 'tanda daftar harus menghitung penonton (akun yang login)');
  const messages = [
    { id: 'm1', userId: 'u-wilykun', avatar: 'avatar-01', displayName: 'WILYKUN', createdAt: '2026-11-29T14:00:00.000Z' },
    { id: 'm2', userId: 'u-bangwily', avatar: 'avatar-06', displayName: 'bangwily', createdAt: '2026-11-29T14:01:00.000Z' },
  ];
  const run = (viewerId) => eval(`var currentUser = ${JSON.stringify({ id: viewerId })};\n${signature}\nchatMessagesSignature(${JSON.stringify(messages)})`);
  assert.notEqual(run('u-wilykun'), run('u-bangwily'), 'ganti akun harus mengubah tanda daftar supaya dirender ulang');
  assert.equal(run('u-wilykun'), run('u-wilykun'), 'tanda harus stabil untuk penonton yang sama');
  const dashboard = appJs.slice(appJs.indexOf('async function showDashboard(user)'), appJs.indexOf('async function showDashboard(user)') + 600);
  assert.ok(dashboard.includes("chatLastRenderedSignature = '';"), 'login/ganti akun harus mengosongkan tanda render terakhir supaya Obrolan langsung dirender ulang');
  assert.ok(appJs.includes("const isOwn = message.userId === currentUser?.id;"), 'baris pesan harus menentukan sendiri/orang lain dari id akun yang login');
});

test('Obrolan: bubble ala grup WA — nama warna, jam di dalam bubble kanan bawah', () => {
  assert.match(css, /\.chat-row\{[^}]*align-items:\s*flex-start/, 'baris pesan sejajar atas');
  assert.match(css, /\.chat-row\{[^}]*width:\s*100%/, 'baris pesan harus selebar wadah supaya max-width bubble 75% terhitung dari lebar baris yang pasti dan chip peran tidak keluar dari bubble');
  assert.match(css, /\.chat-bubble-meta\{[^}]*justify-content:\s*space-between/, 'jam di pojok kanan, tombol Balas/Hapus di kiri');
  assert.ok(css.includes('.chat-bubble.is-first'), 'bubble pertama satu pengirim berurutan dapat ekor ala WA');
  assert.ok(appJs.includes('function chatNameColor('), 'nama pengirim harus diwarnai hanya untuk admin, member putih bawaan');
  assert.ok(appJs.includes('name.style.color = chatNameColor('), 'warna nama harus dipasang di bubble');
  assert.ok(appJs.includes("return '#e9edef'"), 'nama member biasa harus putih bawaan, bukan warna hash');
  assert.ok(appJs.includes("ticks.className = 'chat-ticks'"), 'pesan sendiri harus punya centang terkirim ala WA');
  assert.ok(css.includes('.chat-wa-subtitle'), 'header grup harus punya subjudul anggota/mengetik');
  assert.ok(html.includes('id="chat-wa-subtitle"'), 'subjudul header grup harus ada di HTML');
  assert.ok(appJs.includes("mainAdmin: '#53bdeb'"), 'nama admin utama harus biru, beda dari orang lain');
  assert.ok(appJs.includes("admin: '#3ee69a'"), 'nama admin biasa harus hijau, beda dari admin utama');
  assert.ok(appJs.includes('function chatNameColor(name, message)'), 'warna nama harus mempertimbangkan peran pengirim');
  assert.ok(appJs.includes('user?.isMainAdmin'), 'admin utama dikenali dari isMainAdmin');
  assert.ok(appJs.includes("user?.role === 'admin'"), 'admin biasa dikenali dari role admin');
  assert.ok(css.includes('color:#8696a0'), 'chip member biasa harus abu normal');
  assert.ok(css.includes('@keyframes chat-chip-electric-gold'), 'chip admin utama harus punya animasi listrik emas');
  assert.ok(css.includes('@keyframes chat-chip-electric-green'), 'chip admin biasa harus punya animasi listrik hijau');
  assert.ok(css.includes('.chat-role-chip.is-main-admin{') && css.includes('animation:chat-chip-electric-gold'), 'animasi listrik harus menempel di chip admin utama');
  assert.ok(css.includes('.chat-role-chip.is-admin{') && css.includes('animation:chat-chip-electric-green'), 'animasi listrik harus menempel di chip admin biasa');
  assert.ok(!css.includes('.chat-role-chip.is-admin,.chat-role-chip.is-main-admin{animation:none}'), 'animasi chip tidak boleh dimatikan supaya tetap jalan di HP');
  assert.ok(css.includes('@property --chip-angle'), 'sudut putar cincin listrik harus terdaftar supaya animasi conic-gradient jalan');
  assert.ok(css.includes('@keyframes chat-chip-spin'), 'cincin listrik harus punya animasi putar');
  assert.ok(css.includes('conic-gradient(from var(--chip-angle)'), 'cincin listrik harus pakai conic-gradient yang berputar mengelilingi chip');
});

test('Obrolan: panel emoji menutup begitu satu emoji dipilih', () => {
  const init = extractFunction(appJs, 'initChatEmojiPanel');
  assert.ok(init.includes('panel.hidden = true'), 'memilih emoji harus menyembunyikan panel');
  assert.ok(init.includes("document.querySelector('#chat-emoji-toggle')?.setAttribute('aria-expanded', 'false')"), 'memilih emoji harus mengembalikan tombol emoji ke tertutup');
});

test('Obrolan: kutipan balasan bisa diklik untuk lompat ke pesan asli', () => {
  const build = extractFunction(appJs, 'buildChatMessageRow');
  assert.ok(build.includes("document.createElement('button')"), 'kutipan balasan harus berupa tombol yang bisa diklik');
  assert.ok(build.includes("quote.className = 'chat-reply-quote'"), 'tombol kutipan memakai gaya kutipan');
  assert.ok(build.includes('jumpToChatMessage(message.replyTo.id)'), 'klik kutipan harus melompat ke pesan asli');
  const jump = extractFunction(appJs, 'jumpToChatMessage');
  assert.ok(jump.includes("scrollIntoView({ behavior: 'smooth', block: 'center' })"), 'lompatan harus menggulir halus ke tengah daftar');
  assert.ok(jump.includes('flashChatMessageRow(row)'), 'pesan tujuan harus diberi tanda warna');
  assert.ok(jump.includes('return false'), 'lompatan harus gagal rapi bila pesan asli tidak ada di daftar');
  assert.ok(css.includes('@keyframes chatRowFlash'), 'tanda lompatan harus punya animasi warna hijau');
  assert.ok(css.includes('.chat-row-flash .chat-bubble'), 'tanda lompatan harus menempel di bubble pesan tujuan');
});

test('Obrolan: @ balasan — badge di menu + tombol @ di pojok, persisten, klik kurangi satu', () => {
  // Predikat murni: balasan ke pesan sendiri, bukan pesan sendiri.
  const src = extractFunction(appJs, 'isChatMentionFor');
  const { isChatMentionFor } = new Function(`${src}; return { isChatMentionFor };`)();
  const me = 'user-me';
  const other = 'user-other';
  assert.equal(isChatMentionFor({ userId: other, replyTo: { userId: me } }, me), true, 'balasan orang lain ke pesanku adalah @');
  assert.equal(isChatMentionFor({ userId: me, replyTo: { userId: other } }, me), false, 'balasanku sendiri bukan @');
  assert.equal(isChatMentionFor({ userId: other, replyTo: { userId: other } }, me), false, 'balasan ke orang lain bukan @');
  assert.equal(isChatMentionFor({ userId: other, replyTo: null }, me), false, 'pesan tanpa balasan bukan @');
  assert.equal(isChatMentionFor({ userId: other }, me), false, 'pesan tanpa replyTo bukan @');
  // Penyimpanan per akun, berupa daftar id pesan — refresh tidak menghilangkan.
  const key = extractFunction(appJs, 'chatMentionsStorageKey');
  assert.ok(key.includes('readsw-chat-mentions-'), 'kunci storage @ harus per akun');
  const load = extractFunction(appJs, 'loadChatMentionIds');
  assert.ok(load.includes('JSON.parse'), '@ yang belum dibaca harus dimuat sebagai daftar id');
  const save = extractFunction(appJs, 'saveChatMentionIds');
  assert.ok(save.includes('JSON.stringify'), '@ yang belum dibaca harus disimpan sebagai daftar id');
  // Badge di menu Obrolan (di luar halaman) dan tombol @ mengambang di pojok
  // kanan bawah daftar pesan, ala WhatsApp.
  const render = extractFunction(appJs, 'renderChatMentionBadge');
  assert.ok(render.includes("document.querySelector('#chat-nav')"), '@ di menu menempel di menu Obrolan');
  assert.ok(render.includes("syncBadge('nav-mention-badge', groupCount)"), '@ grup di menu memakai badge kuning sendiri, bukan badge pesan');
  assert.ok(render.includes("syncBadge('nav-mention-badge-private', privateCount)"), '@ private di menu memakai badge biru sendiri');
  assert.ok(render.includes('badge.textContent = `@${value}`'), '@ di menu menampilkan @ dan angka');
  assert.ok(render.includes('chatNavBadgesWrap(item)'), 'lencana menu harus duduk di dalam satu wadah ujung kanan');
  assert.ok(render.includes("jump.classList.toggle('is-private', chatMentionIsPrivate(chatMentionIds[0]))"), 'warna tombol @ mengikuti @ berikutnya: biru kalau dari private');
  const wrapFn = extractFunction(appJs, 'chatNavBadgesWrap');
  assert.ok(wrapFn.includes("wrap.className = 'nav-badges'"), 'wadah lencana menu harus bernama nav-badges');
  assert.ok(css.includes('.nav-badges{margin-left:auto;display:inline-flex;align-items:center;gap:6px;flex:none}'), 'wadah lencana harus menempel di ujung kanan menu');
  assert.ok(css.includes('#chat-nav .nav-badge,#chat-nav .nav-mention-badge,#chat-nav .nav-mention-badge-private{margin-left:0}'), 'lencana di dalam wadah tidak boleh punya margin auto sendiri');
  assert.ok(css.includes('.nav-mention-badge-private{'), '@ private harus punya gaya biru sendiri');
  assert.ok(css.includes('background:linear-gradient(135deg,#53bdeb,#2f8fb5)'), '@ private harus biru');
  assert.ok(css.includes('.chat-mention-jump.is-private{'), 'tombol @ private harus punya gaya biru sendiri');
  assert.ok(css.includes('.chat-room-mention-badge{'), 'kartu ruang harus bisa menampilkan @ per ruang');
  assert.ok(css.includes('.chat-room-card.has-mention .chat-room-badge{right:34px}'), '@ kartu grup harus menggeser lencana jumlah ke kiri');
  assert.ok(css.includes('.chat-private-mention-badge{'), 'baris private harus bisa menampilkan @ biru');
  assert.ok(css.includes('.chat-room-meta{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:4px}'), 'jam dan @ baris private harus duduk di kolom kanan yang rapi');
  const roomsFn = extractFunction(appJs, 'renderChatRooms');
  assert.ok(roomsFn.includes("chatMentionIds.filter((entry) => entry.room === room.id).length"), 'kartu grup harus menghitung @ dari ruangnya sendiri');
  assert.ok(roomsFn.includes("mentionBadge.className = 'chat-room-mention-badge'"), 'kartu grup harus menampilkan @ kuning');
  assert.ok(roomsFn.includes("chatMentionIds.filter((entry) => entry.room === `private:${item.with.id}`).length"), 'baris private harus menghitung @ dari chat berduanya sendiri');
  assert.ok(roomsFn.includes("mentionBadge.className = 'chat-private-mention-badge'"), 'baris private harus menampilkan @ biru');
  assert.ok(render.includes("document.querySelector('#chat-mention-jump')"), 'tombol @ mengambang harus dirender');
  assert.ok(render.includes('jump.hidden = !count'), 'tombol @ hanya tampil bila ada balasan belum dibaca');
  assert.ok(html.includes('<div class="chat-messages-wrap">'), 'daftar pesan harus dibungkus supaya tombol @ bisa mengambang di dalamnya');
  assert.ok(html.indexOf('id="chat-mention-jump"') > html.indexOf('id="chat-messages"'), 'tombol @ harus ada di dalam pembungkus daftar pesan');
  assert.ok(html.indexOf('id="chat-mention-jump"') < html.indexOf('id="chat-typing"'), 'tombol @ harus tetap di atas bar ketik');
  assert.ok(html.includes('<button id="chat-mention-jump" class="chat-mention-jump" type="button" hidden>'), 'tombol @ harus tersembunyi di awal');
  assert.ok(html.includes('<span id="chat-mention-count">0</span>'), 'tombol @ harus membawa angka');
  // Satu klik menandai satu balasan sudah dilihat: angka berkurang satu.
  const next = extractFunction(appJs, 'jumpToNextChatMention');
  assert.ok(next.includes('chatMentionIds.slice(1)'), 'satu klik hanya menghapus satu balasan dari daftar');
  assert.ok(next.includes('saveChatMentionIds(chatMentionIds)'), 'satu klik harus menyimpan daftar yang sudah berkurang');
  assert.ok(next.includes('chatMentionsSeenIds'), 'satu klik harus mencatat balasan itu ke daftar sudah-dilihat');
  assert.ok(next.includes('saveChatMentionSeenIds(chatMentionsSeenIds)'), 'satu klik harus menyimpan daftar sudah-dilihat');
  assert.ok(next.includes('renderChatMentionBadge()'), 'satu klik harus memperbarui badge dan tombol @');
  assert.ok(next.includes('jumpToChatMessage(id)'), 'klik @ harus melompat ke balasan yang belum dibaca');
  // Balasan yang sudah diklik tidak boleh muncul lagi: poll berikutnya tetap
  // melihat pesan yang sama, jadi id yang sudah dilihat dicatat terpisah
  // dan dilewati saat menghitung @ baru.
  const collect = extractFunction(appJs, 'collectChatMentions');
  assert.ok(collect.includes('!seen.has(message.id)'), 'poll harus melewati balasan yang sudah diklik');
  assert.ok(collect.includes('new Set(chatMentionsSeenIds)'), 'poll harus memakai daftar sudah-dilihat');
  const seenKey = extractFunction(appJs, 'chatMentionsSeenStorageKey');
  assert.ok(seenKey.includes('readsw-chat-mentions-seen-'), 'kunci storage sudah-dilihat harus per akun');
  const loadMessages = sliceBetween(appJs, 'async function loadChatMessages() {', '\nfunction buildChatMessageRow(');
  assert.ok(loadMessages.includes('loadChatMentionIds()'), '@ harus dipulihkan dari storage per akun sebelum fetch');
  assert.ok(loadMessages.includes('loadChatMentionSeenIds()'), 'daftar sudah-dilihat harus dipulihkan bersama @');
  assert.ok(loadMessages.includes('collectChatMentions(messages, chatActiveRoom)'), 'poll harus menghitung balasan baru ke pesanku beserta ruangnya');
  assert.ok(loadMessages.includes('pruneChatMentionsForRoom(chatActiveRoom, messages)'), 'poll harus menghapus @ yang pesannya sudah tidak ada di ruang itu');
  assert.ok(loadMessages.includes('renderChatMentionBadge()'), 'poll harus memperbarui @ realtime');
  // @ dicatat beserta ruangnya supaya tombol @ tahu harus membuka ruang mana
  // dan entri balasan yang sudah dihapus bisa dibersihkan saat ruangnya dimuat.
  assert.ok(collect.includes('chatMentionIds.push({ id: message.id, room:'), '@ harus menyimpan ruang balasan, bukan cuma id');
  const prune = extractFunction(appJs, 'pruneChatMentionsForRoom');
  assert.ok(prune.includes('messages.length >= 100'), 'daftar terpotong (100 pesan) tidak boleh diprune');
  assert.ok(prune.includes('entry.room !== room || ids.has(entry.id)'), 'prune hanya menghapus entri ruang yang sedang dimuat dan pesannya sudah tidak ada');
  // @ realtime dari pemilih ruang: pesan terakhir tiap ruang ikut dihitung.
  const loadRooms = sliceBetween(appJs, 'async function loadChatRooms() {', '\nfunction startChatRoomsPolling(');
  assert.ok(loadRooms.includes('collectChatMentions([entry.lastMessage], entry.id)'), 'pemilih ruang harus menghitung @ dari pesan terakhir tiap ruang');
  assert.ok(loadRooms.includes('renderChatMentionBadge()'), 'pemilih ruang harus memperbarui @ realtime');
  // Tombol @ membuka ruang balasan dulu bila balasannya di ruang lain.
  assert.ok(next.includes('openChatRoom(entry.room)'), 'klik @ harus membuka ruang balasan bila balasannya di ruang lain');
  const markSeen = extractFunction(appJs, 'markChatSeen');
  assert.ok(!markSeen.includes('chatMention'), 'membuka halaman Obrolan tidak boleh menghapus @');
});

test('Obrolan: ganti private tidak boleh menampilkan pesan/subtitle ruang lama', () => {
  // Buka ruang baru langsung membersihkan daftar: pesan ruang lama tidak
  // boleh tampil sedetik pun sampai fetch ruang baru selesai.
  const open = extractFunction(appJs, 'openChatRoom');
  assert.ok(open.includes('chatPrivatePresence = null;'), 'ganti ruang harus mereset kehadiran lawan bicara');
  assert.ok(open.includes('renderChatTyping([]);'), 'ganti ruang harus mereset indikator mengetik ruang lama');
  assert.ok(open.includes('renderChatMessages();'), 'ganti ruang harus langsung mengosongkan daftar pesan');
  // Fetch ruang lama yang masih jalan hasilnya dibuang, bukan dirender.
  const loadMessages = sliceBetween(appJs, 'async function loadChatMessages() {', '\nfunction buildChatMessageRow(');
  assert.ok(loadMessages.includes('if (chatLoading && chatLoadingRoom === chatActiveRoom) return;'), 'fetch ruang baru tidak boleh diblokir fetch ruang lama');
  assert.ok(loadMessages.includes('if (chatActiveRoom !== room) return;'), 'hasil fetch ruang lama harus dibuang bila ruang sudah diganti');
  assert.ok(loadMessages.includes('if (chatLoadingRoom === room) chatLoading = false;'), 'penanda loading hanya boleh direset fetch ruangnya sendiri');
  // Server: pesan terakhir tiap ruang membawa id + replyTo supaya @ bisa
  // dihitung realtime dari pemilih ruang.
  assert.ok(serverJs.includes("replyTo: last.replyTo ? { userId: last.replyTo.userId } : null"), 'lastMessage pemilih ruang harus membawa replyTo');
  assert.ok(serverJs.includes('return { id: last.id, text: last.text,'), 'lastMessage pemilih ruang harus membawa id pesan');
});

test('Obrolan: tombol kembali hanya ada di dalam ruang, tidak di pemilih ruang', () => {
  const hero = extractFunction(appJs, 'renderChatHero');
  const picker = sliceBetween(hero, 'if (!chatActiveRoom) {', '\n  }\n  if (title) title.textContent = chatRoomDisplayName');
  assert.ok(picker.includes('back.hidden = true'), 'pemilih ruang harus menyembunyikan tombol kembali');
  assert.ok(hero.includes('back.hidden = false'), 'di dalam ruang tombol kembali harus tampil lagi');
  // display:inline-flex di aturan dasar menimpa [hidden] bawaan browser,
  // jadi aturan ini wajib ada supaya hidden benar-benar menyembunyikan.
  assert.ok(css.includes('.chat-wa-back[hidden]{display:none}'), 'CSS harus menimpa display dasar saat tombol disembunyikan');
  const backHandler = sliceBetween(appJs, "document.querySelector('#chat-wa-back')?.addEventListener('click'", '\n});');
  assert.ok(!backHandler.includes("setWorkspacePage('dashboard')"), 'tombol kembali tidak boleh lagi membawa ke dashboard');
});

test('Obrolan: titik online di avatar hero chat private + gelembung mengetik ala WhatsApp', () => {
  const hero = extractFunction(appJs, 'renderChatHero');
  assert.ok(hero.includes("dot.className = 'chat-hero-online-dot'"), 'hero chat private harus punya titik online di avatar');
  assert.ok(hero.includes('renderChatHeroOnlineDot();'), 'hero harus memperbarui titik online saat dirender');
  const dotFn = extractFunction(appJs, 'renderChatHeroOnlineDot');
  assert.ok(dotFn.includes('dot.hidden = !(other && chatPrivatePresence?.userId === other.id && chatPrivatePresence.panelActive);'), 'titik online hanya tampil kalau lawan bicara sedang online di panel');
  const subtitleFn = extractFunction(appJs, 'renderChatWaSubtitle');
  assert.ok(subtitleFn.includes('renderChatHeroOnlineDot();'), 'subtitle harus memperbarui titik online saat kehadiran berubah');
  assert.ok(css.includes('.chat-hero-online-dot{position:absolute;right:0;bottom:0;width:12px;height:12px;border-radius:50%;background:#25d366;border:2px solid #202c33}'), 'titik online harus hijau WhatsApp di sudut avatar');
  assert.ok(css.includes('.chat-hero-online-dot[hidden]{display:none}'), 'titik online harus hilang saat lawan offline');
  assert.ok(css.includes('.chat-wa-group-avatar{position:relative;'), 'wadah avatar harus relatif supaya titik menempel di sudutnya');
  // Gelembung mengetik di dalam daftar pesan: tiga titik beranimasi.
  assert.ok(appJs.includes('function syncChatTypingBubble(list)'), 'harus ada penyelarasan gelembung mengetik');
  assert.ok(appJs.includes("row.className = 'chat-row chat-typing-bubble-row';"), 'gelembung mengetik harus jadi baris pesan masuk');
  assert.ok(appJs.includes("bubble.className = 'chat-bubble chat-typing-bubble';"), 'gelembung mengetik harus memakai bubble pesan');
  const loadMessages = sliceBetween(appJs, 'async function loadChatMessages() {', '\nfunction buildChatMessageRow(');
  assert.ok(loadMessages.includes('renderChatTyping('), 'poll pesan harus memperbarui indikator mengetik');
  const renderMessages = extractFunction(appJs, 'renderChatMessages');
  assert.ok(renderMessages.includes('syncChatTypingBubble(list);'), 'render daftar harus menyertakan gelembung mengetik');
  const renderTyping = extractFunction(appJs, 'renderChatTyping');
  assert.ok(renderTyping.includes('syncChatTypingBubble();'), 'perubahan mengetik harus menyelaraskan gelembung tanpa menunggu pesan baru');
  assert.ok(css.includes('.chat-typing-bubble{display:inline-flex;'), 'gelembung mengetik harus punya gaya sendiri');
  assert.ok(css.includes('@keyframes chatTypingBounce'), 'titik gelembung harus beranimasi naik-turun');
});

test('Obrolan: nama Admin Utama biru di semua halaman, admin hijau, member putih', () => {
  assert.ok(appJs.includes("const CHAT_ROLE_NAME_COLORS = { mainAdmin: '#53bdeb', admin: '#3ee69a' };"), 'warna nama Admin Utama harus biru, bukan emas');
  assert.ok(appJs.includes('function chatRoleNameColor(user)'), 'harus ada pemeta warna nama menurut peran');
  const hero = extractFunction(appJs, 'renderChatHero');
  assert.ok(hero.includes('title.style.color = chatRoleNameColor(other);'), 'nama di hero chat private harus mengikuti warna peran');
  assert.ok(hero.includes("title.style.color = '';"), 'judul ruang grup dan pemilih ruang harus kembali ke warna biasa');
  const roomsFn = extractFunction(appJs, 'renderChatRooms');
  assert.ok(roomsFn.includes('name.style.color = chatRoleNameColor(item.with);'), 'nama di baris private harus mengikuti warna peran');
  assert.ok(roomsFn.includes('nameEl.style.color = chatRoleNameColor(lastMessage);'), 'nama pengirim di pratinjau harus mengikuti warna peran');
  assert.ok(roomsFn.includes('fillPreview(preview, room.lastMessage);'), 'pratinjau kartu grup harus memakai pratinjau berwarna');
  assert.ok(roomsFn.includes('fillPreview(preview, item.lastMessage);'), 'pratinjau baris private harus memakai pratinjau berwarna');
  assert.ok(serverJs.includes('role: sender.role, isMainAdmin: isMainAdmin(sender)'), 'ringkasan pesan terakhir harus membawa peran pengirim untuk pratinjau');
  assert.ok(css.includes('.rankbot-item.is-main-admin .rankbot-name{color:#53bdeb}'), 'nama di Rank Bot harus biru untuk Admin Utama');
  assert.ok(css.includes('.member-account-item.is-main-admin .member-account-identity-text strong{color:#53bdeb}'), 'nama di List Pengguna harus biru untuk Admin Utama');
  assert.ok(css.includes('.accountactivity-item.is-main-admin .accountactivity-name{color:#53bdeb}'), 'nama di Aktivitas Akun harus biru untuk Admin Utama');
  assert.ok(css.includes('.data-akun-card.is-main-admin .data-akun-identity strong{color:#53bdeb}'), 'nama di Data Akun harus biru untuk Admin Utama');
  assert.ok(appJs.includes("const ownNameColor = chatRoleNameColor(user);"), 'nama akun sendiri di dashboard harus mengikuti warna peran');
  assert.ok(appJs.includes("document.querySelector('#forgot-account-name').style.color = chatRoleNameColor(account);"), 'nama di pemilih akun lupa-sandi harus mengikuti warna peran');
  // Lencana peran tetap emas — yang biru hanya nama, bukan chip.
  assert.ok(css.includes('.chat-role-chip.is-main-admin{--chip-glow:#f5c542;'), 'lencana peran Admin Utama harus tetap emas');
});

test('Obrolan: tombol @ mengambang di pojok kanan bawah daftar, ala WhatsApp', () => {
  assert.match(css, /\.chat-messages-wrap\{[^}]*position:\s*relative/, 'pembungkus daftar harus jadi acuan posisi tombol mengambang');
  assert.match(css, /\.chat-mention-jump\{[^}]*position:\s*absolute;[^}]*right:\s*12px;[^}]*bottom:\s*12px/, 'tombol @ harus mengambang di pojok kanan bawah daftar');
  assert.ok(!html.includes('<div class="chat-hero-actions"><button id="chat-mention-jump"'), 'tombol @ tidak boleh lagi di bar atas hero');
  assert.ok(css.includes('.chat-mention-jump[hidden]{display:none!important}'), 'tombol @ yang tersembunyi harus benar-benar hilang');
});

test('Obrolan: bar atas bisa diciutkan supaya ruang daftar lebih luas, tersimpan per akun', () => {
  assert.ok(html.includes('<button id="chat-hero-toggle" class="chat-hero-toggle" type="button"'), 'bar atas harus punya tombol ciutkan');
  assert.ok(html.includes('aria-label="Ciutkan bar atas Obrolan"'), 'tombol ciutkan harus punya label yang jelas');
  assert.ok(css.includes('.chat-page.is-hero-collapsed .chat-hero-copy{display:none}'), 'bar atas yang diciutkan harus menyembunyikan judul dan deskripsi');
  assert.ok(css.includes('.chat-page.is-hero-collapsed .chat-hero-toggle svg{transform:rotate(180deg)}'), 'tombol ciutkan harus membalik arah saat bar atas tertutup');
  const apply = extractFunction(appJs, 'applyChatHeroCollapsed');
  assert.ok(apply.includes("classList.toggle('is-hero-collapsed'"), 'ciutkan harus mengaktifkan kelas bar tertutup di halaman Obrolan');
  assert.ok(apply.includes("setAttribute('aria-expanded'"), 'ciutkan harus memperbarui status tombol');
  const toggle = extractFunction(appJs, 'toggleChatHeroCollapsed');
  assert.ok(toggle.includes('saveChatHeroCollapsed(collapsed)'), 'ciutkan harus menyimpan pilihan');
  const key = extractFunction(appJs, 'chatHeroCollapsedStorageKey');
  assert.ok(key.includes('readsw-chat-hero-collapsed-'), 'pilihan bar atas harus tersimpan per akun');
  const loadMessages = sliceBetween(appJs, 'async function loadChatMessages() {', '\nfunction buildChatMessageRow(');
  assert.ok(loadMessages.includes('applyChatHeroCollapsed(loadChatHeroCollapsed())'), 'pilihan bar atas harus dipulihkan saat halaman dimuat');
  assert.ok(appJs.includes("document.querySelector('#chat-hero-toggle')?.addEventListener('click'"), 'tombol ciutkan harus terhubung ke aksi');
});

test('Obrolan: bar atas yang diciutkan jadi bar ramping — label Obrolan kiri, tombol panah lebar di kanan', () => {
  assert.ok(html.includes('<span class="chat-hero-collapsed-label">Obrolan</span>'), 'bar atas yang diciutkan harus punya label Obrolan');
  assert.ok(css.includes('.chat-hero-collapsed-label{display:none'), 'label bar ciut harus tersembunyi saat bar atas terbuka');
  assert.ok(css.includes('.chat-page.is-hero-collapsed .chat-hero-collapsed-label{display:block}'), 'label bar ciut harus tampil saat bar atas tertutup');
  assert.ok(css.includes('.chat-page.is-hero-collapsed .chat-hero{align-items:center}'), 'bar atas yang diciutkan harus jadi bar ramping sejajar tengah');
  assert.ok(css.includes('.chat-page.is-hero-collapsed .chat-hero-toggle{width:44px}'), 'tombol panah harus lebih lebar saat bar atas tertutup supaya pas, tidak kecil');
});

test('Obrolan: indikator mengetik menampilkan avatar + nama kecil, banyak orang digabung realtime', () => {
  const render = extractFunction(appJs, 'renderChatTyping');
  assert.ok(render.includes("avatars.className = 'chat-typing-avatars'"), 'indikator mengetik harus punya wadah avatar');
  assert.ok(render.includes("avatar.className = 'chat-typing-avatar'"), 'setiap orang yang mengetik harus tampil avatar kecilnya');
  assert.ok(render.includes('chatAvatarSrc(entry)'), 'avatar mengetik harus memakai sumber avatar yang sama dengan bubble pesan');
  assert.ok(render.includes("entries.slice(0, 3)"), 'avatar mengetik dibatasi tiga supaya bar tetap kecil');
  assert.ok(render.includes("`${names[0]}, ${names[1]} dan ${names.length - 2} lainnya sedang mengetik`"), 'tiga orang atau lebih harus disebut namanya, bukan cuma "beberapa orang"');
  assert.ok(render.includes('bar.replaceChildren(avatars,'), 'avatar, nama, dan titik harus dirender bersamaan tiap poll supaya realtime');
  assert.ok(css.includes('.chat-typing{display:flex;align-items:center;gap:6px'), 'indikator mengetik harus sebaris kecil di bawah daftar');
  assert.ok(css.includes('.chat-typing-avatar{width:18px;height:18px;border-radius:50%'), 'avatar mengetik harus kecil dan bulat');
  assert.ok(serverJs.includes('avatar: sanitizeAvatar(user.avatar),'), 'server harus menyimpan avatar orang yang mengetik lewat sanitizeAvatar');
  assert.ok(serverJs.includes('displayName, avatar, role, isMainAdmin'), 'server harus mengirim avatar lewat daftar mengetik');
});

test('Obrolan: semua pesan tersimpan rapi di data/Obrolan.json, bukan di store.json', () => {
  assert.ok(serverJs.includes("const CHAT_FILE = path.join(DATA_DIR, 'Obrolan.json');"), 'server harus memakai file Obrolan.json di folder data');
  assert.ok(serverJs.includes('let chatStore = { rooms: { public: { messages: [] }, admin: { messages: [] } }, private: {} };'), 'pesan chat harus dimuat ke memori dari Obrolan.json per ruang');
  assert.ok(serverJs.includes('function saveChatMessages()'), 'penyimpanan Obrolan.json harus berurutan lewat antrean');
  assert.ok(serverJs.includes('atomicWriteJson(CHAT_FILE, chatStore)'), 'pesan harus ditulis atomik ke Obrolan.json');
  assert.ok(serverJs.includes('roomMessages.push(message);'), 'pesan baru harus ditambahkan ke ruangnya di Obrolan.json');
  assert.ok(serverJs.includes('if (roomMessages.length > CHAT_MAX_MESSAGES) roomMessages.splice(0, roomMessages.length - CHAT_MAX_MESSAGES);'), 'tiap ruang dibatasi 200 pesan terakhir');
  assert.ok(serverJs.includes('const roomMessages = chatMessagesFor(user, room) || [];'), 'baca pesan harus dari ruang yang diminta');
  assert.ok(serverJs.includes('store.chatMessages'), 'migrasi harus membaca pesan lama dari store.chatMessages');
  assert.ok(serverJs.includes('delete store.chatMessages;'), 'field lama harus dibersihkan dari store.json setelah migrasi');
  assert.ok(!/next\.chatMessages\s*=/.test(serverJs), 'server tidak boleh lagi menulis pesan ke store.json');
});

test('Obrolan: Enter di keyboard HP dan desktop mengirim pesan, Shift+Enter baris baru', () => {
  assert.ok(html.includes('enterkeyhint="send"'), 'kolom ketik harus memberi tahu keyboard HP untuk menampilkan tombol Kirim');
  assert.ok(appJs.includes("if (event.key === 'Enter') {"), 'harus ada penanganan tombol Enter');
  assert.ok(appJs.includes('chatEnterWasShifted = event.shiftKey;'), 'Enter harus mencatat apakah Shift ikut ditekan');
  assert.ok(appJs.includes("if (!event.shiftKey) {\n      event.preventDefault();\n      void sendChatMessage();"), 'Enter tanpa Shift harus mengirim pesan');
  assert.ok(appJs.includes("event.inputType === 'insertLineBreak'"), 'keyboard HP yang tidak mengirim keydown Enter harus tetap bisa mengirim lewat baris baru');
  assert.ok(appJs.includes("input.value = input.value.slice(0, -1);"), 'baris baru dari Enter harus dibuang sebelum pesan dikirim');
  const send = extractFunction(appJs, 'sendChatMessage');
  assert.ok(send.indexOf("input.value = '';") < send.indexOf("await api('/api/chat/messages'"), 'kolom ketik harus dikosongkan sebelum menunggu server supaya Enter ganda tidak mengirim dua kali');
  assert.ok(send.includes('input.value = text;'), 'kirim yang gagal harus mengembalikan teks ke kolom ketik');
});

test('Obrolan: kirim, balas, emoji, dan mengetik terpasang di halaman', () => {
  const send = extractFunction(appJs, 'sendChatMessage');
  assert.ok(send.includes("api('/api/chat/messages', { method: 'POST'"), 'kirim harus POST ke /api/chat/messages');
  assert.ok(send.includes('const replyTo = chatReplyTo;'), 'kirim harus menangkap balasan sebelum kolom dikosongkan');
  assert.ok(send.includes('replyToId: replyTo.id'), 'kirim harus menyertakan balasan bila ada');
  assert.ok(send.includes("showToast(error.message || 'Pesan belum terkirim.')"), 'kirim gagal harus memberi tahu');
  const reply = extractFunction(appJs, 'setChatReply');
  assert.ok(reply.includes("document.querySelector('#chat-reply-bar')"), 'balasan harus menampilkan bar balasan');
  assert.ok(reply.includes("document.querySelector('#chat-reply-name')"), 'bar balasan harus menyebut nama yang dibalas');
  assert.ok(appJs.includes("document.querySelector('#chat-emoji-toggle')?.addEventListener('click'"), 'tombol emoji harus membuka panel emoji');
  assert.ok(appJs.includes('initChatEmojiPanel()'), 'panel emoji harus dibangun sekali');
  assert.ok(appJs.includes('CHAT_EMOJIS'), 'daftar emoji harus ada');
  assert.ok(appJs.includes("api('/api/chat/typing', { method: 'POST'"), 'indikator mengetik harus POST ke /api/chat/typing');
  assert.ok(appJs.includes('chatLastTypingSentAt'), 'indikator mengetik harus dibatasi supaya tidak spam');
  assert.ok(appJs.includes("renderChatTyping(Array.isArray(result.typing) ? result.typing : [])"), 'daftar yang sedang mengetik harus dirender dari poll');
  assert.ok(appJs.includes('sedang mengetik'), 'teks indikator mengetik harus ada');
  const row = extractFunction(appJs, 'buildChatMessageRow');
  assert.ok(row.includes('chat-bubble-text'), 'bubble harus punya teks pesan');
  assert.ok(row.includes('textContent = message.text'), 'teks pesan harus lewat textContent (aman dari HTML)');
  assert.ok(row.includes('chat-reply-quote'), 'bubble balasan harus menampilkan kutipan pesan yang dibalas');
  assert.ok(row.includes('↩ Balas'), 'setiap bubble harus punya tombol Balas');
});


test('Obrolan: menekan Balas tidak boleh menggulir daftar ke bawah', () => {
  const reply = extractFunction(appJs, 'setChatReply');
  assert.ok(reply.includes("document.querySelector('#chat-input')?.focus({ preventScroll: true })"), 'fokus kolom ketik saat membalas harus tanpa menggulir');
  assert.ok(reply.includes('previousScrollTop'), 'posisi scroll daftar harus disimpan sebelum bar Balas muncul');
  assert.ok(reply.includes('list.scrollTop = previousScrollTop'), 'posisi scroll daftar harus dikembalikan setelah fokus');
});

test('Obrolan: halaman full layar mengikuti layar yang terlihat walau keyboard HP terbuka', () => {
  assert.ok(appJs.includes('function fitChatPageToVisibleViewport()'), 'harus ada penyesuai tinggi halaman Obrolan ke layar yang terlihat');
  const fit = extractFunction(appJs, 'fitChatPageToVisibleViewport');
  assert.ok(fit.includes('window.visualViewport'), 'tinggi halaman harus mengikuti visualViewport');
  assert.ok(fit.includes("window.matchMedia('(max-width: 560px)')"), 'penyesuai hanya berlaku di HP');
  assert.ok(fit.includes('chatActiveRoom ? 0 : 104'), 'di dalam ruang tidak ada lagi yang dikurangi (topbar hilang, padding 0), di luar ruang tetap dikurangi topbar dan padding');
  assert.ok(fit.includes('visible - offset'), 'tinggi halaman harus mengikuti layar yang terlihat dikurangi offset');
  assert.ok(appJs.includes("window.visualViewport.addEventListener('resize'"), 'keyboard yang membuka/menutup harus memicu penyesuaian');
  assert.ok(appJs.includes('fitChatPageToVisibleViewport();'), 'pindah halaman harus menyesuaikan tinggi Obrolan');
  const openRoom = extractFunction(appJs, 'openChatRoom');
  assert.ok(openRoom.includes('fitChatPageToVisibleViewport();'), 'masuk ruang harus menyesuaikan tinggi ke layar penuh');
  const backPicker = extractFunction(appJs, 'showChatRooms');
  assert.ok(backPicker.includes('fitChatPageToVisibleViewport();'), 'kembali ke pemilih ruang harus menyesuaikan tinggi ke semula');
});

test('Obrolan: tinggi halaman diperbarui saat keyboard buka/tutup dan layar berubah', () => {
  assert.ok(appJs.includes("window.addEventListener('resize', () => fitChatPageToVisibleViewport());"), 'perubahan ukuran layar harus memicu penyesuaian tinggi Obrolan');
  assert.ok(appJs.includes("window.addEventListener('orientationchange', () => window.setTimeout(() => fitChatPageToVisibleViewport(), 250));"), 'putar layar harus memicu penyesuaian tinggi Obrolan');
  assert.ok(appJs.includes("addEventListener('blur', () => { void sendChatTyping(false); window.setTimeout(() => fitChatPageToVisibleViewport(), 250); })"), 'keyboard yang menutup harus memicu penyesuaian setelah animasinya selesai');
  assert.ok(appJs.includes("addEventListener('focus', () => { window.setTimeout(() => fitChatPageToVisibleViewport(), 250); })"), 'keyboard yang membuka harus memicu penyesuaian setelah animasinya selesai');
});

test('Obrolan: kembali ke tab langsung poll supaya typing tidak keburu hilang', () => {
  assert.ok(appJs.includes("document.addEventListener('visibilitychange'"), 'kembali ke tab harus memicu poll Obrolan');
  assert.ok(appJs.includes("if (document.visibilityState === 'visible' && currentUser) void loadChatMessages();"), 'poll saat kembali terlihat harus memuat pesan dan typing');
});

test('Obrolan: hapus pesan — sendiri boleh, orang lain hanya Admin Utama', () => {
  const row = appJs.slice(appJs.indexOf('function buildChatMessageRow'));
  assert.ok(row.includes("if (isOwn || currentUser?.isMainAdmin)"), 'tombol hapus hanya untuk pesan sendiri atau Admin Utama');
  assert.ok(row.includes("deleteButton.className = 'chat-delete-btn'"), 'tombol hapus harus ada di baris pesan');
  assert.ok(row.includes("await showConfirm({ title: 'Hapus pesan ini?'"), 'hapus pesan harus minta konfirmasi dulu');
  assert.ok(row.includes("api('/api/chat/messages/delete', { method: 'POST'"), 'hapus pesan harus POST ke /api/chat/messages/delete');
  // Body harus JSON.stringify: objek mentah diubah fetch jadi "[object Object]"
  // sehingga server menolaknya 400 dan pesan tidak terhapus di browser.
  assert.ok(row.includes('body: JSON.stringify({ id: message.id, room: chatActiveRoom })'), 'hapus harus mengirim body sebagai JSON beserta ruangnya, bukan objek mentah');
  assert.ok(row.includes("if (chatReplyTo?.id === message.id) setChatReply(null);"), 'balasan ke pesan yang dihapus harus dibersihkan');
  assert.ok(css.includes('.chat-bubble-actions{display:flex;align-items:center;gap:2px}'), 'tombol Balas dan Hapus harus sebaris di kanan meta');
  assert.ok(css.includes('.chat-delete-btn{'), 'tombol hapus harus punya gaya sendiri');
  // RONDE 36: tombol Balas/Hapus harus selalu terlihat — tidak boleh sembunyi
  // lalu muncul hanya saat bubble diketuk (bug laporan Wily 28 Nov 2026).
  assert.ok(!css.includes('.chat-bubble-actions{opacity:0'), 'tombol Balas dan Hapus tidak boleh disembunyikan dengan opacity 0');
  assert.ok(!css.includes('is-actions-open'), 'CSS tidak boleh lagi memakai kelas is-actions-open');
  assert.ok(!appJs.includes('is-actions-open'), 'klik bubble tidak boleh lagi menyembunyikan/menampilkan tombol Balas dan Hapus');
});

test('Obrolan: edit pesan — hanya pemilik, realtime, ada label diedit', () => {
  const row = appJs.slice(appJs.indexOf('function buildChatMessageRow'));
  // Tombol Edit hanya di pesan sendiri, sejajar Balas/Hapus.
  assert.ok(row.includes("editButton.className = 'chat-edit-btn'"), 'tombol edit harus ada di baris pesan');
  assert.ok(row.includes("textContent = '✏️ Edit'"), 'tombol edit harus berlabel Edit');
  assert.ok(row.includes("if (isOwn) {\n    const editButton"), 'tombol edit hanya untuk pesan sendiri, bukan untuk Admin Utama');
  assert.ok(appJs.includes("await api('/api/chat/messages/edit', { method: 'POST'"), 'simpan edit harus POST ke /api/chat/messages/edit');
  // Body harus JSON.stringify: objek mentah diubah fetch jadi "[object Object]"
  // sehingga server menolaknya 400 — pola yang sama sempat merusak tombol Hapus.
  assert.ok(appJs.includes('body: JSON.stringify({ id: message.id, text: next, room: chatActiveRoom })'), 'edit harus mengirim body sebagai JSON beserta ruangnya, bukan objek mentah');
  assert.ok(row.includes("textarea.className = 'chat-edit-textarea'"), 'edit harus membuka textarea di dalam bubble');
  assert.ok(row.includes("saveButton.textContent = 'Simpan'"), 'editor harus punya tombol Simpan');
  assert.ok(row.includes("cancelButton.textContent = 'Batal'"), 'editor harus punya tombol Batal');
  assert.ok(row.includes("event.key === 'Enter' && !event.shiftKey"), 'Enter harus menyimpan edit');
  assert.ok(row.includes("event.key === 'Escape'"), 'Esc harus membatalkan edit');
  assert.ok(row.includes("edited.className = 'chat-edited'"), 'pesan yang diedit harus punya label');
  assert.ok(row.includes("textContent = '(diedit)'"), 'label edit harus bertuliskan (diedit)');
  assert.ok(row.includes('if (message.edited)'), 'label hanya muncul di pesan yang pernah diedit');
  // CSS tombol edit + editor + label.
  assert.ok(css.includes('.chat-edit-btn{'), 'tombol edit harus punya gaya sendiri');
  assert.ok(css.includes('.chat-edit-textarea{'), 'textarea edit harus punya gaya sendiri');
  assert.ok(css.includes('.chat-edited{'), 'label diedit harus punya gaya sendiri');
  // Tanda daftar harus berubah saat pesan diedit supaya poll merender ulang
  // realtime di semua layar tanpa menunggu pesan baru.
  const signature = extractFunction(appJs, 'chatMessagesSignature');
  assert.ok(signature.includes('message.text'), 'tanda daftar harus menghitung isi teks tiap pesan');
  assert.ok(signature.includes('message.editedAt'), 'tanda daftar harus menghitung penanda edit tiap pesan');
  const { chatMessagesSignature } = new Function(`var currentUser = null;\n${signature}; return { chatMessagesSignature };`)();
  const before = [{ id: '1', userId: 'u1', avatar: 'avatar-01', displayName: 'A', text: 'Halo', createdAt: '2026-11-20T10:00:00.000Z' }];
  const after = [{ id: '1', userId: 'u1', avatar: 'avatar-01', displayName: 'A', text: 'Halo semua', edited: true, editedAt: '2026-11-20T10:05:00.000Z', createdAt: '2026-11-20T10:00:00.000Z' }];
  assert.notEqual(chatMessagesSignature(before), chatMessagesSignature(after), 'edit pesan harus mengubah tanda supaya daftar dirender ulang realtime');
  assert.equal(chatMessagesSignature(before), chatMessagesSignature(before), 'tanda harus stabil bila tidak ada perubahan');
  assert.equal(chatMessagesSignature([]), ':0:none', 'daftar kosong harus tetap punya tanda sendiri');
  // Server: hanya pemilik yang boleh edit (Admin Utama pun tidak).
  const edit = sliceBetween(serverJs, "if (route === 'POST /api/chat/messages/edit') {", "if (route === 'POST /api/chat/typing') {");
  assert.ok(edit.includes("if (target.userId !== user.id) return sendError(res, 403,"), 'edit pesan orang lain harus ditolak 403');
  assert.ok(edit.includes("if (!text) return sendError(res, 400, 'Tulis pesan dulu.');"), 'edit kosong harus ditolak');
  assert.ok(edit.includes("if (text.length > 1000) return sendError(res, 400, 'Pesan maksimal 1000 karakter.');"), 'edit di atas 1000 karakter harus ditolak');
  assert.ok(edit.includes('target.edited = true;'), 'edit harus menandai pesan sudah diedit');
  assert.ok(edit.includes('target.editedAt = new Date().toISOString();'), 'edit harus menyimpan waktu edit');
  assert.ok(edit.includes('await saveChatMessages();'), 'edit harus tersimpan ke Obrolan.json');
  // Saat sedang mengedit, poll tidak boleh merender ulang daftar.
  const load = sliceBetween(appJs, 'async function loadChatMessages() {', '\nfunction buildChatMessageRow(');
  assert.ok(load.includes('if (!chatEditingId) {'), 'poll harus menahan render ulang saat sedang mengedit');
});

test('Obrolan: reaksi pesan ala WA — long-press/contextmenu, chip, toggle, realtime', () => {
  // Picker reaksi cepat ala WA + tombol + untuk emoji lain.
  assert.ok(appJs.includes("const CHAT_REACTION_QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'];"), 'picker reaksi harus punya baris cepat ala WA');
  assert.ok(html.includes('<div id="chat-reaction-picker" class="chat-reaction-picker" hidden></div>'), 'halaman harus punya wadah picker reaksi');
  assert.ok(html.includes('<div id="chat-reaction-who" class="chat-reaction-who" hidden></div>'), 'halaman harus punya popover nama pereaksi');
  const open = extractFunction(appJs, 'openChatReactionPicker');
  assert.ok(open.includes('CHAT_REACTION_QUICK'), 'picker harus dibangun dari daftar reaksi cepat');
  assert.ok(open.includes("moreButton.textContent = '+'"), 'picker harus punya tombol + untuk emoji lain');
  assert.ok(open.includes('CHAT_EMOJIS'), 'tombol + harus membuka semua emoji');
  assert.ok(open.includes('positionChatReactionPicker(bubble)'), 'picker harus diposisikan di dekat bubble yang ditekan');
  assert.ok(open.includes("chatReactionPickerOpenedAt = Date.now();"), 'waktu buka picker harus dicatat supaya klik susulan long-press tidak langsung menutupnya');
  // Long-press ~500ms di bubble + klik kanan desktop membuka picker yang sama.
  const row = extractFunction(appJs, 'buildChatMessageRow');
  assert.ok(row.includes("window.setTimeout(() => { reactionPressTimer = null; openChatReactionPicker(message, bubble); }, 500);"), 'long-press 500ms harus membuka picker reaksi');
  assert.ok(row.includes("Math.abs(event.clientX - reactionPressX) > 10"), 'geser jari (scroll) harus membatalkan long-press');
  assert.ok(row.includes("bubble.addEventListener('contextmenu'"), 'klik kanan harus membuka picker reaksi');
  assert.ok(row.includes("event.preventDefault();"), 'klik kanan tidak boleh memunculkan menu browser');
  assert.ok(row.includes("!event.target.closest('button, a, textarea, input, .chat-avatar, .chat-reaction-chip')"), 'long-press harus diabaikan bila targetnya tombol/link/textarea/avatar/chip');
  assert.ok(row.includes('if (chatEditingId === message.id) return;'), 'long-press harus diabaikan saat pesan sedang diedit');
  // Chip reaksi di bawah bubble: kelompok per emoji + jumlah, milik sendiri ditandai.
  assert.ok(row.includes("groupChatReactions(message.reactions, currentUser?.id)"), 'baris harus mengelompokkan reaksi per emoji');
  assert.ok(row.includes("reactions.className = 'chat-reactions'"), 'reaksi harus tampil di bawah bubble');
  assert.ok(row.includes("chip.className = `chat-reaction-chip${group.mine ? ' is-own' : ''}`"), 'chip reaksi sendiri harus ditandai');
  assert.ok(row.includes("count.className = 'chat-reaction-count'"), 'chip harus menampilkan jumlah bila lebih dari satu');
  assert.ok(row.includes('toggleChatReactionWho(message, group, chip)'), 'ketuk chip harus menampilkan siapa yang bereaksi');
  // Fungsi murni pengelompokan: satu reaksi per orang, ganti emoji, hitung jumlah.
  const group = extractFunction(appJs, 'groupChatReactions');
  const { groupChatReactions } = new Function(`${group}; return { groupChatReactions };`)();
  assert.deepEqual(groupChatReactions([], 'me'), [], 'tanpa reaksi tidak ada kelompok');
  assert.deepEqual(
    groupChatReactions([{ userId: 'a', displayName: 'A', emoji: '👍' }, { userId: 'b', displayName: 'B', emoji: '👍' }, { userId: 'me', displayName: 'Saya', emoji: '❤️' }], 'me'),
    [{ emoji: '👍', count: 2, mine: false, names: ['A', 'B'] }, { emoji: '❤️', count: 1, mine: true, names: ['Saya'] }],
    'reaksi harus dikelompokkan per emoji dengan jumlah dan penanda milik sendiri',
  );
  assert.deepEqual(groupChatReactions([{ userId: 'a', emoji: '👍' }, { userId: 'a', emoji: '❤️' }], 'me').map((g) => g.emoji), ['👍', '❤️'], 'dua entri satu orang tetap dua kelompok (server yang menjamin satu per orang)');
  // Kirim reaksi: POST toggle, lalu muat ulang supaya tampil realtime.
  const send = extractFunction(appJs, 'sendChatReaction');
  assert.ok(send.includes("api('/api/chat/messages/react', { method: 'POST'"), 'reaksi harus POST ke /api/chat/messages/react');
  assert.ok(send.includes('body: JSON.stringify({ id: message.id, room: chatActiveRoom,'), 'reaksi harus mengirim id pesan dan ruangnya');
  assert.ok(send.includes('closeChatReactionPicker();'), 'memilih emoji harus menutup picker');
  assert.ok(send.includes('await loadChatMessages();'), 'reaksi harus dimuat ulang supaya tampil');
  // Tanda daftar harus ikut reaksi supaya poll merender ulang realtime saat
  // orang lain bereaksi — kalau tidak, reaksinya baru tampil setelah ada pesan baru.
  const signature = extractFunction(appJs, 'chatMessagesSignature');
  assert.ok(signature.includes('message.reactions'), 'tanda daftar harus menghitung reaksi tiap pesan');
  const { chatMessagesSignature } = new Function(`var currentUser = null;\n${signature}; return { chatMessagesSignature };`)();
  const before = [{ id: '1', userId: 'u1', avatar: 'avatar-01', displayName: 'A', text: 'Halo', createdAt: '2026-11-20T10:00:00.000Z' }];
  const after = [{ id: '1', userId: 'u1', avatar: 'avatar-01', displayName: 'A', text: 'Halo', reactions: [{ userId: 'u2', emoji: '👍' }], createdAt: '2026-11-20T10:00:00.000Z' }];
  assert.notEqual(chatMessagesSignature(before), chatMessagesSignature(after), 'reaksi orang lain harus mengubah tanda supaya daftar dirender ulang realtime');
  assert.equal(chatMessagesSignature(before), chatMessagesSignature(before), 'tanda harus stabil bila tidak ada perubahan');
  assert.equal(chatMessagesSignature([]), ':0:none', 'daftar kosong harus tetap punya tanda sendiri');
  // Server: endpoint toggle dengan validasi ruang + satu emoji.
  const react = sliceBetween(serverJs, "if (route === 'POST /api/chat/messages/react') {", "if (route === 'POST /api/chat/typing') {");
  assert.ok(react.includes("if (!chatCanAccessRoom(user, room)) return sendError(res, 403, chatRoomAccessError(room));"), 'reaksi di ruang terkunci harus ditolak');
  assert.ok(react.includes("return sendError(res, 404, 'Pesan tidak ditemukan.');"), 'reaksi ke pesan yang tidak ada harus 404');
  assert.ok(react.includes("if (graphemes.length !== 1 || !/\\p{Extended_Pictographic}/u.test(graphemes[0]))"), 'reaksi harus satu emoji, bukan teks');
  assert.ok(react.includes("target.reactions = target.reactions.filter((item) => item.userId !== user.id);"), 'emoji sama diketuk lagi harus membatalkan reaksi');
  assert.ok(react.includes('mine.emoji = emoji;'), 'emoji lain harus mengganti reaksi lama');
  assert.ok(react.includes("target.reactions.push({ userId: user.id, username: user.username, displayName: user.displayName || user.username, emoji, createdAt: new Date().toISOString() });"), 'reaksi baru harus menyimpan siapa yang bereaksi');
  assert.ok(react.includes('await saveChatMessages();'), 'reaksi harus tersimpan ke Obrolan.json');
  // CSS picker + chip + popover nama, termasuk aturan [hidden].
  assert.ok(css.includes('.chat-reactions{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}'), 'chip reaksi harus sebaris di bawah bubble');
  assert.ok(css.includes('.chat-reaction-chip.is-own{'), 'reaksi sendiri harus punya gaya sendiri');
  assert.ok(css.includes('.chat-reaction-picker{position:fixed;'), 'picker reaksi harus mengambang di dekat bubble');
  assert.ok(css.includes('.chat-reaction-picker[hidden],.chat-reaction-who[hidden]{display:none!important}'), 'picker/popover yang tersembunyi harus benar-benar hilang');
  assert.ok(css.includes('.chat-reaction-more{display:grid;grid-template-columns:repeat(8,1fr);'), 'emoji tambahan harus tampil sebagai grid');
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.chat-reaction-picker\{max-width:calc\(100vw - 16px\)/, 'picker reaksi HP harus muat selebar layar');
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.chat-reaction-more\{grid-template-columns:repeat\(6,1fr\)/, 'grid emoji tambahan HP harus 6 kolom seperti panel emoji');
  // Picker menutup saat ketuk di luar / Esc / render ulang, tapi klik yang
  // mengikuti long-press tidak boleh langsung menutupnya.
  assert.ok(appJs.includes("if (Date.now() - chatReactionPickerOpenedAt < 700) return;"), 'klik susulan long-press harus diabaikan sebentar');
  assert.ok(appJs.includes("if (event.target.closest?.('#chat-reaction-picker, #chat-reaction-who')) return;"), 'ketuk di dalam picker/popover tidak boleh menutupnya');
  const render = extractFunction(appJs, 'renderChatMessages');
  assert.ok(render.includes('closeChatReactionPicker();'), 'render ulang harus menutup picker reaksi');
  assert.ok(render.includes('closeChatReactionWho();'), 'render ulang harus menutup popover nama');
});

test('Obrolan: tampilan chat luas ala WA saat masuk ruang', () => {
  // Kelas is-in-room dipasang saat ruang dibuka, dilepas di pemilih ruang.
  const open = extractFunction(appJs, 'openChatRoom');
  assert.ok(open.includes("document.querySelector('#chat')?.classList.add('is-in-room');"), 'membuka ruang harus menandai halaman chat luas');
  const picker = extractFunction(appJs, 'showChatRooms');
  assert.ok(picker.includes("document.querySelector('#chat')?.classList.remove('is-in-room');"), 'kembali ke pemilih ruang harus melepas tampilan luas');
  // Desktop: halaman memakai lebar penuh (meniadakan padding content-wrap)
  // dan setinggi layar supaya daftar pesan tidak terjepit.
  assert.match(css, /\.chat-page\.is-in-room\{[^}]*margin-left:calc\(-1 \* clamp\(22px,3\.2vw,48px\)\)/, 'halaman chat di ruang harus memakai lebar penuh content-wrap di desktop');
  assert.match(css, /\.chat-page\.is-in-room\{[^}]*height:calc\(100dvh - 126px\)/, 'halaman chat di ruang harus setinggi layar dikurangi topbar dan padding di desktop');
  assert.match(css, /\.chat-page\.is-in-room \.chat-messages-wrap\{[^}]*flex:\s*1 1 auto;[^}]*min-height:\s*0/, 'pembungkus daftar pesan di ruang harus mengisi sisa tinggi halaman');
  assert.match(css, /\.chat-page\.is-in-room \.chat-row\{[^}]*max-width:\s*100%/, 'baris pesan di ruang harus boleh selebar halaman');
  // HP: layar penuh ala WA di dalam ruang — topbar aplikasi hilang (tinggal
  // header ruang), padding content-wrap dihapus, halaman setinggi layar.
  // Aturan tetap di dalam blok media chat yang sudah ada (bukan blok baru).
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.chat-page\.is-in-room\{[^}]*height:100dvh/, 'halaman chat HP di ruang harus setinggi layar penuh');
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?body\.chat-room-open \.topbar\{display:none\}/, 'topbar aplikasi harus hilang di dalam ruang HP');
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?body\.chat-room-open \.content-wrap\{padding:0\}/, 'padding content-wrap harus dihapus di dalam ruang HP');
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?body\.chat-room-open \.chat-page\.is-in-room\{margin-left:0;margin-right:0\}/, 'margin negatif harus dibatalkan di dalam ruang HP supaya tidak overflow');
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.chat-page\.is-in-room \.chat-bubble\{max-width:85%\}/, 'bubble di ruang HP harus boleh lebih lebar');
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.chat-page\.is-in-room \.chat-note\{display:none\}/, 'catatan di bawah kolom ketik harus hilang di dalam ruang HP supaya kolom ketik menempel di bawah');
  // Kelas layar penuh disinkronkan di setiap perubahan ruang/halaman.
  const sync = extractFunction(appJs, 'syncChatRoomFullscreen');
  assert.ok(sync.includes("document.body.classList.toggle('chat-room-open'"), 'kelas layar penuh harus dipasang/dilepas di body');
  assert.ok(sync.includes('Boolean(chatActiveRoom)'), 'kelas layar penuh hanya saat ada ruang aktif');
  assert.ok(open.includes('syncChatRoomFullscreen();'), 'membuka ruang harus menyinkronkan layar penuh');
  assert.ok(picker.includes('syncChatRoomFullscreen();'), 'kembali ke pemilih ruang harus melepas layar penuh');
  // Pemilih ruang tidak ikut luas: aturan is-in-room tidak menyentuh #chat-rooms.
  assert.ok(!css.includes('.chat-page.is-in-room .chat-rooms'), 'tampilan luas tidak boleh mengubah pemilih ruang');
  // Kolom ketik tetap menempel di bawah layar di dalam ruang.
  assert.match(css, /\.chat-composer\{[^}]*position:\s*sticky;bottom:\s*0/, 'kolom ketik harus tetap menempel di bawah');
});

test('Info Update: kategori Bug dan Fitur Error terdaftar dengan warna sendiri', () => {
  assert.ok(appJs.includes("bug: 'Bug'"), 'kategori Bug harus terdaftar di peta label Info Update');
  assert.ok(appJs.includes("'fitur-error': 'Fitur Error'"), 'kategori Fitur Error harus terdaftar di peta label Info Update');
  assert.ok(css.includes('.info-update-item[data-tag="bug"]'), 'kategori Bug harus punya warna poster/tag sendiri');
  assert.ok(css.includes('.info-update-item[data-tag="fitur-error"]'), 'kategori Fitur Error harus punya warna poster/tag sendiri');
});

function fixtureUser(username, email, role, password) {
  const salt = randomBytes(16).toString('hex');
  const passwordHash = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex');
  return { id: randomUUID(), username, email, displayName: username, avatar: 'avatar-01', role, salt, passwordHash, verified: true, createdAt: new Date().toISOString() };
}

async function unusedPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function jsonRequest(base, route, { method = 'GET', body, cookie } = {}) {
  const headers = { Origin: base, Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(`${base}${route}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(5000),
  });
  const payload = await response.json();
  return { status: response.status, payload, cookie: response.headers.get('set-cookie')?.split(';')[0] || null };
}

test('server Obrolan: kirim + baca + balas + mengetik + batas, hanya untuk yang login', { timeout: 60_000 }, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'readsw-chat-test-'));
  const root = path.join(temp, 'project');
  const dataDir = path.join(root, 'runtime-data');
  const adminPassword = 'FixtureAdmin-Only-Password!';
  const memberPassword = 'FixtureMember-Only-Password!';
  let child;
  try {
    await mkdir(root, { recursive: true });
    await cp(path.join(sourceRoot, 'server'), path.join(root, 'server'), { recursive: true });
    await cp(path.join(sourceRoot, 'public'), path.join(root, 'public'), { recursive: true });
    await cp(path.join(sourceRoot, 'package.json'), path.join(root, 'package.json'));
    await symlink(path.join(sourceRoot, 'node_modules'), path.join(root, 'node_modules'), 'dir');
    await mkdir(dataDir, { recursive: true });
    const admin = fixtureUser('fixtureadmin', 'fixtureadmin@example.test', 'admin', adminPassword);
    const member = fixtureUser('fixturemember', 'fixturemember@example.test', 'member', memberPassword);
    const migratedMessage = {
      id: randomUUID(), userId: member.id, username: 'fixturemember', displayName: 'fixturemember',
      avatar: 'avatar-01', role: 'member', isMainAdmin: false, text: 'Pesan lama dari migrasi',
      replyTo: null, createdAt: '2026-11-20T10:00:00.000Z',
    };
    await writeFile(path.join(dataDir, 'store.json'), JSON.stringify({
      users: [admin, member], pendingRegistrations: [], bots: [], sessions: [], pairingLogs: [], loginHistory: [],
      chatMessages: [migratedMessage],
    }));
    const port = await unusedPort();
    const base = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, [path.join(root, 'server/index.js')], {
      cwd: root,
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), PANEL_DATA_DIR: 'runtime-data', SESSION_SECRET: randomBytes(48).toString('base64url'), NODE_ENV: 'test', BOOTSTRAP_ADMIN_USERNAME: 'fixtureadmin' },
      stdio: 'ignore',
    });
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (child.exitCode !== null) throw new Error(`fixture server exited with code ${child.exitCode}`);
      try {
        const response = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(500) });
        if (response.ok) { ready = true; break; }
      } catch { /* Wait briefly for local fixture startup. */ }
      await wait(100);
    }
    assert.equal(ready, true, 'isolated fixture server should start');

    const noAuth = await jsonRequest(base, '/api/chat/messages');
    assert.equal(noAuth.status, 401, 'baca Obrolan tanpa login harus 401');
    const noAuthSend = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'halo' } });
    assert.equal(noAuthSend.status, 401, 'kirim Obrolan tanpa login harus 401');

    const adminLogin = await jsonRequest(base, '/api/auth/login', { method: 'POST', body: { identifier: 'fixtureadmin', password: adminPassword } });
    const memberLogin = await jsonRequest(base, '/api/auth/login', { method: 'POST', body: { identifier: 'fixturemember', password: memberPassword } });
    assert.equal(adminLogin.status, 200);
    assert.equal(memberLogin.status, 200);
    const adminCookie = adminLogin.cookie;
    const memberCookie = memberLogin.cookie;

    const empty = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: memberCookie });
    assert.equal(empty.status, 200);
    assert.equal(empty.payload.messages.length, 1, 'pesan lama dari store.json harus ikut pindah ke Obrolan.json');
    assert.equal(empty.payload.messages[0].text, 'Pesan lama dari migrasi');
    const chatFile = JSON.parse(await readFile(path.join(dataDir, 'Obrolan.json'), 'utf8'));
    assert.equal(chatFile.rooms.public.messages.length, 1, 'Obrolan.json harus berisi pesan hasil migrasi di ruang public');
    assert.equal(chatFile.rooms.public.messages[0].text, 'Pesan lama dari migrasi');
    assert.deepEqual(chatFile.rooms.admin.messages, [], 'ruang admin harus kosong setelah migrasi');
    const storeAfterStart = JSON.parse(await readFile(path.join(dataDir, 'store.json'), 'utf8'));
    assert.equal(storeAfterStart.chatMessages, undefined, 'field chatMessages lama harus dibersihkan dari store.json');

    const sendEmpty = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: '   ' }, cookie: memberCookie });
    assert.equal(sendEmpty.status, 400, 'pesan kosong harus ditolak');
    const sendLong = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'x'.repeat(1001) }, cookie: memberCookie });
    assert.equal(sendLong.status, 400, 'pesan di atas 1000 karakter harus ditolak');
    const sendBadReply = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'halo', replyToId: 'tidak-ada' }, cookie: memberCookie });
    assert.equal(sendBadReply.status, 400, 'balasan ke pesan yang tidak ada harus ditolak');

    const sent = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'Halo semua 👋' }, cookie: memberCookie });
    assert.equal(sent.status, 200, 'member harus bisa mengirim pesan');
    assert.equal(sent.payload.message.text, 'Halo semua 👋', 'emoji harus tersimpan sebagai teks');
    assert.equal(sent.payload.message.displayName, 'fixturemember');
    assert.equal(sent.payload.message.role, 'member');
    assert.equal(sent.payload.message.isMainAdmin, false);
    assert.equal(sent.payload.message.replyTo, null);
    assert.ok(sent.payload.message.id, 'pesan harus punya id');
    assert.ok(sent.payload.message.createdAt, 'pesan harus punya waktu');

    const seenByAdmin = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: adminCookie });
    assert.equal(seenByAdmin.payload.messages.length, 2, 'admin harus melihat pesan migrasi dan pesan member');
    assert.equal(seenByAdmin.payload.messages[1].text, 'Halo semua 👋');

    await wait(1100);
    const reply = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'Halo juga!', replyToId: sent.payload.message.id }, cookie: adminCookie });
    assert.equal(reply.status, 200, 'admin harus bisa membalas pesan member');
    assert.equal(reply.payload.message.replyTo.id, sent.payload.message.id, 'balasan harus menunjuk pesan asli');
    assert.equal(reply.payload.message.replyTo.displayName, 'fixturemember', 'balasan harus menyimpan nama pengirim asli');
    assert.equal(reply.payload.message.replyTo.text, 'Halo semua 👋', 'balasan harus menyimpan teks asli');
    assert.equal(reply.payload.message.replyTo.role, 'member', 'kutipan harus menyimpan peran pengirim asli supaya warnanya pas');
    assert.equal(reply.payload.message.replyTo.isMainAdmin, false, 'kutipan harus menyimpan status admin utama pengirim asli');

    const tooFast = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'terlalu cepat' }, cookie: adminCookie });
    assert.equal(tooFast.status, 429, 'kirim dua kali dalam 1 detik harus ditolak supaya tidak spam');
    await wait(1100);
    const afterWait = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'sudah boleh lagi' }, cookie: adminCookie });
    assert.equal(afterWait.status, 200, 'kirim setelah jeda harus boleh');

    const typingOn = await jsonRequest(base, '/api/chat/typing', { method: 'POST', body: { typing: true }, cookie: memberCookie });
    assert.equal(typingOn.status, 200);
    const typingSeen = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: adminCookie });
    assert.equal(typingSeen.payload.typing.length, 1, 'admin harus melihat member sedang mengetik');
    assert.equal(typingSeen.payload.typing[0].username, 'fixturemember');
    const typingSelf = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: memberCookie });
    assert.equal(typingSelf.payload.typing.length, 0, 'pengetik tidak melihat dirinya sendiri sedang mengetik');
    const typingOff = await jsonRequest(base, '/api/chat/typing', { method: 'POST', body: { typing: false }, cookie: memberCookie });
    assert.equal(typingOff.status, 200);
    const typingGone = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: adminCookie });
    assert.equal(typingGone.payload.typing.length, 0, 'berhenti mengetik harus menghilangkan indikator');

    // Regresi: jendela typing 12 detik — satu poll penerima yang terlewat
    // (6 detik tanpa poll) tidak boleh menghilangkan indikator; setelah
    // 12 detik berlalu indikator harus hilang sendiri.
    const typingAgain = await jsonRequest(base, '/api/chat/typing', { method: 'POST', body: { typing: true }, cookie: memberCookie });
    assert.equal(typingAgain.status, 200);
    await wait(6000);
    const typingAfterMissedPoll = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: adminCookie });
    assert.equal(typingAfterMissedPoll.payload.typing.length, 1, 'typing harus tetap terlihat setelah satu poll terlewat (6 detik)');
    await wait(7000);
    const typingExpired = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: adminCookie });
    assert.equal(typingExpired.payload.typing.length, 0, 'typing harus hilang setelah jendela 12 detik berlalu');

    // Tanpa batas durasi: mengetik terus (POST tiap 2 detik) harus membuat
    // indikator tetap tampil realtime walau sudah lewat 10 detik sejak mulai —
    // tiap ketikan memperbarui jendela 12 detiknya.
    for (let i = 0; i < 6; i += 1) {
      const keepTyping = await jsonRequest(base, '/api/chat/typing', { method: 'POST', body: { typing: true }, cookie: memberCookie });
      assert.equal(keepTyping.status, 200);
      await wait(2000);
    }
    const typingStillThere = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: adminCookie });
    assert.equal(typingStillThere.payload.typing.length, 1, 'typing harus tetap tampil walau mengetik lebih dari 10 detik');

    // Avatar realtime: pesan lama harus ikut ganti foto saat pengirimnya
    // ganti avatar di Profil akun — foto tidak boleh beku di avatar lama.
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const memberUpload = await fetch(`${base}/api/me/avatar`, { method: 'POST', body: png, headers: { Cookie: memberCookie, 'Content-Type': 'image/png' }, signal: AbortSignal.timeout(5000) });
    assert.equal(memberUpload.status, 200, 'member harus bisa mengunggah foto profilnya sendiri');
    const afterAvatarChange = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: adminCookie });
    const memberMessages = afterAvatarChange.payload.messages.filter((item) => item.userId === member.id);
    assert.ok(memberMessages.length > 0, 'harus ada pesan member untuk diperiksa avatarnya');
    assert.ok(memberMessages.every((item) => item.avatar === 'uploaded'), 'semua pesan lama member harus memakai foto barunya, bukan avatar lama');
    const adminMessages = afterAvatarChange.payload.messages.filter((item) => item.userId === admin.id);
    assert.ok(adminMessages.every((item) => item.avatar === 'avatar-01'), 'pesan admin yang tidak ganti avatar harus tetap memakai avatarnya sendiri');

    // Hapus pesan: pemilik boleh hapus pesannya sendiri, member tidak boleh
    // hapus pesan orang lain, Admin Utama boleh hapus pesan siapa pun.
    const deleteOwn = await jsonRequest(base, '/api/chat/messages/delete', { method: 'POST', body: { id: sent.payload.message.id }, cookie: memberCookie });
    assert.equal(deleteOwn.status, 200, 'member harus bisa menghapus pesannya sendiri');
    const deleteOther = await jsonRequest(base, '/api/chat/messages/delete', { method: 'POST', body: { id: afterWait.payload.message.id }, cookie: memberCookie });
    assert.equal(deleteOther.status, 403, 'member tidak boleh menghapus pesan admin');
    const deleteByMainAdmin = await jsonRequest(base, '/api/chat/messages/delete', { method: 'POST', body: { id: empty.payload.messages[0].id }, cookie: adminCookie });
    assert.equal(deleteByMainAdmin.status, 200, 'Admin Utama harus bisa menghapus pesan member');
    const deleteMissing = await jsonRequest(base, '/api/chat/messages/delete', { method: 'POST', body: { id: 'tidak-ada' }, cookie: adminCookie });
    assert.equal(deleteMissing.status, 404, 'hapus pesan yang tidak ada harus 404');
    const deleteNoAuth = await jsonRequest(base, '/api/chat/messages/delete', { method: 'POST', body: { id: afterWait.payload.message.id } });
    assert.equal(deleteNoAuth.status, 401, 'hapus pesan tanpa login harus 401');
    const afterDelete = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: adminCookie });
    assert.equal(afterDelete.payload.messages.length, 2, 'dua pesan yang dihapus harus hilang dari daftar');
    assert.equal(afterDelete.payload.messages[0].text, 'Halo juga!', 'balasan yang mengutip pesan terhapus harus tetap ada');

    // Edit pesan: hanya pemilik yang boleh — Admin Utama pun tidak boleh
    // mengedit pesan orang lain (beda dengan hapus); edit tampil realtime
    // di layar akun lain lewat GET berikutnya.
    const toEdit = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'Pesan untuk diedit' }, cookie: memberCookie });
    assert.equal(toEdit.status, 200, 'member harus bisa mengirim pesan untuk diedit');
    const editNoAuth = await jsonRequest(base, '/api/chat/messages/edit', { method: 'POST', body: { id: toEdit.payload.message.id, text: 'x' } });
    assert.equal(editNoAuth.status, 401, 'edit pesan tanpa login harus 401');
    const editMissing = await jsonRequest(base, '/api/chat/messages/edit', { method: 'POST', body: { id: 'tidak-ada', text: 'x' }, cookie: memberCookie });
    assert.equal(editMissing.status, 404, 'edit pesan yang tidak ada harus 404');
    const editOtherByMember = await jsonRequest(base, '/api/chat/messages/edit', { method: 'POST', body: { id: afterWait.payload.message.id, text: 'diubah member' }, cookie: memberCookie });
    assert.equal(editOtherByMember.status, 403, 'member tidak boleh mengedit pesan admin');
    const editOtherByAdmin = await jsonRequest(base, '/api/chat/messages/edit', { method: 'POST', body: { id: toEdit.payload.message.id, text: 'diubah admin' }, cookie: adminCookie });
    assert.equal(editOtherByAdmin.status, 403, 'Admin Utama tidak boleh mengedit pesan member');
    const editEmpty = await jsonRequest(base, '/api/chat/messages/edit', { method: 'POST', body: { id: toEdit.payload.message.id, text: '   ' }, cookie: memberCookie });
    assert.equal(editEmpty.status, 400, 'edit kosong harus ditolak');
    const editLong = await jsonRequest(base, '/api/chat/messages/edit', { method: 'POST', body: { id: toEdit.payload.message.id, text: 'x'.repeat(1001) }, cookie: memberCookie });
    assert.equal(editLong.status, 400, 'edit di atas 1000 karakter harus ditolak');
    // Kutipan balasan menyimpan snapshot teks: balasan dibuat dulu (kutipan
    // 'Pesan untuk diedit'), lalu pesan asli diedit — kutipan lama tidak ikut
    // berubah, pesan aslinya berubah.
    await wait(1100);
    const replyBeforeEdit = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'Balasan ke pesan edit', replyToId: toEdit.payload.message.id }, cookie: adminCookie });
    assert.equal(replyBeforeEdit.status, 200, 'admin harus bisa membalas pesan yang akan diedit');
    assert.equal(replyBeforeEdit.payload.message.replyTo.text, 'Pesan untuk diedit', 'kutipan harus menyimpan teks saat balasan dibuat');
    const edited = await jsonRequest(base, '/api/chat/messages/edit', { method: 'POST', body: { id: toEdit.payload.message.id, text: 'Pesan sudah diedit' }, cookie: memberCookie });
    assert.equal(edited.status, 200, 'pemilik harus bisa mengedit pesannya sendiri');
    assert.equal(edited.payload.message.text, 'Pesan sudah diedit', 'teks baru harus tersimpan');
    assert.equal(edited.payload.message.edited, true, 'pesan harus ditandai sudah diedit');
    assert.ok(edited.payload.message.editedAt, 'edit harus menyimpan waktu edit');
    const seenEdited = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: adminCookie });
    const editedSeen = seenEdited.payload.messages.find((item) => item.id === toEdit.payload.message.id);
    assert.equal(editedSeen.text, 'Pesan sudah diedit', 'akun lain harus langsung melihat teks yang diedit');
    assert.equal(editedSeen.edited, true, 'akun lain harus melihat penanda diedit');
    const replyAfterEdit = seenEdited.payload.messages.find((item) => item.id === replyBeforeEdit.payload.message.id);
    assert.equal(replyAfterEdit.replyTo.text, 'Pesan untuk diedit', 'kutipan balasan lama tidak ikut berubah saat pesan asli diedit');

    // Hapus pesan tidak boleh merusak typing: setelah hapus, mengetik tetap muncul.
    const typingAfterDelete = await jsonRequest(base, '/api/chat/typing', { method: 'POST', body: { typing: true }, cookie: memberCookie });
    assert.equal(typingAfterDelete.status, 200);
    const typingSeenAfterDelete = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: adminCookie });
    assert.equal(typingSeenAfterDelete.payload.typing.length, 1, 'typing harus tetap muncul setelah hapus pesan');

    const all = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: memberCookie });
    assert.equal(all.payload.messages.length, 4, 'semua pesan harus tersimpan berurutan');
    assert.equal(all.payload.messages[1].text, 'sudah boleh lagi');
    assert.equal(all.payload.messages[2].text, 'Pesan sudah diedit');
    assert.equal(all.payload.messages[3].text, 'Balasan ke pesan edit');
    const chatFileFinal = JSON.parse(await readFile(path.join(dataDir, 'Obrolan.json'), 'utf8'));
    assert.equal(chatFileFinal.rooms.public.messages.length, 4, 'Obrolan.json di disk harus berisi semua pesan public');
    assert.equal(chatFileFinal.rooms.public.messages[1].text, 'sudah boleh lagi');
    assert.equal(chatFileFinal.rooms.public.messages[2].text, 'Pesan sudah diedit');
    assert.equal(chatFileFinal.rooms.public.messages[2].edited, true, 'Obrolan.json harus menyimpan penanda diedit');
  } finally {
    if (child && child.exitCode === null) child.kill('SIGTERM');
    await rm(temp, { recursive: true, force: true });
  }
});

test('server Obrolan: reaksi pesan — tambah, ganti, batal, realtime di GET, ruang terkunci ditolak', { timeout: 60_000 }, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'readsw-chat-react-test-'));
  const root = path.join(temp, 'project');
  const dataDir = path.join(root, 'runtime-data');
  const adminPassword = 'FixtureAdmin-Only-Password!';
  const memberPassword = 'FixtureMember-Only-Password!';
  let child;
  try {
    await mkdir(root, { recursive: true });
    await cp(path.join(sourceRoot, 'server'), path.join(root, 'server'), { recursive: true });
    await cp(path.join(sourceRoot, 'public'), path.join(root, 'public'), { recursive: true });
    await cp(path.join(sourceRoot, 'package.json'), path.join(root, 'package.json'));
    await symlink(path.join(sourceRoot, 'node_modules'), path.join(root, 'node_modules'), 'dir');
    await mkdir(dataDir, { recursive: true });
    const admin = fixtureUser('fixtureadmin', 'fixtureadmin@example.test', 'admin', adminPassword);
    const member = fixtureUser('fixturemember', 'fixturemember@example.test', 'member', memberPassword);
    await writeFile(path.join(dataDir, 'store.json'), JSON.stringify({
      users: [admin, member], pendingRegistrations: [], bots: [], sessions: [], pairingLogs: [], loginHistory: [],
    }));
    const port = await unusedPort();
    const base = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, [path.join(root, 'server/index.js')], {
      cwd: root,
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), PANEL_DATA_DIR: 'runtime-data', SESSION_SECRET: randomBytes(48).toString('base64url'), NODE_ENV: 'test', BOOTSTRAP_ADMIN_USERNAME: 'fixtureadmin' },
      stdio: 'ignore',
    });
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (child.exitCode !== null) throw new Error(`fixture server exited with code ${child.exitCode}`);
      try {
        const response = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(500) });
        if (response.ok) { ready = true; break; }
      } catch { /* Wait briefly for local fixture startup. */ }
      await wait(100);
    }
    assert.equal(ready, true, 'isolated fixture server should start');
    const adminLogin = await jsonRequest(base, '/api/auth/login', { method: 'POST', body: { identifier: 'fixtureadmin', password: adminPassword } });
    const memberLogin = await jsonRequest(base, '/api/auth/login', { method: 'POST', body: { identifier: 'fixturemember', password: memberPassword } });
    assert.equal(adminLogin.status, 200);
    assert.equal(memberLogin.status, 200);
    const adminCookie = adminLogin.cookie;
    const memberCookie = memberLogin.cookie;

    const sent = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'Pesan untuk direaksi' }, cookie: memberCookie });
    assert.equal(sent.status, 200);
    const messageId = sent.payload.message.id;

    const noAuth = await jsonRequest(base, '/api/chat/messages/react', { method: 'POST', body: { id: messageId, emoji: '👍' } });
    assert.equal(noAuth.status, 401, 'reaksi tanpa login harus 401');
    const missing = await jsonRequest(base, '/api/chat/messages/react', { method: 'POST', body: { id: 'tidak-ada', emoji: '👍' }, cookie: memberCookie });
    assert.equal(missing.status, 404, 'reaksi ke pesan yang tidak ada harus 404');
    const notEmoji = await jsonRequest(base, '/api/chat/messages/react', { method: 'POST', body: { id: messageId, emoji: 'AB' }, cookie: memberCookie });
    assert.equal(notEmoji.status, 400, 'reaksi harus satu emoji, bukan teks');
    const twoEmoji = await jsonRequest(base, '/api/chat/messages/react', { method: 'POST', body: { id: messageId, emoji: '👍❤️' }, cookie: memberCookie });
    assert.equal(twoEmoji.status, 400, 'reaksi dua emoji sekaligus harus ditolak');
    const locked = await jsonRequest(base, '/api/chat/messages/react', { method: 'POST', body: { id: messageId, room: 'admin', emoji: '👍' }, cookie: memberCookie });
    assert.equal(locked.status, 403, 'member tidak boleh bereaksi di ruang Admin yang terkunci');

    // Tambah: member 👍, admin ❤️ — GET langsung membawa keduanya (realtime).
    const react1 = await jsonRequest(base, '/api/chat/messages/react', { method: 'POST', body: { id: messageId, emoji: '👍' }, cookie: memberCookie });
    assert.equal(react1.status, 200, 'member harus bisa bereaksi ke pesannya sendiri');
    assert.equal(react1.payload.message.reactions.length, 1, 'satu reaksi tersimpan');
    assert.equal(react1.payload.message.reactions[0].emoji, '👍');
    assert.equal(react1.payload.message.reactions[0].userId, member.id);
    assert.equal(react1.payload.message.reactions[0].displayName, 'fixturemember');
    const react2 = await jsonRequest(base, '/api/chat/messages/react', { method: 'POST', body: { id: messageId, emoji: '❤️' }, cookie: adminCookie });
    assert.equal(react2.status, 200, 'admin harus bisa bereaksi ke pesan member');
    assert.equal(react2.payload.message.reactions.length, 2, 'reaksi orang lain menumpuk, bukan menimpa');
    const seen = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: adminCookie });
    const seenMessage = seen.payload.messages.find((item) => item.id === messageId);
    assert.equal(seenMessage.reactions.length, 2, 'GET pesan harus membawa reaksi supaya poll menampilkannya realtime');
    assert.deepEqual(seenMessage.reactions.map((item) => item.emoji).sort(), ['❤️', '👍']);

    // Ganti: member pindah 👍 -> 😂 — tetap satu reaksi per orang.
    const changed = await jsonRequest(base, '/api/chat/messages/react', { method: 'POST', body: { id: messageId, emoji: '😂' }, cookie: memberCookie });
    assert.equal(changed.status, 200, 'ganti emoji harus boleh');
    assert.equal(changed.payload.message.reactions.length, 2, 'ganti emoji tidak menambah entri');
    assert.equal(changed.payload.message.reactions.find((item) => item.userId === member.id).emoji, '😂', 'reaksi member harus berubah jadi 😂');
    assert.equal(changed.payload.message.reactions.find((item) => item.userId === admin.id).emoji, '❤️', 'reaksi admin tidak ikut berubah');

    // Batal: ketuk emoji yang sama lagi menghapus reaksi sendiri saja.
    const toggledOff = await jsonRequest(base, '/api/chat/messages/react', { method: 'POST', body: { id: messageId, emoji: '😂' }, cookie: memberCookie });
    assert.equal(toggledOff.status, 200, 'ketuk emoji yang sama lagi harus membatalkan');
    assert.equal(toggledOff.payload.message.reactions.length, 1, 'hanya reaksi member yang hilang');
    assert.equal(toggledOff.payload.message.reactions[0].userId, admin.id, 'reaksi admin harus tetap ada');

    // Hapus tanpa emoji: admin menghapus reaksinya sendiri.
    const removed = await jsonRequest(base, '/api/chat/messages/react', { method: 'POST', body: { id: messageId }, cookie: adminCookie });
    assert.equal(removed.status, 200, 'reaksi harus bisa dihapus tanpa emoji');
    assert.equal(removed.payload.message.reactions.length, 0, 'semua reaksi hilang setelah keduanya batal');

    // Reaksi tersimpan di disk (Obrolan.json) dan ikut terbaca ulang.
    const reactAgain = await jsonRequest(base, '/api/chat/messages/react', { method: 'POST', body: { id: messageId, emoji: '🙏' }, cookie: memberCookie });
    assert.equal(reactAgain.status, 200);
    const chatFile = JSON.parse(await readFile(path.join(dataDir, 'Obrolan.json'), 'utf8'));
    const stored = chatFile.rooms.public.messages.find((item) => item.id === messageId);
    assert.equal(stored.reactions.length, 1, 'Obrolan.json harus menyimpan reaksi di objek pesan');
    assert.equal(stored.reactions[0].emoji, '🙏', 'Obrolan.json harus menyimpan emoji reaksinya');
  } finally {
    if (child && child.exitCode === null) child.kill('SIGTERM');
    await rm(temp, { recursive: true, force: true });
  }
});

test('Obrolan: ruang Public, Admin, dan chat private di server (izin + data terpisah)', () => {
  // Akses ruang dijaga server, bukan cuma disembunyikan di layar.
  assert.ok(serverJs.includes('function chatCanAccessRoom(user, room)'), 'server harus punya penjaga akses ruang');
  assert.ok(serverJs.includes("if (room === 'admin') return user.role === 'admin';"), 'ruang Admin hanya untuk peran admin (Admin Utama + admin biasa)');
  assert.ok(serverJs.includes("if (!chatCanAccessRoom(user, room)) return sendError(res, 403, chatRoomAccessError(room));"), 'endpoint yang ditolak harus 403');
  assert.ok(serverJs.includes("if (room === 'admin') return 'Obrolan Admin hanya untuk Admin Utama dan admin.';"), 'penolakan ruang Admin harus menjelaskan alasannya');
  assert.ok(serverJs.includes("if (typeof room === 'string' && room.startsWith('private:')) return 'Chat private ini bukan untukmu.';"), 'penolakan chat private harus menjelaskan alasannya');
  assert.ok(serverJs.includes('function chatPrivateKey(a, b)'), 'chat private harus memakai kunci pasangan id yang diurutkan');
  assert.ok(serverJs.includes("return [String(a), String(b)].sort().join('__');"), 'kunci pasangan harus sama dari kedua arah');
  assert.ok(serverJs.includes('function chatMessagesFor(user, room, create = false)'), 'server harus mengambil pesan per ruang');
  assert.ok(serverJs.includes('function chatRoomUnread(userId, room, messages)'), 'server harus menghitung pesan belum dibaca per ruang');
  assert.ok(serverJs.includes('function chatMarkRoomSeen(userId, room, messages)'), 'server harus menandai ruang sudah dibaca');
  assert.ok(serverJs.includes("const CHAT_SEEN_FILE = path.join(DATA_DIR, 'chat-seen.json');"), 'penanda baca harus tersimpan di data/chat-seen.json');
  assert.ok(serverJs.includes("if (route === 'GET /api/chat/rooms')"), 'server harus punya endpoint daftar ruang');
  assert.ok(serverJs.includes("if (route === 'POST /api/chat/seen')"), 'server harus punya endpoint tandai sudah dibaca');
  assert.ok(serverJs.includes("if (user.role === 'admin') rooms.push(summarize('admin', chatStore.rooms.admin.messages));"), 'daftar ruang menyertakan Admin lengkap untuk akun admin');
  assert.ok(serverJs.includes("else rooms.push({ id: 'admin', locked: true, lastMessage: null, unread: 0 });"), 'member tetap melihat ruang Admin sebagai terkunci tanpa isi yang bocor');
  // Migrasi v1: pesan lama masuk ruang public, bukan hilang atau tercampur.
  assert.ok(serverJs.includes('const migrateChatV1 = (messages) => ({'), 'server harus memigrasi format lama ke ruang public');
  assert.ok(serverJs.includes("rooms: { public: { messages: Array.isArray(messages) ? messages.slice(-CHAT_MAX_MESSAGES) : [] }, admin: { messages: [] } },"), 'migrasi harus menaruh pesan lama di public dan mengosongkan admin');
  // Indikator mengetik dipisah per ruang.
  assert.ok(serverJs.includes('chatTyping.set(`${user.id}:${room}`'), 'mengetik harus dicatat per ruang');
  assert.ok(serverJs.includes('.filter((entry) => entry.room === room && entry.userId !== user.id && entry.until > now)'), 'daftar mengetik harus disaring per ruang');
  assert.ok(serverJs.includes('chatTyping.delete(`${user.id}:${room}`);'), 'mengetik harus dihapus per ruang saat pesan terkirim');
});

test('Obrolan: pemilih ruang, buka ruang, dan menu avatar di klien', () => {
  assert.ok(html.includes('<div id="chat-rooms" class="chat-rooms" hidden>'), 'halaman harus punya pemilih ruang');
  assert.ok(html.includes('<div id="chat-rooms-list" class="chat-rooms-list">'), 'pemilih ruang harus punya daftar ruang');
  assert.ok(html.includes('<div id="chat-room-view" class="chat-room-view" hidden>'), 'halaman harus punya tampilan ruang');
  assert.ok(html.includes('<div id="chat-avatar-menu" class="chat-avatar-menu" hidden></div>'), 'halaman harus punya menu avatar');
  assert.ok(appJs.includes('function openChatRoom(room)'), 'klien harus punya pembuka ruang');
  assert.ok(appJs.includes('function showChatRooms()'), 'klien harus punya tampilan pemilih ruang');
  assert.ok(appJs.includes('function loadChatRooms()'), 'klien harus memuat daftar ruang dari server');
  assert.ok(appJs.includes('function renderChatRooms()'), 'klien harus merender pemilih ruang');
  assert.ok(appJs.includes('function renderChatRoomsBadge(total)'), 'badge menu harus memakai total semua ruang');
  assert.ok(appJs.includes('function toggleChatAvatarMenu(message, anchor)'), 'klien harus punya menu avatar');
  assert.ok(appJs.includes('function closeChatAvatarMenu()'), 'menu avatar harus bisa ditutup');
  assert.ok(appJs.includes('function rememberChatPrivate(withUser)'), 'chat private yang dibuka harus diingat supaya namanya muncul di pemilih ruang');
  assert.ok(appJs.includes('function chatPrivateWith(room)'), 'nama dan avatar lawan bicara harus bisa diambil dari daftar yang diingat bila percakapan belum ada di server');
  assert.ok(appJs.includes('function markChatRoomSeen(room)'), 'membuka ruang harus menandai sudah dibaca di server');
  // Masuk halaman selalu menampilkan pemilih ruang dulu.
  const page = sliceBetween(appJs, 'function setWorkspacePage(page', "if (page === 'infoupdate') {");
  assert.ok(page.includes('showChatRooms();'), 'masuk halaman Obrolan harus menampilkan pemilih ruang');
  assert.ok(page.includes('markChatSeen();'), 'masuk halaman harus tetap memanggil penanda dibaca');
  assert.ok(page.includes('startChatPolling();'), 'masuk halaman harus memulai poll realtime');
  // Admin dikunci di klien (notif di layar) dan di server (403).
  const open = extractFunction(appJs, 'openChatRoom');
  assert.ok(open.includes("if (room === 'admin' && currentUser.role !== 'admin')"), 'member tidak boleh membuka ruang Admin');
  assert.ok(open.includes("showToast('Obrolan Admin hanya untuk Admin Utama dan admin.')"), 'member yang mengetuk ruang Admin harus mendapat notifikasi di layar');
  assert.ok(open.includes('markChatSeen();'), 'membuka ruang harus menandai sudah dibaca');
  assert.ok(open.includes('void loadChatMessages();'), 'membuka ruang harus memuat pesannya');
  // markChatSeen tidak boleh menghapus badge saat pemilih ruang tampil.
  const markSeen = extractFunction(appJs, 'markChatSeen');
  assert.ok(markSeen.includes('if (!chatActiveRoom) return;'), 'penanda dibaca harus diam bila belum ada ruang aktif');
  assert.ok(markSeen.includes('void markChatRoomSeen(chatActiveRoom)'), 'penanda dibaca harus diteruskan ke server');
  // Poll mengambil pesan ruang yang sedang dibuka, bukan selalu public.
  assert.ok(appJs.includes("api(`/api/chat/messages?room=${encodeURIComponent(chatActiveRoom)}`)"), 'poll harus meminta pesan ruang aktif');
  assert.ok(appJs.includes('if (!chatActiveRoom) {'), 'poll tidak boleh fetch saat pemilih ruang tampil');
  // Tombol kembali: dari ruang ke pemilih ruang; di pemilih ruang
  // tombolnya tidak ada sama sekali (hanya di dalam Public/Admin/private).
  assert.ok(appJs.includes('if (chatActiveRoom) showChatRooms();'), 'tombol kembali dari ruang harus ke pemilih ruang');
  assert.ok(!appJs.includes("else setWorkspacePage('dashboard');"), 'tombol kembali tidak boleh lagi membawa ke dashboard');
  // Ketuk avatar di ruang grup membuka menu chat private.
  const row = extractFunction(appJs, 'buildChatMessageRow');
  assert.ok(row.includes("avatar.classList.add('is-tappable')"), 'avatar orang lain harus bisa diketuk');
  assert.ok(row.includes('toggleChatAvatarMenu(message, avatar)'), 'ketuk avatar harus membuka menu chat private');
  assert.ok(row.includes("chatActiveRoom === 'public' || chatActiveRoom === 'admin'"), 'menu avatar hanya di ruang grup, bukan di ruang private');
  const menu = extractFunction(appJs, 'toggleChatAvatarMenu');
  assert.ok(menu.includes('CHAT_PRIVATE_ICON'), 'menu avatar harus memakai ikon SVG chat private');
  assert.ok(menu.includes('<span>Chat Private</span>'), 'menu avatar harus punya tombol Chat Private');
  assert.ok(menu.includes('openChatRoom(`private:${message.userId}`);'), 'tombol Chat Private harus membuka chat berdua');
  // Badge angka di atas avatar chat private.
  assert.ok(appJs.includes("badge.className = 'chat-private-badge';"), 'avatar chat private harus punya badge angka');
  assert.ok(appJs.includes("badge.textContent = String(item.unread);"), 'badge avatar harus menampilkan angka asli tanpa batas');
  // Badge tiap kartu ruang juga tanpa batas 99+.
  assert.ok(appJs.includes("badge.className = 'chat-room-badge';"), 'kartu ruang harus punya badge angka');
  const roomsFn = extractFunction(appJs, 'renderChatRooms');
  assert.ok(!roomsFn.includes("'99+'"), 'badge ruang tidak boleh dibatasi 99+');
  // Ikon kartu ruang memakai SVG, bukan emoji.
  assert.ok(!roomsFn.includes('🌐') && !roomsFn.includes('🛡️') && !roomsFn.includes('🔒'), 'ikon kartu ruang tidak boleh emoji');
  assert.ok(roomsFn.includes('CHAT_ROOM_PUBLIC_ICON') && roomsFn.includes('CHAT_ROOM_ADMIN_ICON') && roomsFn.includes('CHAT_ROOM_LOCK_ICON'), 'ikon kartu ruang harus SVG globe, perisai, dan gembok');
  assert.ok(css.includes('.chat-room-icon svg{width:20px;height:20px'), 'ikon SVG kartu ruang harus punya ukuran');
  assert.ok(css.includes('.chat-room-lock svg{width:14px;height:14px'), 'ikon gembok SVG harus punya ukuran');
  // Judul dan chip hero mengikuti ruang yang dibuka.
  const hero = extractFunction(appJs, 'renderChatHero');
  assert.ok(hero.includes("title.textContent = chatRoomDisplayName(chatActiveRoom);"), 'judul hero harus nama ruang yang dibuka');
  assert.ok(hero.includes("chip.textContent = chatActiveRoom === 'public' ? 'PUBLIC' : chatActiveRoom === 'admin' ? 'ADMIN' : 'PRIVATE';"), 'chip hero harus menyebut jenis ruang');
  assert.ok(hero.includes("img.className = 'chat-hero-avatar';"), 'hero chat private harus memakai avatar lawan bicara');
  // Tombol kembali di atas hero: tampil di semua ukuran (bukan cuma HP),
  // dari ruang kembali ke daftar ruang; di pemilih ruang tombolnya
  // disembunyikan (hanya ada di dalam Public/Admin/private).
  assert.ok(css.includes('.chat-wa-back{display:inline-flex;flex:none;width:36px;height:36px'), 'tombol kembali harus tampil di desktop dan HP dengan ukuran tetap 36px');
  assert.ok(!css.includes('.chat-wa-back{display:none'), 'tombol kembali tidak boleh disembunyikan di desktop');
  assert.ok(appJs.includes('if (chatActiveRoom) showChatRooms();'), 'tombol kembali dari ruang harus ke pemilih ruang');
  assert.ok(hero.includes("back.setAttribute('aria-label', 'Kembali ke daftar ruang');"), 'label tombol kembali di dalam ruang harus ke daftar ruang');
  assert.ok(hero.includes('back.hidden = true'), 'tombol kembali di pemilih ruang harus disembunyikan');
  // Centang dibaca di chat private: satu centang terkirim, dua abu-abu
  // terkirim ke perangkat, dua biru dibaca; grup tetap dua centang.
  const rowTicks = extractFunction(appJs, 'buildChatMessageRow');
  assert.ok(rowTicks.includes("ticks.textContent = status === 'sent' ? '✓' : '✓✓';"), 'centang private harus satu saat terkirim, dua saat sudah sampai/dibaca');
  assert.ok(rowTicks.includes("ticks.classList.add('is-read')"), 'centang dibaca harus berwarna biru');
  assert.ok(rowTicks.includes('chatRoomIsPrivate(chatActiveRoom)'), 'status centang hanya berlaku di chat private');
  assert.ok(css.includes('.chat-ticks.is-read{color:#53bdeb}'), 'centang biru harus memakai warna biru WhatsApp');
  // Subtitle chat private ala WhatsApp: Online / terakhir dilihat, bukan 'Kamu'.
  const subtitleFn = extractFunction(appJs, 'renderChatWaSubtitle');
  assert.ok(subtitleFn.includes("el.textContent = 'Online';"), 'subtitle private harus Online saat lawan online');
  assert.ok(subtitleFn.includes('terakhir dilihat'), 'subtitle private harus menampilkan terakhir dilihat saat lawan offline');
  assert.ok(subtitleFn.includes('chatLastSeenLabel(presence.lastSeen)'), 'terakhir dilihat harus memakai label relatif WIB');
  // Tanda centang ikut dihitung supaya poll merender ulang saat status berubah.
  assert.ok(appJs.includes("message.status || ''"), 'tanda pesan harus menghitung status centang');
  // Lencana peran di chat private: tampil untuk semua peran (Admin Utama
  // emas beranimasi, admin hijau beranimasi, member polos).
  assert.ok(appJs.includes('function chatRoleChipFor(user) {'), 'helper lencana peran harus ada');
  assert.ok(appJs.includes('nameRow.append(chatRoleChipFor(item.with));'), 'baris private harus menampilkan lencana peran untuk semua akun');
  assert.ok(appJs.includes('if (title && other) title.replaceChildren(document.createTextNode(title.textContent), chatRoleChipFor(other));'), 'hero private harus menampilkan lencana peran untuk semua akun');
  assert.ok(rowTicks.includes('head.append(name, chatRoleChipFor(message));'), 'kepala pesan harus menampilkan lencana peran untuk semua akun');
  assert.ok(css.includes('.chat-room-name-row{display:flex;align-items:center;gap:6px;min-width:0}'), 'baris nama private harus menampung lencana di samping nama');
  // Lencana tidak boleh menempel pada nama: ada jarak di judul hero dan di
  // kepala pesan.
  assert.ok(css.includes('#chat-page-title .chat-role-chip{margin-left:8px;vertical-align:middle}'), 'lencana di samping judul hero harus berjarak dari nama');
  assert.ok(css.includes('.chat-bubble-head{display:flex;align-items:center;gap:8px;margin-bottom:2px;min-width:0}'), 'kepala pesan harus memberi jarak antara nama dan lencana');
  // Daftar private kosong harus jelas dan memberi tahu cara mulai chat.
  assert.ok(appJs.includes("empty.className = 'chat-rooms-empty-state';"), 'daftar private kosong harus memakai keadaan kosong baru');
  assert.ok(appJs.includes("title.textContent = 'Belum ada chat private';"), 'keadaan kosong harus berjudul Belum ada chat private');
  assert.ok(appJs.includes("hint.textContent = 'Ketuk avatar seseorang di Obrolan Public untuk mulai chat berdua.';"), 'keadaan kosong harus memberi tahu cara mulai chat private');
  assert.ok(css.includes('.chat-rooms-empty-state{display:flex;flex-direction:column;align-items:center;gap:4px;padding:14px 12px;text-align:center}'), 'keadaan kosong harus rapi dan di tengah');
  // Avatar hero berlatar sama dengan hero supaya GIF transparan tidak
  // menampilkan gradien hijau wadah grup di belakangnya.
  assert.ok(css.includes('.chat-hero-avatar{width:40px;height:40px;border-radius:50%;object-fit:cover;background:#202c33}'), 'avatar hero harus berlatar sama dengan hero');
  // Penanda baca lokal dipisah per ruang supaya badge tidak tercampur.
  assert.ok(appJs.includes('function chatRoomStorageSuffix()'), 'kunci storage harus membedakan ruang');
  assert.ok(appJs.includes("return `readsw-chat-unread-${currentUser?.id || 'anon'}-${chatRoomStorageSuffix()}`;"), 'badge lokal harus per ruang');
  // Kirim, ketik, hapus, dan edit membawa ruangnya.
  assert.ok(appJs.includes('room: chatActiveRoom'), 'kirim/ketik/hapus/edit harus menyertakan ruang aktif');
});

test('Obrolan: terakhir dilihat memakai label waktu Indonesia, bukan AM/PM', () => {
  const src = [
    extractFunction(appJs, 'chatTimeOfDayLabel'),
    extractFunction(appJs, 'chatLastSeenLabel'),
  ].join('\n');
  const { chatLastSeenLabel } = new Function(`${src}; return { chatLastSeenLabel };`)();
  const cases = [
    ['2026-11-29T00:30:00+07:00', 'tengah malam'],
    ['2026-11-29T04:52:00+07:00', 'tengah malam'],
    ['2026-11-29T07:30:00+07:00', 'pagi'],
    ['2026-11-29T13:15:00+07:00', 'siang'],
    ['2026-11-29T16:45:00+07:00', 'sore'],
    ['2026-11-29T20:30:00+07:00', 'malam'],
  ];
  for (const [ts, period] of cases) {
    const label = chatLastSeenLabel(ts);
    assert.ok(label.endsWith(period), `${ts} harus berakhir dengan ${period}, dapat: ${label}`);
    assert.ok(!/[AP]M/.test(label), `label tidak boleh mengandung AM/PM: ${label}`);
  }
});

test('Obrolan: pemilih ruang rapi di HP 390px', () => {
  assert.ok(css.includes('#chat-rooms[hidden],#chat-room-view[hidden],#chat-avatar-menu[hidden]{display:none!important}'), 'pemilih ruang dan tampilan ruang harus saling bergantian lewat hidden');
  assert.ok(css.includes('.chat-room-view{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}'), 'tampilan ruang harus mengisi halaman seperti daftar pesan lama');
  assert.ok(css.includes('.chat-rooms{flex:1 1 auto;min-height:0;overflow-y:auto;padding:12px}'), 'pemilih ruang harus bisa digulir dan mengisi sisa layar');
  assert.ok(css.includes('.chat-room-card{position:relative;display:flex;align-items:flex-start;gap:10px;width:100%'), 'kartu ruang harus selebar layar');
  assert.ok(css.includes('.chat-room-preview{font-size:11px;color:#a5b3bb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'), 'pratinjau pesan terakhir harus satu baris terpotong rapi');
  assert.ok(css.includes('.chat-private-badge{position:absolute;top:-4px;right:-4px;'), 'badge angka harus menempel di sudut kanan atas avatar');
  assert.ok(css.includes('.chat-avatar-menu{position:fixed;z-index:60;'), 'menu avatar harus mengambang di atas daftar');
  assert.ok(css.includes('.chat-avatar-menu-private{display:flex;align-items:center;justify-content:center;gap:6px;min-height:36px'), 'tombol Chat Private harus mudah diketuk');
  assert.ok(css.includes('@media(max-width:560px){.chat-rooms{padding:10px}'), 'pemilih ruang harus punya aturan HP sendiri');
});

test('server Obrolan: ruang Admin terkunci untuk member, chat private terpisah tiap pasangan', { timeout: 60_000 }, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'readsw-chat-rooms-test-'));
  const root = path.join(temp, 'project');
  const dataDir = path.join(root, 'runtime-data');
  const adminPassword = 'FixtureAdmin-Only-Password!';
  const memberPassword = 'FixtureMember-Only-Password!';
  const member2Password = 'FixtureMember2-Only-Password!';
  let child;
  try {
    await mkdir(root, { recursive: true });
    await cp(path.join(sourceRoot, 'server'), path.join(root, 'server'), { recursive: true });
    await cp(path.join(sourceRoot, 'public'), path.join(root, 'public'), { recursive: true });
    await cp(path.join(sourceRoot, 'package.json'), path.join(root, 'package.json'));
    await symlink(path.join(sourceRoot, 'node_modules'), path.join(root, 'node_modules'), 'dir');
    await mkdir(dataDir, { recursive: true });
    const admin = fixtureUser('fixtureadmin', 'fixtureadmin@example.test', 'admin', adminPassword);
    const member = fixtureUser('fixturemember', 'fixturemember@example.test', 'member', memberPassword);
    const member2 = fixtureUser('fixturemember2', 'fixturemember2@example.test', 'member', member2Password);
    const offline = fixtureUser('fixtureoffline', 'fixtureoffline@example.test', 'member', 'FixtureOffline-Only-Password!');
    await writeFile(path.join(dataDir, 'store.json'), JSON.stringify({
      users: [admin, member, member2, offline], pendingRegistrations: [], bots: [], sessions: [], pairingLogs: [], loginHistory: [],
    }));
    const port = await unusedPort();
    const base = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, [path.join(root, 'server/index.js')], {
      cwd: root,
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), PANEL_DATA_DIR: 'runtime-data', SESSION_SECRET: randomBytes(48).toString('base64url'), NODE_ENV: 'test', BOOTSTRAP_ADMIN_USERNAME: 'fixtureadmin' },
      stdio: 'ignore',
    });
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (child.exitCode !== null) throw new Error(`fixture server exited with code ${child.exitCode}`);
      try {
        const response = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(500) });
        if (response.ok) { ready = true; break; }
      } catch { /* Wait briefly for local fixture startup. */ }
      await wait(100);
    }
    assert.equal(ready, true, 'isolated fixture server should start');

    const adminLogin = await jsonRequest(base, '/api/auth/login', { method: 'POST', body: { identifier: 'fixtureadmin', password: adminPassword } });
    const memberLogin = await jsonRequest(base, '/api/auth/login', { method: 'POST', body: { identifier: 'fixturemember', password: memberPassword } });
    const member2Login = await jsonRequest(base, '/api/auth/login', { method: 'POST', body: { identifier: 'fixturemember2', password: member2Password } });
    assert.equal(adminLogin.status, 200);
    assert.equal(memberLogin.status, 200);
    assert.equal(member2Login.status, 200);
    const adminCookie = adminLogin.cookie;
    const memberCookie = memberLogin.cookie;
    const member2Cookie = member2Login.cookie;

    // Ruang Admin: member ditolak baca dan kirim, admin boleh.
    const adminRoomByMember = await jsonRequest(base, '/api/chat/messages?room=admin', { method: 'GET', cookie: memberCookie });
    assert.equal(adminRoomByMember.status, 403, 'member tidak boleh membaca ruang Admin');
    const adminRoomPostByMember = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'nyusup', room: 'admin' }, cookie: memberCookie });
    assert.equal(adminRoomPostByMember.status, 403, 'member tidak boleh mengirim ke ruang Admin');
    const adminRoomByAdmin = await jsonRequest(base, '/api/chat/messages?room=admin', { method: 'GET', cookie: adminCookie });
    assert.equal(adminRoomByAdmin.status, 200, 'admin harus bisa membaca ruang Admin');
    assert.equal(adminRoomByAdmin.payload.messages.length, 0, 'ruang Admin harus kosong di awal');
    const adminRoomPost = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'Rapat admin', room: 'admin' }, cookie: adminCookie });
    assert.equal(adminRoomPost.status, 200, 'admin harus bisa mengirim ke ruang Admin');
    const publicAfterAdmin = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: memberCookie });
    assert.equal(publicAfterAdmin.payload.messages.length, 0, 'pesan ruang Admin tidak boleh bocor ke Public');
    const adminRoomAfter = await jsonRequest(base, '/api/chat/messages?room=admin', { method: 'GET', cookie: adminCookie });
    assert.equal(adminRoomAfter.payload.messages.length, 1, 'pesan admin harus ada di ruang Admin');
    assert.equal(adminRoomAfter.payload.messages[0].text, 'Rapat admin');

    // Mengetik dipisah per ruang: mengetik di Public tidak terlihat di Admin.
    const typingPublic = await jsonRequest(base, '/api/chat/typing', { method: 'POST', body: { typing: true }, cookie: memberCookie });
    assert.equal(typingPublic.status, 200);
    const typingInAdmin = await jsonRequest(base, '/api/chat/messages?room=admin', { method: 'GET', cookie: adminCookie });
    assert.equal(typingInAdmin.payload.typing.length, 0, 'mengetik di Public tidak boleh terlihat di ruang Admin');
    const typingInPublic = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: adminCookie });
    assert.equal(typingInPublic.payload.typing.length, 1, 'mengetik di Public harus terlihat di Public');
    await jsonRequest(base, '/api/chat/typing', { method: 'POST', body: { typing: false }, cookie: memberCookie });

    // Chat private: member kirim ke admin, admin balas; member lain tidak bisa
    // membaca atau mengirim ke percakapan itu, dan tidak bisa chat dengan diri sendiri.
    const privateSelf = await jsonRequest(base, `/api/chat/messages?room=private:${member.id}`, { method: 'GET', cookie: memberCookie });
    assert.equal(privateSelf.status, 403, 'tidak bisa chat private dengan diri sendiri');
    const privateUnknown = await jsonRequest(base, '/api/chat/messages?room=private:tidak-ada', { method: 'GET', cookie: memberCookie });
    assert.equal(privateUnknown.status, 403, 'chat private ke akun yang tidak ada harus ditolak');
    const privateSend = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'Halo admin, ini private', room: `private:${admin.id}` }, cookie: memberCookie });
    assert.equal(privateSend.status, 200, 'member harus bisa mengirim chat private ke admin');
    // Isolasi pasangan: alamat private:<member> dari member lain adalah
    // percakapan member lain itu sendiri dengan member (kosong), BUKAN
    // percakapan member dengan admin — pesan member-admin tidak boleh terlihat.
    const privateByOther = await jsonRequest(base, `/api/chat/messages?room=private:${member.id}`, { method: 'GET', cookie: member2Cookie });
    assert.equal(privateByOther.status, 200, 'member lain boleh membuka chat privatenya sendiri dengan member');
    assert.equal(privateByOther.payload.messages.length, 0, 'chat private member lain dengan member harus kosong — pesan member-admin tidak boleh terlihat');
    const privateSendByOther = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'Halo member, dari member2', room: `private:${member.id}` }, cookie: member2Cookie });
    assert.equal(privateSendByOther.status, 200, 'member lain harus bisa mengirim chat private ke member');
    await wait(1100);
    const privateReply = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'Balasan private', room: `private:${member.id}` }, cookie: adminCookie });
    assert.equal(privateReply.status, 200, 'admin harus bisa membalas chat private member');
    const privateReadByMember = await jsonRequest(base, `/api/chat/messages?room=private:${admin.id}`, { method: 'GET', cookie: memberCookie });
    assert.equal(privateReadByMember.payload.messages.length, 2, 'member harus melihat kedua pesan private');
    assert.equal(privateReadByMember.payload.messages[0].text, 'Halo admin, ini private');
    assert.equal(privateReadByMember.payload.messages[1].text, 'Balasan private');
    const privateReadByAdmin = await jsonRequest(base, `/api/chat/messages?room=private:${member.id}`, { method: 'GET', cookie: adminCookie });
    assert.equal(privateReadByAdmin.payload.messages.length, 2, 'admin harus melihat percakapan yang sama dari arah sebaliknya');
    const publicAfterPrivate = await jsonRequest(base, '/api/chat/messages', { method: 'GET', cookie: memberCookie });
    assert.equal(publicAfterPrivate.payload.messages.length, 0, 'pesan private tidak boleh bocor ke Public');

    // Daftar ruang + badge: member tidak melihat ruang Admin; admin melihat
    // private; pesan sendiri tidak dihitung sebagai belum dibaca.
    const roomsMember = await jsonRequest(base, '/api/chat/rooms', { method: 'GET', cookie: memberCookie });
    assert.equal(roomsMember.status, 200);
    assert.deepEqual(roomsMember.payload.rooms.map((item) => item.id), ['public', 'admin'], 'member melihat Public di atas karena Admin terkunci tanpa pesan terlihat');
    assert.equal(roomsMember.payload.rooms[1].locked, true, 'ruang Admin harus terkunci untuk member');
    assert.equal(roomsMember.payload.rooms[1].lastMessage, null, 'isi ruang Admin tidak boleh bocor ke member');
    assert.equal(roomsMember.payload.rooms[1].unread, 0, 'hitungan ruang Admin tidak boleh bocor ke member');
    assert.equal(roomsMember.payload.private.length, 2, 'member harus melihat dua chat private (admin dan member2)');
    assert.deepEqual(roomsMember.payload.private.map((item) => item.with.username), ['fixtureadmin', 'fixturemember2'], 'chat private dengan pesan terbaru harus di atas');
    const withAdmin = roomsMember.payload.private.find((item) => item.with.username === 'fixtureadmin');
    const withMember2 = roomsMember.payload.private.find((item) => item.with.username === 'fixturemember2');
    assert.ok(withAdmin, 'member harus melihat chat private dengan admin');
    assert.ok(withMember2, 'member harus melihat chat private dengan member2');
    assert.equal(withAdmin.lastMessage.text, 'Balasan private', 'daftar harus menampilkan pesan terakhir dengan admin');
    assert.equal(withAdmin.unread, 1, 'member punya 1 pesan private belum dibaca (balasan admin)');
    assert.equal(withMember2.lastMessage.text, 'Halo member, dari member2', 'daftar harus menampilkan pesan terakhir dengan member2');
    assert.equal(withMember2.unread, 1, 'member punya 1 pesan private belum dibaca dari member2');
    // Lencana di chat private hanya untuk Admin Utama: fixtureadmin adalah
    // Admin Utama (BOOTSTRAP_ADMIN_USERNAME), member2 bukan.
    assert.equal(withAdmin.with.isMainAdmin, true, 'admin utama harus dikenali sebagai Admin Utama di daftar private');
    assert.equal(withMember2.with.isMainAdmin, false, 'member biasa tidak boleh ditandai Admin Utama di daftar private');
    const roomsAdmin = await jsonRequest(base, '/api/chat/rooms', { method: 'GET', cookie: adminCookie });
    assert.deepEqual(roomsAdmin.payload.rooms.map((item) => item.id), ['admin', 'public'], 'admin melihat Admin di atas karena pesan Admin lebih baru dari Public yang kosong');
    assert.equal(roomsAdmin.payload.rooms[0].unread, 0, 'admin sudah membaca ruang Admin sendiri');
    assert.equal(roomsAdmin.payload.private.length, 1, 'admin harus melihat chat privatenya di daftar');
    assert.equal(roomsAdmin.payload.private[0].unread, 0, 'admin sudah membaca private saat membalasnya (kirim menandai ruang sudah dibaca)');
    // Urutan ruang mengikuti pesan terbaru: pesan baru di Public menaikkan
    // Public ke atas, mengalahkan pesan Admin yang lebih lama.
    // Jeda 1 detik: kirim pesan dibatasi 1 pesan/detik per akun.
    await wait(1100);
    const publicPost = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'Halo public', room: 'public' }, cookie: adminCookie });
    assert.equal(publicPost.status, 200, 'admin harus bisa mengirim ke Public');
    const roomsAdminAfterPublic = await jsonRequest(base, '/api/chat/rooms', { method: 'GET', cookie: adminCookie });
    assert.deepEqual(roomsAdminAfterPublic.payload.rooms.map((item) => item.id), ['public', 'admin'], 'Public harus naik ke atas setelah mendapat pesan terbaru');
    const roomsMember2 = await jsonRequest(base, '/api/chat/rooms', { method: 'GET', cookie: member2Cookie });
    assert.equal(roomsMember2.payload.private.length, 1, 'member lain hanya melihat chat privatenya sendiri dengan member');
    assert.equal(roomsMember2.payload.private[0].with.username, 'fixturemember', 'chat private member lain harus dengan member');
    assert.equal(roomsMember2.payload.private[0].unread, 0, 'member lain sudah membaca private yang dikirimnya sendiri');

    // Tandai sudah dibaca: badge private member hilang setelah dibuka.
    const seen = await jsonRequest(base, '/api/chat/seen', { method: 'POST', body: { room: `private:${admin.id}` }, cookie: memberCookie });
    assert.equal(seen.status, 200, 'tandai sudah dibaca harus berhasil');
    const roomsMemberAfterSeen = await jsonRequest(base, '/api/chat/rooms', { method: 'GET', cookie: memberCookie });
    const withAdminAfterSeen = roomsMemberAfterSeen.payload.private.find((item) => item.with.username === 'fixtureadmin');
    assert.equal(withAdminAfterSeen.unread, 0, 'badge private harus nol setelah ruang dibuka');
    const withMember2AfterSeen = roomsMemberAfterSeen.payload.private.find((item) => item.with.username === 'fixturemember2');
    assert.equal(withMember2AfterSeen.unread, 1, 'badge private lain tidak ikut hilang saat satu ruang dibuka');
    const seenForbidden = await jsonRequest(base, '/api/chat/seen', { method: 'POST', body: { room: 'admin' }, cookie: memberCookie });
    assert.equal(seenForbidden.status, 403, 'member tidak boleh menandai ruang Admin sudah dibaca');

    // Centang dibaca + kehadiran di chat private: pesan member ke admin sudah
    // dibaca (admin membalas = menandai sudah dibaca), pesan member2 ke member
    // baru sampai (member online tapi belum membuka ruang itu), pesan ke akun
    // yang tidak pernah masuk hanya terkirim.
    const ticksByMember = await jsonRequest(base, `/api/chat/messages?room=private:${admin.id}`, { method: 'GET', cookie: memberCookie });
    assert.equal(ticksByMember.payload.messages[0].status, 'read', 'pesan private ke admin harus berstatus dibaca setelah admin membalas');
    assert.equal(ticksByMember.payload.messages[1].status, undefined, 'pesan lawan bicara tidak boleh membawa status centang');
    assert.equal(ticksByMember.payload.presence.panelActive, true, 'admin harus terlihat online (baru saja masuk)');
    const ticksByMember2 = await jsonRequest(base, `/api/chat/messages?room=private:${member.id}`, { method: 'GET', cookie: member2Cookie });
    assert.equal(ticksByMember2.payload.messages[0].status, 'delivered', 'pesan private ke member yang online tapi belum membaca harus berstatus terkirim ke perangkat');
    await wait(1100);
    const offlineSend = await jsonRequest(base, '/api/chat/messages', { method: 'POST', body: { text: 'Halo offline', room: `private:${offline.id}` }, cookie: memberCookie });
    assert.equal(offlineSend.status, 200, 'member harus bisa mengirim chat private ke akun yang belum pernah masuk');
    const ticksOffline = await jsonRequest(base, `/api/chat/messages?room=private:${offline.id}`, { method: 'GET', cookie: memberCookie });
    assert.equal(ticksOffline.payload.messages[0].status, 'sent', 'pesan ke akun yang offline harus berstatus terkirim saja (satu centang)');
    assert.equal(ticksOffline.payload.presence.panelActive, false, 'akun yang belum pernah masuk harus terlihat offline');
    assert.equal(ticksOffline.payload.presence.lastSeen, null, 'akun yang belum pernah masuk tidak punya terakhir dilihat');

    // Data di disk terpisah per ruang, tidak bentrok.
    const chatFile = JSON.parse(await readFile(path.join(dataDir, 'Obrolan.json'), 'utf8'));
    assert.equal(chatFile.rooms.admin.messages.length, 1, 'disk harus menyimpan pesan admin di ruang admin');
    assert.equal(chatFile.rooms.admin.messages[0].text, 'Rapat admin');
    assert.equal(chatFile.rooms.public.messages.length, 1, 'disk harus menyimpan pesan Public di ruang public');
    assert.equal(chatFile.rooms.public.messages[0].text, 'Halo public', 'pesan Public tidak boleh tercampur dengan pesan ruang lain');
    const privateKeys = Object.keys(chatFile.private);
    assert.equal(privateKeys.length, 3, 'disk harus punya tiga percakapan private (member-admin, member-member2, dan member-offline)');
    const memberAdminKey = privateKeys.find((key) => chatFile.private[key].messages[0]?.text === 'Halo admin, ini private');
    assert.ok(memberAdminKey, 'disk harus menyimpan percakapan member-admin');
    assert.equal(chatFile.private[memberAdminKey].messages.length, 2, 'disk harus menyimpan kedua pesan private member-admin');
    const memberMember2Key = privateKeys.find((key) => chatFile.private[key].messages[0]?.text === 'Halo member, dari member2');
    assert.ok(memberMember2Key, 'disk harus menyimpan percakapan member-member2');
    assert.equal(chatFile.private[memberMember2Key].messages.length, 1, 'disk harus menyimpan pesan private member-member2');
    const seenFile = JSON.parse(await readFile(path.join(dataDir, 'chat-seen.json'), 'utf8'));
    assert.ok(seenFile[member.id]?.[`private:${admin.id}`], 'penanda baca private member harus tersimpan di disk');
  } finally {
    if (child && child.exitCode === null) child.kill('SIGTERM');
    // Beri waktu server fixture mati dulu: kalau tidak, tulis terakhirnya
    // (chat-seen.json) bisa muncul saat rm sedang berjalan dan rm gagal.
    await wait(500);
    await rm(temp, { recursive: true, force: true });
  }
});
