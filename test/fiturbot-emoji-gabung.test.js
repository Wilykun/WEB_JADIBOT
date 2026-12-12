// Emoji Single & Emoji Gabung di Fitur Bot, mengikuti ReadSwEsm_V1:
// Single = satu grapheme, Gabung = beberapa grapheme dalam satu string
// yang dikirim sebagai satu reaksi. Kategori ditentukan dari jumlah
// grapheme, jadi daftar lama otomatis semuanya Single dan tidak ada data
// yang hilang. Tab lama (emojiPoolVersion 2) tidak boleh menghapus gabung.
// Seperti .emojiadd di bot, entri gabung boleh teks + emoji
// ("UANG MELEMAH 🐚") atau teks saja ("Uang melemah"); antar-entri
// dipisahkan koma/baris baru.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { cp, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { filterEmojiPoolByMode, normalizeEmojiMode } from '../server/emoji-mode.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function read(file) {
  return readFile(path.join(ROOT, file), 'utf8');
}

test('UI Fitur Bot: tab Emoji Single | Emoji Gabung, kolom tambah terpisah, penghitung, lihat semua', async () => {
  const html = await read('public/index.html');
  const js = await read('public/app.js');
  const css = await read('public/style.css');
  const server = await read('server/index.js');
  const worker = await read('server/pairing-manager.js');

  // Tab horizontal + panel per kategori + kolom tambah sendiri-sendiri.
  assert.ok(html.includes('data-emoji-tab="single"'), 'tab Emoji Single harus ada');
  assert.ok(html.includes('data-emoji-tab="gabung"'), 'tab Emoji Gabung harus ada');
  assert.ok(html.includes('id="story-emoji-panel-single"'), 'panel single harus ada');
  assert.ok(html.includes('id="story-emoji-panel-gabung"'), 'panel gabung harus ada');
  assert.ok(html.includes('id="story-emoji-grid"'), 'grid single harus ada');
  assert.ok(html.includes('id="story-emoji-gabung-grid"'), 'grid gabung harus ada');
  assert.ok(html.includes('id="story-emoji-input"'), 'kolom tambah single harus ada');
  assert.ok(html.includes('id="story-emoji-gabung-input"'), 'kolom tambah gabung harus terpisah');
  assert.ok(html.includes('id="story-emoji-gabung-add"'), 'tombol tambah gabung harus ada');
  assert.ok(html.includes('id="story-emoji-view-all"'), 'tombol Lihat semua harus ada');

  // Penghitung single/gabung/total + jumlah di tab.
  assert.ok(html.includes('id="story-emoji-count"'), 'penghitung harus ada');
  assert.ok(html.includes('id="story-emoji-single-count"'), 'jumlah single di tab harus ada');
  assert.ok(html.includes('id="story-emoji-gabung-count"'), 'jumlah gabung di tab harus ada');
  assert.ok(js.includes('Single: ${singles.length} · Gabung: ${gabung.length} · Total emoji: ${unique.length}'), 'penghitung harus menampilkan single, gabung, dan total');

  // Kategori dari jumlah grapheme; chip gabung tampil berkelompok [..].
  assert.ok(js.includes('function isGabungEmoji('), 'klasifikasi gabung harus ada di klien');
  assert.ok(js.includes('function parseEmojiInput('), 'parser kolom tambah (meniru _parseEmojiInput bot) harus ada');
  assert.ok(js.includes('function isValidEmojiEntry('), 'validator entri klien harus ada');
  assert.ok(!js.includes('Emoji gabung tidak ditemukan'), 'error lama yang menolak teks gabung harus hilang');
  assert.ok(html.includes('UANG MELEMAH 🐚'), 'teks bantuan gabung harus mencontohkan teks + emoji');
  assert.ok(html.includes('Tambahkan emoji, teks, atau gabungan di sini'), 'placeholder gabung harus jelas bisa emoji/teks/gabungan');
  assert.ok(html.includes('Tambahkan emoji di sini, boleh banyak sekaligus'), 'placeholder kolom tambah single harus jelas boleh banyak emoji');
  assert.ok(html.includes('Emoji saja, boleh banyak sekaligus'), 'bantuan kolom tambah single harus jelas emoji saja boleh banyak');
  assert.ok(!html.includes('Emoji saja, 1 emoji per entri'), 'bantuan kolom tambah single tidak boleh lagi bilang 1 emoji per entri');
  assert.ok(js.includes('function isSingleEmojiEntry('), 'predikat 1 emoji single harus ada');
  assert.ok(js.includes('function parseSingleEmojiInput('), 'parser kolom tambah Single (banyak emoji, teks ditolak) harus ada');
  assert.ok(js.includes('Kolom Single hanya untuk emoji; teks masuknya ke tab Gabung'), 'notifikasi penolakan teks di kolom Single harus akurat');
  assert.ok(js.includes('Edit entri Single hanya boleh 1 emoji'), 'notifikasi penolakan edit Single harus akurat');
  assert.ok(js.includes('sudah ada di daftarmu, tidak ditambahkan lagi'), 'notifikasi duplikat tambah harus menyebut entri dan menolak');
  assert.ok(js.includes('Edit ditolak supaya tidak duplikat'), 'notifikasi duplikat edit harus akurat');
  assert.ok(js.includes('duplicateEntries'), 'parser harus mencatat duplikat di dalam satu tempelan');
  assert.ok(js.includes('choice.textContent = gabung ? `[${emoji}]` : emoji'), 'chip gabung harus tampil berkelompok seperti format bot');
  assert.ok(js.includes('function showAllEmojiOverlay('), 'overlay Lihat semua harus ada');
  assert.ok(js.includes('emoji-all-remove'), 'tiap entri di overlay Lihat semua harus punya tombol × hapus');
  assert.ok(css.includes('.emoji-all-remove{'), 'gaya tombol × overlay harus ada');
  assert.ok(js.includes('emojiPoolVersion: 3'), 'klien harus mengirim versi 3');

  // Server: validator entri single+gabung, batas per kategori, penjaga tab lama.
  assert.ok(server.includes('function isGabungEmojiEntry('), 'validator gabung harus ada di server');
  assert.ok(server.includes('preserveGabungFromOldClient'), 'penjaga tab lama harus ada di server');
  assert.ok(server.includes('emojiPoolVersion: 3'), 'server harus menormalisasi ke versi 3');

  // Worker: pool single+gabung tidak terpotong di 12 lagi.
  assert.ok(worker.includes('.slice(0, 60)'), 'pool worker harus menampung single + gabung');
  assert.ok(!worker.includes('.slice(0, 12)'), 'cap pool lama 12 harus hilang');

  // CSS tab + chip gabung + overlay.
  assert.ok(css.includes('.emoji-tabs{'), 'gaya tab harus ada');
  assert.ok(css.includes('.emoji-choice-gabung{'), 'gaya chip gabung harus ada');
  assert.ok(css.includes('#story-emoji-gabung-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))'), 'grid gabung harus 3 kolom ke samping lalu turun');
  assert.ok(css.includes('#story-emoji-gabung-grid .emoji-choice-gabung{width:100%;min-width:0'), 'chip gabung harus ukuran biasa selebar kolomnya, bukan full-width besar');
  assert.ok(js.includes("row.className = kind === 'gabung' ? 'emoji-all-row emoji-all-row-gabung' : 'emoji-all-row'"), 'baris Gabung overlay harus punya kelas grid sendiri, Single tidak berubah');
  assert.ok(js.includes("group('Gabung', gabung, (emoji, index) => `${index + 1}:[${emoji}]`, 'gabung')"), 'penomoran Gabung overlay harus tetap');
  assert.ok(css.includes('.emoji-all-row-gabung{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))'), 'Gabung di overlay Lihat semua harus 3 kolom ke samping lalu turun');
  assert.ok(css.includes('.emoji-all-row-gabung .emoji-all-entry-gabung{display:flex;width:100%;min-width:0'), 'chip Gabung overlay harus ukuran biasa selebar kolomnya');
  assert.ok(css.includes('.emoji-all-row-gabung .emoji-all-entry-label{flex:1;min-width:0;overflow-wrap:anywhere'), 'teks panjang Gabung overlay harus membungkus di dalam chip');
  assert.ok(css.includes('.emoji-all-dialog{'), 'gaya overlay lihat semua harus ada');
  // Edit entri: pensil di chip, dialog edit, toast bawah sesudah tersimpan.
  assert.ok(js.includes('function showEditEmojiOverlay('), 'dialog edit entri harus ada');
  assert.ok(js.includes('emoji-edit'), 'tombol pensil edit di chip harus ada');
  assert.ok(js.includes('dataset.editEmoji'), 'pensil harus membawa entri yang diedit');
  assert.ok(js.includes('Perubahan tersimpan:'), 'toast notifikasi bawah sesudah edit tersimpan harus ada');
  // Hapus entri (grid Single/Gabung + overlay Lihat semua): toast bawah
  // menyebut entri yang dihapus dan hanya muncul sesudah tersimpan.
  assert.ok(js.includes('function emojiRemovedToast('), 'teks toast hapus entri harus ada');
  assert.ok(js.includes('dihapus. Perubahan tersimpan ke akun ini.'), 'toast hapus harus akurat menyebut tersimpan ke akun');
  assert.equal((js.match(/scheduleStorySettingsSave\(emojiRemovedToast\(emoji\)\)/g) || []).length, 2, 'hapus dari grid dan dari overlay sama-sama memunculkan toast bawah');
  assert.ok(css.includes('.emoji-edit{'), 'gaya tombol pensil harus ada');
  assert.ok(css.includes('.emoji-edit-dialog{'), 'gaya dialog edit harus ada');
  // Tombol × overlay harus jelas terlihat (besar + kontras), bukan samar.
  assert.ok(css.includes('.emoji-all-remove{width:22px;height:22px'), 'tombol × overlay harus cukup besar dan terlihat');

  // Pilihan mode aktivasi emoji: Single saja / Gabung saja / Keduanya.
  assert.ok(html.includes('data-emoji-mode="single"'), 'pilihan mode Single saja harus ada');
  assert.ok(html.includes('data-emoji-mode="gabung"'), 'pilihan mode Gabung saja harus ada');
  assert.ok(html.includes('data-emoji-mode="both"'), 'pilihan mode Keduanya harus ada');
  assert.ok(html.includes('id="story-emoji-mode-warning"'), 'petunjuk kategori terpilih kosong harus ada');
  assert.ok(js.includes('function syncEmojiModeUi('), 'sinkronisasi pemilih mode harus ada');
  assert.ok(js.includes('function emojiModeAllows('), 'predikat kategori aktif per mode harus ada');
  assert.ok(js.includes('bot tidak mengirim reaksi sampai ada Gabung aktif'), 'peringatan Gabung kosong harus akurat tanpa fallback');
  assert.ok(js.includes('belum aktif — ganti mode ke Gabung saja atau Keduanya'), 'petunjuk Gabung belum aktif pada mode Single harus ada');
  assert.ok(js.includes('Mode emoji ${EMOJI_MODE_LABELS[nextMode]} tersimpan ke akun ini.'), 'ganti mode harus ada notif bawah sesudah tersimpan');
  assert.ok(js.includes('data-botcontrol-emoji-mode') || js.includes('dataset.botcontrolEmojiMode'), 'editor Kontrol Bot harus menampilkan mode emoji akun');
  assert.ok(js.includes('defaultStorySettings'), 'klien harus memakai default dari server untuk akun tanpa profil bot');
  assert.ok(server.includes("emojiModeDefault: 'single'"), 'akun baru harus ditandai default Single saat pendaftaran');
  assert.ok(server.includes('function preserveEmojiMode('), 'tab lama tidak boleh mereset mode emoji');
  assert.ok(server.includes('function defaultEmojiModeForUser('), 'default mode per akun harus ada di server');
  assert.ok(worker.includes('filterEmojiPoolByMode(settings.emojiPool, settings.emojiMode)'), 'worker harus memfilter pool menurut mode tiap event story');
  assert.ok(css.includes('.emoji-mode-row{'), 'gaya pemilih mode harus ada');
  assert.ok(css.includes('.emoji-mode-button.is-active{'), 'mode aktif harus jelas terlihat');
  assert.ok(css.includes('.emoji-mode-warning{'), 'gaya peringatan mode harus ada');
});

test('pool worker mengikuti mode emoji, kategori kosong tanpa fallback', () => {
  const pool = ['💚', '🦉', '🐚🐚🐚', 'UANG MELEMAH 🐚', 'Uang melemah'];
  assert.deepEqual(filterEmojiPoolByMode(pool, 'single'), ['💚', '🦉'], 'mode Single hanya entri single aktif');
  assert.deepEqual(filterEmojiPoolByMode(pool, 'gabung'), ['🐚🐚🐚', 'UANG MELEMAH 🐚', 'Uang melemah'], 'mode Gabung hanya entri gabung aktif');
  assert.deepEqual(filterEmojiPoolByMode(pool, 'both'), pool, 'mode Keduanya semua entri aktif');
  assert.deepEqual(filterEmojiPoolByMode(['💚'], 'gabung'), [], 'Gabung kosong = pool kosong, tidak fallback ke Single');
  assert.deepEqual(filterEmojiPoolByMode(['🐚🐚🐚'], 'single'), [], 'Single kosong = pool kosong, tidak fallback ke Gabung');
  assert.equal(normalizeEmojiMode('aneh'), 'both', 'nilai tidak dikenal menjadi Keduanya');
  assert.equal(normalizeEmojiMode(undefined), 'both', 'tanpa field mode menjadi Keduanya');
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

const settings = (overrides = {}) => ({
  autoReaction: true, delayMinSeconds: 1, delayMaxSeconds: 20, randomDelay: true,
  emojiPoolVersion: 3, emojiOptions: ['💚'], emojiPool: ['💚'], ...overrides,
});
const putBot = (base, cookie, storySettings) => jsonRequest(base, '/api/bot', {
  method: 'PUT', cookie, body: { mode: 'readonly_readsw', label: 'Member bot', storySettings },
});

test('server menerima emoji gabung, menolak yang rusak, dan tab lama tidak menghapus gabung', { timeout: 30_000 }, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'readsw-emoji-gabung-test-'));
  const root = path.join(temp, 'project');
  const dataDir = path.join(root, 'runtime-data');
  const password = 'FixtureMember-Only-Password!';
  const secret = randomBytes(48).toString('base64url');
  let child;
  try {
    await mkdir(root, { recursive: true });
    await cp(path.join(ROOT, 'server'), path.join(root, 'server'), { recursive: true });
    await cp(path.join(ROOT, 'public'), path.join(root, 'public'), { recursive: true });
    await cp(path.join(ROOT, 'package.json'), path.join(root, 'package.json'));
    await symlink(path.join(ROOT, 'node_modules'), path.join(root, 'node_modules'), 'dir');
    await mkdir(dataDir, { recursive: true });
    const member = fixtureUser('fixturemember', 'fixturemember@example.test', 'member', password);
    // Data lama versi 2: 27 emoji single, belum ada gabung.
    const legacySingles = ['🐼', '🐸', '🦓', '🐴', '🦄', '🐔', '🐲', '🌭', '🍟', '🍔', '🍕', '🍤', '🍣', '🍃', '🌪️', '⛈️', '🌤️', '🌦️', '🗿', '🧼', '🧽', '⚙️', '🔩', '🧲', '🖥️', '💾', '💿'];
    await writeFile(path.join(dataDir, 'store.json'), JSON.stringify({
      users: [member], pendingRegistrations: [], sessions: [], pairingLogs: [], loginHistory: [],
      bots: [{
        id: randomUUID(), userId: member.id, label: 'Member bot', mode: 'readonly_readsw', online24: false,
        autoStart: false, runnerStatus: 'not_connected', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        storySettings: { autoReaction: true, delayMinSeconds: 1, delayMaxSeconds: 20, randomDelay: true, emojiPoolVersion: 2, emojiOptions: legacySingles, emojiPool: legacySingles },
      }],
    }));

    const port = await unusedPort();
    const base = `http://127.0.0.1:${port}`;
    const env = {
      ...process.env,
      HOST: '127.0.0.1', PORT: String(port), PANEL_DATA_DIR: 'runtime-data', SESSION_SECRET: secret, NODE_ENV: 'test',
      BOOTSTRAP_ADMIN_USERNAME: 'fixturemain',
    };
    child = spawn(process.execPath, [path.join(root, 'server/index.js')], { cwd: root, env, stdio: 'ignore' });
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

    const login = await jsonRequest(base, '/api/auth/login', { method: 'POST', body: { identifier: 'fixturemember', password } });
    assert.equal(login.status, 200, 'login member harus berhasil');
    const cookie = login.cookie;

    // Data lama terbaca utuh: 27 single, tanpa gabung karangan.
    const before = await jsonRequest(base, '/api/bot', { cookie });
    assert.equal(before.status, 200);
    assert.deepEqual(before.payload.bot.storySettings.emojiOptions, legacySingles, 'daftar lama harus utuh');

    // Tambah gabung di atas 27 single: batas per kategori, bukan total 30.
    const withGabung = await putBot(base, cookie, settings({
      emojiOptions: [...legacySingles, '🐚🐚🐚', '🦈🦈'],
      emojiPool: [...legacySingles, '🐚🐚🐚'],
    }));
    assert.equal(withGabung.status, 200, `simpan gabung harus berhasil: ${JSON.stringify(withGabung.payload)}`);
    assert.ok(withGabung.payload.bot.storySettings.emojiOptions.includes('🐚🐚🐚'), 'gabung harus tersimpan');
    assert.equal(withGabung.payload.bot.storySettings.emojiPoolVersion, 3);

    // Entri teks gabung diterima seperti .emojiadd di bot: teks saja,
    // teks + emoji, dan huruf biasa — semuanya kategori Gabung.
    const withText = await putBot(base, cookie, settings({
      emojiOptions: [...legacySingles, '🐚🐚🐚', '🦈🦈', 'UANG RUPIAH MELEMAH', 'UANG MELEMAH 🐚', 'abc', 'A'],
      emojiPool: [...legacySingles, '🐚🐚🐚', 'UANG RUPIAH MELEMAH'],
    }));
    assert.equal(withText.status, 200, `simpan entri teks gabung harus berhasil: ${JSON.stringify(withText.payload)}`);
    assert.ok(withText.payload.bot.storySettings.emojiOptions.includes('UANG RUPIAH MELEMAH'), 'teks saja harus tersimpan sebagai gabung');
    assert.ok(withText.payload.bot.storySettings.emojiOptions.includes('UANG MELEMAH 🐚'), 'teks + emoji harus tersimpan');
    assert.ok(withText.payload.bot.storySettings.emojiPool.includes('UANG RUPIAH MELEMAH'), 'teks gabung aktif harus tersimpan di pool');

    // Entri rusak tetap ditolak: gabung kepanjangan, karakter kontrol,
    // spasi di tepi, pool di luar daftar.
    const tooLong = await putBot(base, cookie, settings({ emojiOptions: ['💚', '🐚'.repeat(101)], emojiPool: ['💚'] }));
    assert.equal(tooLong.status, 400, 'gabung lebih dari 100 grapheme harus ditolak');
    const controlChar = await putBot(base, cookie, settings({ emojiOptions: ['💚', 'halo\u0007dunia'], emojiPool: ['💚'] }));
    assert.equal(controlChar.status, 400, 'entri berisi karakter kontrol harus ditolak');
    const untrimmed = await putBot(base, cookie, settings({ emojiOptions: ['💚', ' UANG BJIR '], emojiPool: ['💚'] }));
    assert.equal(untrimmed.status, 400, 'entri berspasi di tepi harus ditolak');
    const poolOutside = await putBot(base, cookie, settings({ emojiOptions: ['💚'], emojiPool: ['🐚🐚🐚'] }));
    assert.equal(poolOutside.status, 400, 'pool di luar daftar harus ditolak');

    // Tab lama (versi 2, hanya single) menyimpan: gabung tersimpan tidak hilang.
    const oldClient = await putBot(base, cookie, settings({
      emojiPoolVersion: 2,
      emojiOptions: legacySingles.slice(0, 26),
      emojiPool: legacySingles.slice(0, 26),
    }));
    assert.equal(oldClient.status, 200, 'simpan tab lama harus tetap berhasil');
    const afterOld = await jsonRequest(base, '/api/bot', { cookie });
    assert.ok(afterOld.payload.bot.storySettings.emojiOptions.includes('🐚🐚🐚'), 'gabung tidak boleh terhapus tab lama');
    assert.ok(afterOld.payload.bot.storySettings.emojiOptions.includes('🦈🦈'), 'gabung kedua tidak boleh terhapus tab lama');
    assert.ok(afterOld.payload.bot.storySettings.emojiOptions.includes('UANG RUPIAH MELEMAH'), 'gabung teks tidak boleh terhapus tab lama');
    assert.ok(afterOld.payload.bot.storySettings.emojiOptions.includes('UANG MELEMAH 🐚'), 'gabung teks + emoji tidak boleh terhapus tab lama');
    assert.ok(afterOld.payload.bot.storySettings.emojiPool.includes('🐚🐚🐚'), 'gabung aktif tidak boleh terhapus tab lama');
    assert.ok(afterOld.payload.bot.storySettings.emojiPool.includes('UANG RUPIAH MELEMAH'), 'gabung teks aktif tidak boleh terhapus tab lama');
    assert.equal(afterOld.payload.bot.storySettings.emojiOptions.length, 31, '26 single + 5 gabung');

    // Anti-duplikat server: PUT daftar penuh berisi dobel (tab basi)
    // disimpan tanpa duplikat, kemunculan pertama + urutan + aktif dijaga,
    // entri teks 1 karakter dan gabung teks tidak rusak.
    const withDuplicates = await putBot(base, cookie, settings({
      emojiOptions: ['💚', '💚', 'UANG BJIR', 'UANG BJIR', 'A', 'A', '🐚🐚🐚', '🐚🐚🐚'],
      emojiPool: ['💚', '💚', 'UANG BJIR', 'UANG BJIR'],
    }));
    assert.equal(withDuplicates.status, 200, `simpan berisi duplikat harus berhasil didedupe: ${JSON.stringify(withDuplicates.payload)}`);
    assert.deepEqual(withDuplicates.payload.bot.storySettings.emojiOptions, ['💚', 'UANG BJIR', 'A', '🐚🐚🐚'], 'emojiOptions harus tanpa duplikat, urutan kemunculan pertama');
    assert.deepEqual(withDuplicates.payload.bot.storySettings.emojiPool, ['💚', 'UANG BJIR'], 'emojiPool harus tanpa duplikat, status aktif dijaga');

    // Akun lama tanpa field mode: Keduanya (perilaku tidak berubah).
    const legacyMode = await jsonRequest(base, '/api/bot', { cookie });
    assert.equal(legacyMode.payload.bot.storySettings.emojiMode, 'both', 'akun lama tanpa field mode harus Keduanya');

    // Ganti mode tersimpan per akun.
    const gabungMode = await putBot(base, cookie, settings({
      emojiMode: 'gabung',
      emojiOptions: ['💚', '🐚🐚🐚'], emojiPool: ['💚', '🐚🐚🐚'],
    }));
    assert.equal(gabungMode.status, 200, `simpan mode Gabung harus berhasil: ${JSON.stringify(gabungMode.payload)}`);
    assert.equal(gabungMode.payload.bot.storySettings.emojiMode, 'gabung');

    // Tab lama yang belum mengenal emojiMode (field tidak dikirim)
    // tidak boleh mereset mode tersimpan.
    const oldTabSave = await putBot(base, cookie, settings({
      emojiOptions: ['💚', '🐚🐚🐚'], emojiPool: ['💚', '🐚🐚🐚'],
    }));
    assert.equal(oldTabSave.status, 200);
    assert.equal(oldTabSave.payload.bot.storySettings.emojiMode, 'gabung', 'tab lama tidak boleh mereset mode emoji');

    // Nilai mode tidak dikenal menjadi Keduanya.
    const unknownMode = await putBot(base, cookie, settings({
      emojiMode: 'aneh',
      emojiOptions: ['💚', '🐚🐚🐚'], emojiPool: ['💚', '🐚🐚🐚'],
    }));
    assert.equal(unknownMode.status, 200);
    assert.equal(unknownMode.payload.bot.storySettings.emojiMode, 'both', 'mode tidak dikenal harus menjadi Keduanya');

    // Kategori terpilih kosong tetap boleh disimpan (bot tidak bereaksi,
    // tidak fallback) — bukan error validasi.
    const emptyCategory = await putBot(base, cookie, settings({
      emojiMode: 'gabung',
      emojiOptions: ['💚'], emojiPool: ['💚'],
    }));
    assert.equal(emptyCategory.status, 200, `mode Gabung dengan Gabung kosong harus boleh disimpan: ${JSON.stringify(emptyCategory.payload)}`);
    assert.equal(emptyCategory.payload.bot.storySettings.emojiMode, 'gabung');

    // Akun yang baru pertama daftar: daftar standar awal hanya Single
    // (💚, Gabung kosong) dan default mode Single saja.
    const reg = await jsonRequest(base, '/api/auth/register', {
      method: 'POST',
      body: { username: 'memberbaru', email: 'memberbaru@example.test', password: 'MemberBaru-Sandi123!', role: 'user' },
    });
    assert.equal(reg.status, 201, `daftar akun baru harus berhasil: ${JSON.stringify(reg.payload)}`);
    const verify = await jsonRequest(base, '/api/auth/verify-registration', {
      method: 'POST', body: { identifier: 'memberbaru', code: reg.payload.verification.prompt },
    });
    assert.equal(verify.status, 200, `verifikasi akun baru harus berhasil: ${JSON.stringify(verify.payload)}`);
    const newCookie = verify.cookie;
    const newBot = await jsonRequest(base, '/api/bot', { cookie: newCookie });
    assert.equal(newBot.status, 200);
    assert.equal(newBot.payload.bot, null, 'akun baru belum punya profil bot');
    assert.deepEqual(newBot.payload.defaultStorySettings.emojiOptions, ['💚'], 'daftar standar awal akun baru hanya Single');
    assert.deepEqual(newBot.payload.defaultStorySettings.emojiPool, ['💚']);
    assert.equal(newBot.payload.defaultStorySettings.emojiMode, 'single', 'default mode akun baru harus Single saja');
    // Simpan pertama tanpa field mode (tab lama) tetap Single, bukan Keduanya.
    const newFirstSave = await putBot(base, newCookie, settings({
      emojiOptions: ['💚', '🐚🐚🐚'], emojiPool: ['💚', '🐚🐚🐚'],
    }));
    assert.equal(newFirstSave.status, 200);
    assert.equal(newFirstSave.payload.bot.storySettings.emojiMode, 'single', 'simpan pertama akun baru harus tetap Single saja');
  } finally {
    if (child && child.exitCode === null) child.kill();
    await rm(temp, { recursive: true, force: true });
  }
});
