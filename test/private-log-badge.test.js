import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function read(file) {
  return fs.readFile(path.join(ROOT, file), 'utf8');
}

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, `marker awal tidak ditemukan: ${startMarker}`);
  const end = source.indexOf(endMarker, start);
  assert.ok(end > start, `marker akhir tidak ditemukan: ${endMarker}`);
  return source.slice(start, end);
}

// Ambil satu deklarasi `function nama(...) { ... }` utuh dari sumber.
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

test('Log Bot berganti nama jadi Panel Bot', async () => {
  const html = await read('public/index.html');
  const js = await read('public/app.js');
  assert.match(html, /id="private-log-nav" class="nav-item hidden" href="#activity"><span class="nav-icon"><svg [^>]*>[\s\S]*?<\/svg><\/span>Panel Bot<\/a>/, 'menu sidebar harus Panel Bot dengan ikon SVG');
  assert.ok(!html.includes('>Log Bot</a>'), 'menu sidebar tidak boleh lagi Log Bot');
  assert.ok(html.includes('<div class="eyebrow">PANEL BOT</div>'), 'kartu pratinjau log harus PANEL BOT');
  assert.ok(html.includes('<div class="eyebrow">PANEL BOT · KONTROL &amp; AKTIVITAS AKUN</div>'), 'halaman Panel Bot harus ber-eyebrow PANEL BOT · KONTROL & AKTIVITAS AKUN');
  assert.ok(html.includes('<h2 id="private-log-page-title">Panel Bot</h2>'), 'judul halaman harus Panel Bot');
  assert.ok(js.includes("activity: 'Panel Bot'"), 'judul breadcrumb activity harus Panel Bot');
  assert.ok(!js.includes("activity: 'Log Bot'"), 'judul halaman tidak boleh lagi Log Bot');
  // Entri Info Update lama adalah riwayat: boleh tetap menyebut Log Bot/Log privat.
  const liveHtml = html.replace(/<li class="info-update-item"[\s\S]*?<\/li>/g, '');
  assert.ok(!/Log privat/i.test(liveHtml), 'di luar riwayat Info Update tidak boleh ada lagi Log privat');
  assert.ok(!liveHtml.includes('>Log Bot<'), 'di luar riwayat Info Update tidak boleh ada lagi label Log Bot');
});

test('blok Kontrol Bot pindah dari halaman Panel ke atas halaman Panel Bot', async () => {
  const html = await read('public/index.html');
  const cardStart = html.indexOf('<section class="bot-worker-card');
  const card = html.slice(cardStart, html.indexOf('</section>', cardStart));
  assert.ok(card.includes('data-page-view="activity"'), 'blok Kontrol Bot harus milik halaman Panel Bot (activity)');
  assert.ok(!card.includes('data-page-view="dashboard"'), 'blok Kontrol Bot tidak boleh lagi milik halaman Panel');
  const activityStart = html.indexOf('<section id="activity"');
  assert.ok(cardStart > activityStart, 'blok Kontrol Bot harus berada di dalam halaman Panel Bot');
  assert.ok(cardStart < html.indexOf('private-log-toolbar'), 'blok Kontrol Bot harus di atas log');
  for (const id of ['bot-start', 'bot-restart', 'bot-stop', 'session-resume', 'session-stop', 'session-delete', 'bot-worker-status', 'bot-worker-runtime']) {
    assert.ok(card.includes(`id="${id}"`), `blok Kontrol Bot harus tetap memuat ${id}`);
  }
  // Halaman Panel tidak lagi memuat blok kontrol: tidak ada kartu bot-worker
  // ber-data-page-view dashboard.
  assert.ok(!html.includes('bot-worker-card hidden" data-linked-only="" data-page-view="dashboard"'), 'halaman Panel tidak boleh lagi memuat blok Kontrol Bot');
  // Item menu Panel di taskbar dihapus: grup Utama tanpa Panel, rute
  // #dashboard lama diarahkan rapi ke Profil (tidak ada nav-nya lagi).
  assert.ok(!html.includes('href="#dashboard"'), 'menu Panel harus dihapus dari taskbar');
  const utama = html.slice(html.indexOf('>Utama</span>'), html.indexOf('>Bot</span>'));
  assert.ok(!utama.includes('>Panel</a>'), 'grup Utama tidak boleh lagi memuat Panel');
  assert.ok(utama.includes('Aktivitas Akun</a>') && utama.includes('Profil akun</a>'), 'menu Utama lain tetap ada');
});

test('badge Log Bot: hanya story baru yang dihitung, per akun', async () => {
  const js = await read('public/app.js');
  const src = [
    extractFunction(js, 'privateLogEntryIdentity'),
    extractFunction(js, 'isStoryLogEntry'),
    extractFunction(js, 'countNewStoryEntries'),
  ].join('\n');
  const { isStoryLogEntry, countNewStoryEntries } = new Function(`${src}; return { isStoryLogEntry, countNewStoryEntries };`)();
  assert.equal(isStoryLogEntry({ event: 'Story foto · Read + Reaction ✓ · 🐸 · delay 2.5 dtk' }), true);
  assert.equal(isStoryLogEntry({ details: { kind: 'story' }, event: 'Auto Read Story' }), true);
  assert.equal(isStoryLogEntry({ event: 'Bot dimulai pada mode Read Only + ReadSW' }), false);
  assert.equal(isStoryLogEntry({ event: 'Perangkat WhatsApp tertaut' }), false);
  assert.equal(isStoryLogEntry({ event: 'Story gagal dibaca' }), false, 'story gagal masuk kategori perhatian, bukan story');
  const logs = [
    { id: 'a', createdAt: '2026-11-20T00:00:00.000Z', event: 'Story foto · Read + Reaction ✓' },
    { id: 'b', createdAt: '2026-11-20T00:01:00.000Z', event: 'Bot dimulai pada mode Read Only + ReadSW' },
    { id: 'c', createdAt: '2026-11-20T00:02:00.000Z', event: 'Story foto · Read + Reaction ✓ · 💚' },
  ];
  assert.equal(countNewStoryEntries(logs, 'a'), 1, 'hanya story setelah penanda yang dihitung');
  assert.equal(countNewStoryEntries(logs, 'c'), 0, 'tidak ada yang baru setelah entri terakhir');
  assert.equal(countNewStoryEntries(logs, 'tidak-ada'), 0, 'penanda hilang (log bergeser) berarti tidak ditebak — angka tidak melonjak');
  assert.equal(countNewStoryEntries(logs, null), 0, 'tanpa penanda tidak ada yang dihitung');
});

test('badge Log Bot: angka tersimpan per akun dan pulih setelah refresh', async () => {
  const js = await read('public/app.js');
  const src = [
    extractFunction(js, 'privateLogUnreadStorageKey'),
    extractFunction(js, 'privateLogCountedStorageKey'),
    extractFunction(js, 'loadPrivateLogUnreadCount'),
    extractFunction(js, 'savePrivateLogUnreadCount'),
    extractFunction(js, 'loadPrivateLogCountedIdentity'),
    extractFunction(js, 'savePrivateLogCountedIdentity'),
  ].join('\n');
  // Simulasi storage per akun: currentUser bisa berganti, window lokal.
  let currentUser = { id: '02059969-9feb-4e0f-ae09-c70c358704a7' };
  const store = new Map();
  const window = { localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) } };
  const fns = eval(`${src}; ({ privateLogUnreadStorageKey, privateLogCountedStorageKey, loadPrivateLogUnreadCount, savePrivateLogUnreadCount, loadPrivateLogCountedIdentity, savePrivateLogCountedIdentity })`);
  // Angka 1 yang sudah tampil sebelum refresh harus kembali setelah refresh.
  fns.savePrivateLogUnreadCount(1);
  assert.equal(fns.loadPrivateLogUnreadCount(), 1, 'angka 1 sebelum refresh harus pulih setelah refresh');
  // Story bertambah: angka naik dan tetap tersimpan.
  fns.savePrivateLogUnreadCount(3);
  assert.equal(fns.loadPrivateLogUnreadCount(), 3, 'angka bertambah saat story bertambah');
  // Tanpa batas: angka berapa pun tersimpan apa adanya supaya setelah
  // refresh tetap tampil angka aslinya, bukan 99+.
  fns.savePrivateLogUnreadCount(150);
  assert.equal(fns.loadPrivateLogUnreadCount(), 150, 'angka di atas 99 tetap tersimpan apa adanya');
  fns.savePrivateLogUnreadCount(1500);
  assert.equal(fns.loadPrivateLogUnreadCount(), 1500, 'angka besar tidak lagi dipotong');
  fns.savePrivateLogUnreadCount(0);
  assert.equal(fns.loadPrivateLogUnreadCount(), 0, 'angka nol setelah halaman Log Bot dibuka');
  // Penanda terakhir yang dihitung ikut tersimpan (supaya tidak dihitung dua kali).
  fns.savePrivateLogCountedIdentity('entry-123');
  assert.equal(fns.loadPrivateLogCountedIdentity(), 'entry-123', 'penanda terakhir tersimpan');
  // Per akun: akun lain tidak melihat angka akun ini.
  const keyA = fns.privateLogUnreadStorageKey();
  currentUser = { id: 'akun-lain' };
  assert.notEqual(fns.privateLogUnreadStorageKey(), keyA, 'kunci storage berbeda per akun');
  assert.equal(fns.loadPrivateLogUnreadCount(), 0, 'akun lain mulai dari nol');
  assert.notEqual(fns.privateLogCountedStorageKey(), 'readsw-log-bot-counted-02059969-9feb-4e0f-ae09-c70c358704a7', 'kunci penanda berbeda per akun');
});

test('badge Log Bot: refresh tidak menghapus badge, hanya masuk ke Log Bot yang menghapus', async () => {
  const js = await read('public/app.js');
  // Pemulihan halaman awal setelah reload tidak boleh menandai sudah dilihat.
  assert.ok(js.includes('setWorkspacePage(initialPage, false, { markLogSeen: false, markChatSeen: false, markInfoUpdateSeen: false })'), 'renderLinkGate harus memulihkan halaman awal tanpa menandai log sudah dilihat');
  const page = sliceBetween(js, 'function setWorkspacePage(page', "if (page === 'infoupdate') {");
  assert.ok(page.includes('options.markLogSeen === false'), 'masuk activity harus membedakan pemulihan setelah refresh dengan pindah halaman biasa');
  assert.ok(page.includes('privateLogRestoredActivitySession = true'), 'pemulihan setelah refresh harus menandai sesi restore');
  assert.ok(page.includes('markPrivateLogSeen();'), 'pindah biasa ke activity tetap menandai log sudah dilihat');
  const load = sliceBetween(js, 'async function loadPairingLogs() {', '\ndocument.querySelector(\'.avatar-tabs\')');
  assert.ok(load.includes('privateLogRestoredActivitySession'), 'pemuat log harus menghormati sesi restore setelah refresh');
  assert.ok(load.includes("if (activeWorkspacePage === 'activity' && !privateLogRestoredActivitySession) {"), 'selama sesi restore, pemuat log tidak boleh mereset angka');
});

test('badge Log Bot: tampil saat story masuk di luar halaman, hilang saat halaman dibuka', async () => {
  const js = await read('public/app.js');
  const badge = extractFunction(js, 'renderPrivateLogBadge');
  assert.ok(badge.includes("document.querySelector('#private-log-nav')"), 'badge menempel di menu Log Bot');
  assert.ok(badge.includes("badge.className = 'nav-badge'"), 'badge memakai gaya nav-badge yang sama dengan Info Update');
  assert.ok(badge.includes('badge.textContent = String(privateLogUnreadStoryCount);'), 'badge menampilkan angka asli tanpa batas');
  assert.ok(!badge.includes("'99+'"), 'badge tidak lagi dibatasi 99+');
  assert.ok(badge.includes('badge?.remove()'), 'badge dihapus saat hitungan nol');
  const markSeen = extractFunction(js, 'markPrivateLogSeen');
  assert.ok(markSeen.includes('privateLogUnreadStoryCount = 0'), 'membuka halaman mereset hitungan');
  assert.ok(markSeen.includes('savePrivateLogUnreadCount(0)'), 'membuka halaman menyimpan angka nol');
  assert.ok(markSeen.includes('savePrivateLogCountedIdentity'), 'membuka halaman menyimpan penanda sudah dilihat');
  assert.ok(markSeen.includes('renderPrivateLogBadge(0)'), 'membuka halaman menghapus badge');
  const load = sliceBetween(js, 'async function loadPairingLogs() {', '\ndocument.querySelector(\'.avatar-tabs\')');
  assert.ok(load.includes('loadPrivateLogUnreadCount()'), 'angka badge dipulihkan dari storage per akun sebelum fetch');
  assert.ok(load.includes('loadPrivateLogCountedIdentity()'), 'penanda terakhir dibaca dari storage per akun');
  assert.ok(load.includes('privateLogFirstLoadAfterRestore'), 'muat pertama setelah refresh menghitung story selagi panel tertutup');
  assert.ok(load.includes('countNewStoryEntries(logs, privateLogCountedIdentity)'), 'pemuat log menghitung story baru dari penanda terakhir');
  assert.ok(load.includes("if (activeWorkspacePage === 'activity' && !privateLogRestoredActivitySession) {"), 'story hanya menambah angka saat pengguna tidak di halaman Log Bot, kecuali sesi restore setelah refresh');
  assert.ok(load.includes('savePrivateLogUnreadCount(privateLogUnreadStoryCount)'), 'angka baru disimpan supaya refresh tidak menghilangkan');
  assert.ok(load.includes('savePrivateLogCountedIdentity(privateLogCountedIdentity)'), 'penanda disimpan tiap pemuatan supaya tidak dihitung dua kali');
  assert.ok(load.includes('privateLogCountedIdentity = latestIdentity;'), 'penanda maju tiap pemuatan supaya tidak dihitung dua kali');
  const page = sliceBetween(js, 'function setWorkspacePage(page', "if (page === 'infoupdate') {");
  assert.ok(page.includes('markPrivateLogSeen();'), 'masuk halaman activity harus menandai log sudah dilihat');
});
