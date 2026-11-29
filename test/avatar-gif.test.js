// Avatar GIF bergerak + avatar kosong ala Facebook:
// - 12 GIF bawaan cewek (gif-01..gif-12, di public/avatars/gif/, maks 1 MB)
//   dipilih lewat tombol Gambar/GIF di pemilih avatar, ikut filter cowok/cewek.
// - Semua tampilan avatar (profil, menu, member, Rank Bot, Obrolan, Data Akun,
//   pemilih akun, kartu lupa sandi) memakai helper avatarPresetSrc yang sama.
// - Akun baru daftar langsung tanpa foto (avatar 'none', placeholder siluet
//   seperti Facebook) dan bisa dikosongkan lagi lewat tombol Kosongkan avatar.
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
  assert.ok(start >= 0, `fungsi ${name} harus ada di app.js`);
  let depth = 0;
  for (let i = start; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`fungsi ${name} tidak tertutup`);
}

test('klien: avatarPresetSrc memetakan GIF ke /avatars/gif, gambar ke .webp, kosong ke placeholder', () => {
  const src = eval(`(${extractFunction(appJs, 'avatarPresetSrc').replace('function avatarPresetSrc', 'function')})`);
  const isPreset = eval(`(${extractFunction(appJs, 'isAvatarPreset').replace('function isAvatarPreset', 'function')})`);
  assert.equal(src('gif-01'), '/avatars/gif/gif-01.gif', 'gif-01 harus ke folder gif');
  assert.equal(src('gif-12'), '/avatars/gif/gif-12.gif', 'gif-12 harus ke folder gif');
  assert.equal(src('gif-48'), '/avatars/gif/gif-48.gif', 'gif-48 harus ke folder gif');
  assert.equal(src('avatar-05'), '/avatars/avatar-05.webp', 'avatar gambar tetap .webp');
  assert.equal(src('avatar-48'), '/avatars/avatar-48.webp', 'avatar-48 tetap .webp');
  assert.equal(src('none'), '/avatars/avatar-none.svg', 'avatar kosong harus ke placeholder siluet');
  assert.equal(src('avatar-99'), '/avatars/avatar-01.webp', 'preset tidak dikenal jatuh ke avatar-01');
  assert.equal(src('gif-49'), '/avatars/avatar-01.webp', 'gif di luar 01..48 jatuh ke avatar-01');
  assert.equal(src(''), '/avatars/avatar-01.webp', 'avatar kosong string jatuh ke avatar-01');
  assert.equal(isPreset('gif-03'), true, 'gif-03 adalah preset valid');
  assert.equal(isPreset('avatar-48'), true, 'avatar-48 adalah preset valid');
  assert.equal(isPreset('none'), true, 'none adalah nilai avatar valid');
  assert.equal(isPreset('avatar-49'), false, 'avatar-49 bukan preset');
  assert.equal(isPreset('gif-13'), true, 'gif-13 adalah preset valid');
  assert.equal(isPreset('gif-48'), true, 'gif-48 adalah preset valid');
  assert.equal(isPreset('gif-49'), false, 'gif-49 bukan preset');
  assert.equal(isPreset(''), false, 'string kosong bukan preset');
  // Semua tampilan avatar harus lewat helper yang sama: konstruksi
  // /avatars/${preset}.webp hanya boleh ada SEKALI, di dalam avatarPresetSrc.
  assert.equal((appJs.match(/\/avatars\/\$\{preset\}\.webp/g) || []).length, 1, 'konstruksi .webp inline hanya boleh ada di dalam avatarPresetSrc');
  assert.ok(appJs.includes('avatarImage.src = avatarPresetSrc(selectedAvatar);'), 'render daftar member harus pakai helper');
  assert.ok(appJs.includes('return avatarPresetSrc(selectedAvatar);'), 'Rank Bot harus pakai helper');
  assert.ok(appJs.includes('return avatarPresetSrc(message.avatar);'), 'Obrolan harus pakai helper');
  assert.ok(appJs.includes('return avatarPresetSrc(account.avatar);'), 'pemilih akun tersimpan dan Data Akun harus pakai helper');
  assert.ok(appJs.includes("image.src = user.avatar === 'none' ? '/avatars/avatar-none.svg'"), 'applyAvatar harus jatuh ke placeholder bila avatar kosong');
  assert.ok(appJs.includes("'Belum ada avatar. Pilih salah satu di bawah atau unggah fotomu.'"), 'applyAvatar harus memberi catatan kosong untuk avatar none');
});

test('pemilih avatar: tombol Gambar/GIF + 48 GIF (24 cowok, 24 cewek) + kosongkan + empty state', () => {
  const gifButtons = [...html.matchAll(/data-avatar-preset="(gif-\d+)"/g)].map((m) => m[1]);
  const expectedGifs = Array.from({ length: 48 }, (_, i) => `gif-${String(i + 1).padStart(2, '0')}`);
  assert.deepEqual(gifButtons, expectedGifs, 'harus ada tepat 48 tombol GIF gif-01..gif-48');
  for (const pid of gifButtons) {
    const button = html.slice(html.indexOf(`data-avatar-preset="${pid}"`), html.indexOf(`data-avatar-preset="${pid}"`) + 400);
    const expectedGender = (Number(pid.slice(4)) >= 13 && Number(pid.slice(4)) <= 36) ? 'male' : 'female';
    assert.ok(button.includes(`data-avatar-gender="${expectedGender}"`), `${pid} harus ${expectedGender === 'male' ? 'cowok' : 'cewek'}`);
    assert.ok(button.includes('data-avatar-kind="gif"'), `${pid} harus bertanda jenis gif`);
    assert.ok(button.includes(`/avatars/gif/${pid}.gif`), `${pid} harus memuat file gif-nya`);
  }
  assert.ok(!html.includes('data-avatar-preset="gif-49"'), 'tidak ada gif-49');
  assert.equal([...html.matchAll(/data-avatar-preset="gif-\d+"[^>]*data-avatar-gender="male"/g)].length, 24, 'GIF cowok harus 24');
  assert.equal([...html.matchAll(/data-avatar-preset="gif-\d+"[^>]*data-avatar-gender="female"/g)].length, 24, 'GIF cewek harus 24');
  const names = [...html.matchAll(/data-avatar-preset="gif-\d+"[^>]*><img[^>]*><span class="avatar-choice-name">([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.equal(new Set(names).size, 48, 'nama 48 GIF harus berbeda semua');
  assert.ok(!names.includes('Momo'), 'nama GIF tidak boleh bentrok dengan preset gambar (Momo sudah dipakai avatar-??)');
  assert.equal((html.match(/data-avatar-preset="avatar-\d+"/g) || []).length, 48, 'tetap 48 tombol gambar');
  assert.ok(html.includes('96 avatar anime 2D'), 'judul pemilih harus menyebut 96 avatar');
  assert.ok(html.includes('aria-label="96 pilihan avatar anime"'), 'label grup pemilih harus 96 pilihan');
  assert.ok(html.includes('data-avatar-kind="img"'), 'harus ada tab Gambar');
  assert.ok(html.includes('data-avatar-kind="gif"'), 'harus ada tab GIF');
  assert.ok(html.includes('class="avatar-kind-tabs"'), 'tab jenis avatar harus ada');
  assert.ok(html.includes('id="avatar-clear"'), 'harus ada tombol Kosongkan avatar');
  assert.ok(html.includes('id="avatar-empty"'), 'harus ada pesan kosong saat filter tidak ada hasil');
  assert.ok(html.includes('Tidak ada avatar yang cocok dengan filter ini.'), 'pesan kosong harus generik karena GIF cowok dan cewek sudah ada');
  assert.ok(appJs.includes('function applyAvatarFilters()'), 'harus ada fungsi filter gabungan jenis+gender');
  assert.ok(appJs.includes('AVATAR_KIND_COUNTS'), 'hitungan tab gender harus berubah mengikuti jenisnya');
  assert.ok(appJs.includes("gif: { all: 48, male: 24, female: 24 }"), 'hitungan GIF harus 48 semua, 24 cowok, 24 cewek');
  assert.ok(appJs.includes("img: { all: 48, male: 24, female: 24 }"), 'hitungan Gambar harus 48/24/24');
  assert.ok(appJs.includes("avatar: 'none'"), 'tombol Kosongkan harus menyimpan avatar none');
  assert.ok(css.includes('.avatar-kind-tabs'), 'tab jenis avatar harus punya gaya');
  assert.ok(css.includes('.avatar-kind-tab.is-active'), 'tab jenis aktif harus punya gaya');
  assert.ok(css.includes('.avatar-clear-button'), 'tombol Kosongkan harus punya gaya');
  assert.ok(css.includes('.avatar-empty'), 'pesan kosong harus punya gaya');
  // File GIF: ada semua, maks 1 MB, format GIF asli, beranimasi.
  for (let i = 1; i <= 48; i += 1) {
    const pid = `gif-${String(i).padStart(2, '0')}`;
    const file = fs.readFileSync(path.join(sourceRoot, 'public/avatars/gif', `${pid}.gif`));
    assert.ok(file.length <= 1024 * 1024, `${pid} harus maks 1 MB (ini ${file.length} byte)`);
    assert.ok(file.subarray(0, 6).toString('ascii').startsWith('GIF'), `${pid} harus file GIF asli`);
    const frames = file.toString('latin1').split('\x21\xf9\x04').length - 1;
    assert.ok(frames >= 1, `${pid} harus beranimasi (minimal 1 frame)`);
  }
  const placeholder = fs.readFileSync(path.join(sourceRoot, 'public/avatars/avatar-none.svg'), 'utf8');
  assert.ok(placeholder.includes('<svg'), 'placeholder avatar kosong harus SVG');
  assert.ok(placeholder.includes('<circle'), 'placeholder harus bergambar siluet orang');
});

test('server: GIF diterima sebagai preset, akun baru langsung kosong', () => {
  assert.ok(serverJs.includes('function sanitizeAvatar(value)'), 'server harus punya sanitizeAvatar');
  assert.ok(serverJs.includes("if (value === 'none') return 'none';"), 'sanitizeAvatar harus mempertahankan none');
  assert.ok(serverJs.includes("...Array.from({ length: 48 }, (_, index) => `gif-${String(index + 1).padStart(2, '0')}`)"), 'AVATAR_PRESETS harus berisi gif-01..gif-48');
  assert.ok(serverJs.includes("avatar !== 'none' && !AVATAR_PRESETS.has(avatar)"), 'PATCH /api/me harus mengizinkan none selain preset');
  assert.ok(serverJs.includes("displayName: input.displayName, avatar: 'none', role: input.role"), 'pendaftaran baru harus langsung avatar none');
  assert.ok(serverJs.includes("displayName, avatar: 'none', role: 'admin'"), 'admin bootstrap baru harus langsung avatar none');
  assert.ok(serverJs.includes("['/avatars/avatar-none.svg', ['avatars/avatar-none.svg', 'image/svg+xml; charset=utf-8']]"), 'placeholder avatar kosong harus tersaji sebagai aset statis');
  assert.ok(serverJs.includes("`/avatars/gif/${id}.gif`, [`avatars/gif/${id}.gif`, 'image/gif']"), 'GIF avatar harus tersaji sebagai aset statis');
  assert.ok(!serverJs.includes("avatar: user.avatar === 'uploaded' ? 'uploaded' : AVATAR_PRESETS.has(user.avatar) ? user.avatar : 'avatar-01'"), 'publicUser tidak boleh lagi memakai sanitasi inline yang menghapus none/gif');
});

function fixtureUser(username, email, role, password, avatar = 'avatar-01') {
  const salt = randomBytes(16).toString('hex');
  const passwordHash = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex');
  return { id: randomUUID(), username, email, displayName: username, avatar, role, salt, passwordHash, verified: true, createdAt: new Date().toISOString() };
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

test('server: PATCH avatar GIF/none tersimpan dan tampil; file GIF tersaji', { timeout: 60_000 }, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'readsw-avatar-gif-test-'));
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
    const memberNone = fixtureUser('fixturenone', 'fixturenone@example.test', 'member', memberPassword, 'none');
    await writeFile(path.join(dataDir, 'store.json'), JSON.stringify({
      users: [admin, member, memberNone], pendingRegistrations: [], bots: [], sessions: [], pairingLogs: [], loginHistory: [],
    }));
    const port = await unusedPort();
    const base = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, [path.join(root, 'server/index.js')], {
      cwd: root,
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), PANEL_DATA_DIR: 'runtime-data', SESSION_SECRET: randomBytes(48).toString('base64url'), NODE_ENV: 'test', BOOTSTRAP_ADMIN_USERNAME: 'fixtureadmin' },
      stdio: 'ignore',
    });
    for (let i = 0; i < 40; i += 1) {
      try {
        const response = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(500) });
        if (response.ok) break;
      } catch {}
      await wait(250);
    }
    const login = await jsonRequest(base, '/api/auth/login', { method: 'POST', body: { identifier: 'fixturemember', password: memberPassword } });
    assert.equal(login.status, 200, 'login member harus berhasil');
    const cookie = login.cookie;
    assert.ok(cookie, 'login harus memberi cookie sesi');

    const gif = await jsonRequest(base, '/api/me', { method: 'PATCH', body: { avatar: 'gif-03' }, cookie });
    assert.equal(gif.status, 200, 'PATCH avatar gif-03 harus diterima');
    assert.equal(gif.payload.user.avatar, 'gif-03', 'avatar tersimpan harus gif-03');
    const me = await jsonRequest(base, '/api/me', { cookie });
    assert.equal(me.payload.user.avatar, 'gif-03', 'GET /api/me harus menampilkan gif-03, bukan jatuh ke avatar-01');

    const gifFile = await fetch(`${base}/avatars/gif/gif-03.gif`);
    assert.equal(gifFile.status, 200, 'file gif-03 harus tersaji dari server');
    assert.match(gifFile.headers.get('content-type') || '', /image\/gif/, 'file gif harus bertipe image/gif');
    assert.equal((await gifFile.arrayBuffer()).byteLength, fs.readFileSync(path.join(sourceRoot, 'public/avatars/gif/gif-03.gif')).length, 'isi file gif harus sama dengan yang di disk');

    const none = await jsonRequest(base, '/api/me', { method: 'PATCH', body: { avatar: 'none' }, cookie });
    assert.equal(none.status, 200, 'PATCH avatar none harus diterima');
    assert.equal(none.payload.user.avatar, 'none', 'avatar tersimpan harus none');
    const meNone = await jsonRequest(base, '/api/me', { cookie });
    assert.equal(meNone.payload.user.avatar, 'none', 'GET /api/me harus menampilkan none, bukan jatuh ke avatar-01');

    const bad = await jsonRequest(base, '/api/me', { method: 'PATCH', body: { avatar: 'avatar-99' }, cookie });
    assert.equal(bad.status, 400, 'PATCH avatar-99 harus ditolak');
    const gif13 = await jsonRequest(base, '/api/me', { method: 'PATCH', body: { avatar: 'gif-13' }, cookie });
    assert.equal(gif13.status, 200, 'PATCH avatar gif-13 (cowok) harus diterima');
    assert.equal(gif13.payload.user.avatar, 'gif-13', 'avatar tersimpan harus gif-13');
    const badGif = await jsonRequest(base, '/api/me', { method: 'PATCH', body: { avatar: 'gif-49' }, cookie });
    assert.equal(badGif.status, 400, 'PATCH gif-49 harus ditolak');

    const loginNone = await jsonRequest(base, '/api/auth/login', { method: 'POST', body: { identifier: 'fixturenone', password: memberPassword } });
    assert.equal(loginNone.status, 200, 'login akun none harus berhasil');
    const meStoredNone = await jsonRequest(base, '/api/me', { cookie: loginNone.cookie });
    assert.equal(meStoredNone.payload.user.avatar, 'none', 'akun yang tersimpan none harus tetap none di /api/me');

    // Unggah GIF biner: file asli tersimpan dan tersaji sebagai image/gif.
    const gifBytes = fs.readFileSync(path.join(sourceRoot, 'public/avatars/gif/gif-03.gif'));
    const uploaded = await rawAvatarUpload(base, cookie, gifBytes, 'image/gif');
    assert.equal(uploaded.status, 200, 'unggah GIF harus diterima');
    assert.equal(uploaded.payload.user.avatar, 'uploaded', 'avatar harus jadi uploaded setelah unggah GIF');
    assert.equal(uploaded.payload.user.avatarMime, 'image/gif', 'mime tersimpan harus image/gif');
    const served = await fetch(`${base}/api/me/avatar`, { headers: { Cookie: cookie } });
    assert.equal(served.status, 200, 'avatar GIF unggahan harus tersaji');
    assert.match(served.headers.get('content-type') || '', /image\/gif/, 'avatar GIF unggahan harus bertipe image/gif');
    assert.equal((await served.arrayBuffer()).byteLength, gifBytes.length, 'isi GIF tersaji harus sama dengan yang diunggah');
    // PNG yang dikirim sebagai image/gif harus ditolak (isi tidak cocok).
    const pngAsGif = await rawAvatarUpload(base, cookie, fs.readFileSync(path.join(sourceRoot, 'public/avatars/avatar-01.webp')), 'image/gif');
    assert.equal(pngAsGif.status, 400, 'webp yang dikirim sebagai image/gif harus ditolak');
    // GIF di atas 1 MB harus ditolak dengan 413.
    const tooBig = await rawAvatarUpload(base, cookie, Buffer.concat([gifBytes, Buffer.alloc(300 * 1024)]), 'image/gif');
    assert.equal(tooBig.status, 413, 'GIF di atas 1 MB harus ditolak');
  } finally {
    if (child) child.kill('SIGTERM');
    await rm(temp, { recursive: true, force: true });
  }
});

test('unggah avatar dipisah: Unggah Image (gambar diam) dan Unggah GIF (animasi tetap)', () => {
  // Dua tombol, bukan satu: salah tombol = notifikasi lucu di tengah layar.
  assert.ok(html.includes('id="avatar-upload-image"'), 'harus ada input Unggah Image');
  assert.ok(html.includes('id="avatar-upload-gif"'), 'harus ada input Unggah GIF');
  assert.ok(!html.includes('id="avatar-upload"'), 'input unggah tunggal yang lama harus sudah diganti');
  assert.ok(html.includes('>Unggah Image<'), 'label tombol harus "Unggah Image"');
  assert.ok(html.includes('>Unggah GIF<'), 'label tombol harus "Unggah GIF"');
  const imageInput = html.slice(html.indexOf('id="avatar-upload-image"'), html.indexOf('id="avatar-upload-image"') + 200);
  assert.ok(imageInput.includes('accept="image/png,image/jpeg,image/webp,image/avif"'), 'Unggah Image hanya menerima gambar diam');
  assert.ok(!imageInput.includes('image/gif'), 'Unggah Image tidak boleh menerima gif di pemilih file');
  const gifInput = html.slice(html.indexOf('id="avatar-upload-gif"'), html.indexOf('id="avatar-upload-gif"') + 200);
  assert.ok(gifInput.includes('accept="image/gif"'), 'Unggah GIF hanya menerima gif');
  assert.ok(appJs.includes('function detectAvatarFileType(file)'), 'harus ada pendeteksi jenis file dari magic bytes');
  assert.ok(appJs.includes("ascii(0, 6) === 'GIF87a'") && appJs.includes("ascii(0, 6) === 'GIF89a'"), 'pendeteksi harus mengenali header GIF87a/GIF89a');
  assert.ok(appJs.includes('function handleAvatarUpload(file, kind)'), 'harus ada handler unggah bersama untuk Image dan GIF');
  assert.ok(appJs.includes("title: 'Eh, itu bukan GIF!'"), 'gambar diam ke Unggah GIF harus ditegur dengan notifikasi lucu');
  assert.ok(appJs.includes("title: 'Eh, itu GIF!'"), 'GIF ke Unggah Image harus ditegur dengan notifikasi lucu');
  assert.ok(appJs.includes("title: 'GIF-nya kegedean!'"), 'GIF di atas 1 MB harus ditegur dengan notifikasi lucu');
  assert.ok(appJs.includes('MAX_AVATAR_GIF_BYTES = 1 * 1024 * 1024'), 'batas GIF unggahan harus 1 MB');
  assert.ok(appJs.includes("headers: { 'Content-Type': 'image/gif' }"), 'unggah GIF harus mengirim file aslinya sebagai image/gif');
  const uploadJs = fs.readFileSync(path.join(sourceRoot, 'server/avatar-upload.js'), 'utf8');
  assert.ok(uploadJs.includes("mime: 'image/gif'"), 'server harus menerima format image/gif di avatar-upload');
  assert.ok(uploadJs.includes("image.toString('ascii', 0, 6) === 'GIF87a'"), 'server harus memeriksa header GIF87a');
  assert.ok(serverJs.includes('MAX_AVATAR_GIF_BYTES = 1 * 1024 * 1024'), 'server harus punya batas 1 MB untuk GIF');
  assert.ok(serverJs.includes("? MAX_AVATAR_GIF_BYTES : MAX_AVATAR_BYTES"), 'POST avatar harus memakai batas 1 MB untuk GIF dan 100 KB untuk gambar diam');
  assert.equal((serverJs.match(/'image\/gif'\]\.includes\(/g) || []).length, 3, 'ketiga endpoint penyaji avatar unggahan harus mengizinkan image/gif');
  // Tombol unggah mengikuti tab jenisnya: di tab Gambar hanya Unggah Image,
  // di tab GIF hanya Unggah GIF — jangan tampil berbarengan.
  assert.ok(html.includes('data-avatar-upload-kind="img">Unggah Image<'), 'tombol Unggah Image harus bertanda jenis img');
  assert.ok(html.includes('data-avatar-upload-kind="gif">Unggah GIF<'), 'tombol Unggah GIF harus bertanda jenis gif');
  assert.ok(appJs.includes("document.querySelectorAll('[data-avatar-upload-kind]').forEach((button) => {"), 'applyAvatarFilters harus mengatur tombol unggah');
  assert.ok(appJs.includes('button.hidden = button.dataset.avatarUploadKind !== avatarKindFilter;'), 'tombol unggah yang jenisnya beda dengan tab aktif harus disembunyikan');
});

async function rawAvatarUpload(base, cookie, bytes, contentType) {
  const response = await fetch(`${base}/api/me/avatar`, {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': contentType, Cookie: cookie || '' },
    body: bytes,
    signal: AbortSignal.timeout(5000),
  });
  const text = await response.text();
  let payload = null;
  try { payload = JSON.parse(text); } catch {}
  return { status: response.status, payload, contentType: response.headers.get('content-type') || '', bytes: payload ? null : Buffer.from(text, 'latin1') };
}
