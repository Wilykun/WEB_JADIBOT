// Riwayat login: perangkat harus terdeteksi dari browser yang login, bukan
// 'Tidak diketahui'. Penyebabnya: Cloudflare Worker menimpa header
// User-Agent jadi 'readsw-proxy/1.0' sebelum sampai ke panel, jadi parser
// server tidak pernah melihat UA asli. Perbaikan: klien mendeteksi
// perangkatnya sendiri (navigator.userAgentData / navigator.userAgent) dan
// mengirimnya di body login; server memakainya (dengan sanitasi) dan hanya
// memakai parser header sebagai fallback.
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

function runDetect(fakeNavigator) {
  const fn = extractFunction(appJs, 'detectDevice');
  const navigator = fakeNavigator;
  return eval(`${fn}; detectDevice();`);
}

const BRAVE_WINDOWS_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; SM-G998B Build/UP1A.231005.007) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36';
const ANDROID_K_UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1';
const FIREFOX_LINUX_UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0';

test('klien: detectDevice membaca perangkat asli dari browser', () => {
  assert.ok(appJs.includes('function detectDevice()'), 'harus ada fungsi detectDevice di klien');
  assert.ok(appJs.includes('navigator.userAgentData'), 'deteksi harus memakai userAgentData (merek asli, termasuk Brave)');
  // Brave di Windows: UA-nya identik dengan Chrome, merek asli hanya ada di userAgentData.
  assert.deepEqual(runDetect({
    userAgent: BRAVE_WINDOWS_UA,
    userAgentData: {
      brands: [{ brand: 'Brave', version: '120.0.6099.109' }, { brand: 'Chromium', version: '120.0.6099.109' }, { brand: 'Google Chrome', version: '120.0.6099.109' }],
      platform: 'Windows',
      mobile: false,
    },
  }), { category: 'Desktop', os: 'Windows 10.0', browser: 'Brave 120.0.6099.109', model: null }, 'Brave Windows harus terdeteksi sebagai Brave, bukan Chrome');
  // HP Android: kategori HP, model dari UA, OS + browser realtime.
  assert.deepEqual(runDetect({
    userAgent: ANDROID_UA,
    userAgentData: {
      brands: [{ brand: 'Google Chrome', version: '120.0.6099.144' }, { brand: 'Chromium', version: '120.0.6099.144' }],
      platform: 'Android',
      mobile: true,
    },
  }), { category: 'HP', os: 'Android 14', browser: 'Chrome 120.0.6099.144', model: 'SM-G998B' }, 'HP Android harus terdeteksi lengkap dengan modelnya');
  // HP Android baru: model diganti 'K' (privasi Chrome 110+) — segmen
  // 'K) AppleWebKit/...' bukan model, jangan bocor ke label.
  assert.deepEqual(runDetect({
    userAgent: ANDROID_K_UA,
    userAgentData: {
      brands: [{ brand: 'Google Chrome', version: '158.0.0.0' }, { brand: 'Chromium', version: '158.0.0.0' }],
      platform: 'Android',
      mobile: true,
    },
  }), { category: 'HP', os: 'Android 10', browser: 'Chrome 158.0.0.0', model: null }, 'UA Android baru (model K) tidak boleh menghasilkan model dari potongan UA');
  // iPhone Safari tanpa userAgentData (bukan Chromium): fallback parse UA.
  assert.deepEqual(runDetect({ userAgent: IPHONE_UA }), { category: 'HP', os: 'iOS 17.2', browser: 'Safari 17.2', model: 'iPhone' }, 'iPhone Safari harus terdeteksi dari UA');
  // Firefox Linux tanpa userAgentData.
  assert.deepEqual(runDetect({ userAgent: FIREFOX_LINUX_UA }), { category: 'Desktop', os: 'Linux', browser: 'Firefox 121.0', model: null }, 'Firefox Linux harus terdeteksi dari UA');
  // Tanpa navigator sama sekali: jangan crash, fallback 'Tidak diketahui'.
  assert.deepEqual(runDetect(undefined), { category: 'Desktop', os: 'Tidak diketahui', browser: 'Tidak diketahui', model: null }, 'tanpa navigator harus fallback aman');
});

test('klien: baris sesi ini menampilkan aktivitas terakhir, bukan jam login', () => {
  assert.ok(appJs.includes('entry.current && entry.lastSeenAt ? entry.lastSeenAt : entry.createdAt'), 'render riwayat harus memakai lastSeenAt untuk sesi ini');
  const indexHtml = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.ok(indexHtml.includes("Baris 'sesi ini' menampilkan aktivitas terakhir perangkat yang sedang dipakai."), 'teks penjelasan harus menyebut aktivitas terakhir sesi ini');
});

test('klien: keempat jalur login mengirim device hasil deteksi', () => {
  assert.ok(appJs.includes('data.device = detectDevice();'), 'login biasa harus mengirim device');
  assert.ok(appJs.includes("device: detectDevice() }) });"), 'masuk cepat harus mengirim device');
  assert.ok(appJs.includes('code: data.code, device: detectDevice()'), 'verifikasi pendaftaran harus mengirim device');
  assert.ok(appJs.includes('accessCode: data.accessCode, device: detectDevice()'), 'akses admin harus mengirim device');
});

test('server: perangkat dari klien dipakai walau header UA sudah diganti proxy', () => {
  assert.ok(serverJs.includes('function sanitizeClientDevice('), 'server harus punya sanitasi device klien');
  assert.ok(serverJs.includes('recordLogin(userId, req, sid = null, clientDevice = null)'), 'recordLogin harus menerima device klien');
  assert.ok(serverJs.includes("await recordLogin(user.id, req, token.split('.')[0], body.device);"), 'login biasa harus meneruskan body.device ke recordLogin');
  assert.ok(serverJs.includes("await recordLogin(verifiedUser.id, req, token.split('.')[0], body.device);"), 'verifikasi/akses admin harus meneruskan body.device ke recordLogin');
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
async function jsonRequest(base, route, { method = 'GET', body, cookie, userAgent } = {}) {
  const headers = { Origin: base, Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  if (userAgent !== undefined) headers['User-Agent'] = userAgent;
  const response = await fetch(`${base}${route}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(5000),
  });
  const payload = await response.json();
  return { status: response.status, payload, cookie: response.headers.get('set-cookie')?.split(';')[0] || null };
}

test('server: riwayat login menyimpan perangkat klien; tanpa device fallback ke header', { timeout: 60_000 }, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'readsw-login-device-test-'));
  const root = path.join(temp, 'project');
  const dataDir = path.join(root, 'runtime-data');
  const memberPassword = 'FixtureMember-Only-Password!';
  let child;
  try {
    await mkdir(root, { recursive: true });
    await cp(path.join(sourceRoot, 'server'), path.join(root, 'server'), { recursive: true });
    await cp(path.join(sourceRoot, 'public'), path.join(root, 'public'), { recursive: true });
    await cp(path.join(sourceRoot, 'package.json'), path.join(root, 'package.json'));
    await symlink(path.join(sourceRoot, 'node_modules'), path.join(root, 'node_modules'), 'dir');
    await mkdir(dataDir, { recursive: true });
    const member = fixtureUser('fixturemember', 'fixturemember@example.test', 'member', memberPassword);
    // Entri lama dengan model rusak ('K) AppleWebKit/...' dari sebelum parser
    // diperbaiki) — labelnya harus tampil bersih tanpa menyentuh data tersimpan.
    const legacyBroken = {
      id: randomUUID(), userId: member.id, sid: 'legacy-sid-not-current', ip: '103.153.247.218',
      userAgent: ANDROID_K_UA,
      device: { category: 'HP', os: 'Android 10', browser: 'Chrome 158.0.0.0', model: 'K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobil' },
      createdAt: '2026-12-05T08:10:00.000Z',
    };
    await writeFile(path.join(dataDir, 'store.json'), JSON.stringify({
      users: [member], pendingRegistrations: [], bots: [], sessions: [], pairingLogs: [], loginHistory: [legacyBroken],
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

    // 1) Login DENGAN device klien, header UA sudah diganti proxy ('readsw-proxy/1.0')
    //    seperti yang terjadi di readsw.my.id — perangkat asli harus tetap tercatat.
    const withDevice = await jsonRequest(base, '/api/auth/login', {
      method: 'POST',
      body: { identifier: 'fixturemember', password: memberPassword, device: { category: 'HP', os: 'Android 14', browser: 'Chrome 120.0.0.0', model: 'SM-G998B' } },
      userAgent: 'readsw-proxy/1.0',
    });
    assert.equal(withDevice.status, 200, 'login dengan device harus 200');
    let store = JSON.parse(await readFile(path.join(dataDir, 'store.json'), 'utf8'));
    let last = store.loginHistory[store.loginHistory.length - 1];
    assert.equal(last.userAgent, 'readsw-proxy/1.0', 'header UA proxy harus tercatat apa adanya (bukti proxy mengganti UA)');
    assert.deepEqual(last.device, { category: 'HP', os: 'Android 14', browser: 'Chrome 120.0.0.0', model: 'SM-G998B' }, 'perangkat klien harus dipakai, bukan hasil parse header proxy');
    const logins = await jsonRequest(base, '/api/me/logins', { cookie: withDevice.cookie });
    assert.equal(logins.status, 200, 'riwayat login harus bisa dibaca');
    assert.equal(logins.payload.logins[0].deviceLabel, 'HP · SM-G998B · Android 14 · Chrome 120.0.0.0', 'label riwayat harus menampilkan perangkat asli');

    // 2) Login TANPA device + header proxy: fallback parser header — inilah bug lama
    //    ('Desktop · Tidak diketahui · Tidak diketahui').
    const noDevice = await jsonRequest(base, '/api/auth/login', {
      method: 'POST',
      body: { identifier: 'fixturemember', password: memberPassword },
      userAgent: 'readsw-proxy/1.0',
    });
    assert.equal(noDevice.status, 200, 'login tanpa device harus 200');
    store = JSON.parse(await readFile(path.join(dataDir, 'store.json'), 'utf8'));
    last = store.loginHistory[store.loginHistory.length - 1];
    assert.deepEqual(last.device, { category: 'Desktop', os: 'Tidak diketahui', browser: 'Tidak diketahui', model: null }, 'tanpa device klien, parser header proxy memberi Tidak diketahui (bug lama)');

    // 3) Device klien sampah harus diabaikan dan fallback ke parse header asli.
    const garbage = await jsonRequest(base, '/api/auth/login', {
      method: 'POST',
      body: { identifier: 'fixturemember', password: memberPassword, device: { category: 'Roket', os: 12345, browser: '', model: 12345 } },
      userAgent: BRAVE_WINDOWS_UA,
    });
    assert.equal(garbage.status, 200, 'login dengan device sampah harus 200');
    store = JSON.parse(await readFile(path.join(dataDir, 'store.json'), 'utf8'));
    last = store.loginHistory[store.loginHistory.length - 1];
    assert.deepEqual(last.device, { category: 'Desktop', os: 'Windows 10.0', browser: 'Chrome 120.0.0.0', model: null }, 'device sampah harus dibuang, parser header asli dipakai');

    // 4) Sesi berjalan: lastSeenAt dari heartbeat — baris 'sesi ini' harus
    //    menampilkan aktivitas terakhir, bukan jam login.
    const hb = await jsonRequest(base, '/api/me/heartbeat', { method: 'POST', body: {}, cookie: withDevice.cookie });
    assert.equal(hb.status, 200, 'heartbeat harus 200');
    const afterHb = await jsonRequest(base, '/api/me/logins', { cookie: withDevice.cookie });
    assert.equal(afterHb.status, 200, 'riwayat login setelah heartbeat harus bisa dibaca');
    const currentEntry = afterHb.payload.logins.find((item) => item.current);
    assert.ok(currentEntry, 'harus ada entri sesi ini');
    assert.ok(currentEntry.lastSeenAt, 'entri sesi ini harus punya lastSeenAt');
    assert.ok(Date.parse(currentEntry.lastSeenAt) >= Date.parse(currentEntry.createdAt), 'lastSeenAt tidak boleh lebih lama dari jam login');
    assert.ok(Date.now() - Date.parse(currentEntry.lastSeenAt) < 10_000, 'lastSeenAt harus baru (dari heartbeat)');
    assert.ok(afterHb.payload.logins.filter((item) => !item.current).every((item) => item.lastSeenAt === null), 'entri bukan sesi ini tidak punya lastSeenAt');
    // Entri lama dengan model rusak tetap tampil bersih (label defensif).
    assert.equal(afterHb.payload.logins.at(-1).deviceLabel, 'HP · Android 10 · Chrome 158.0.0.0', 'label entri lama dengan model rusak harus bersih');

    // 5) UA Android baru tanpa device klien: parser header tidak boleh
    //    menghasilkan model dari potongan 'K) AppleWebKit/...'.
    const newAndroid = await jsonRequest(base, '/api/auth/login', {
      method: 'POST',
      body: { identifier: 'fixturemember', password: memberPassword },
      userAgent: ANDROID_K_UA,
    });
    assert.equal(newAndroid.status, 200, 'login UA Android baru harus 200');
    store = JSON.parse(await readFile(path.join(dataDir, 'store.json'), 'utf8'));
    last = store.loginHistory[store.loginHistory.length - 1];
    assert.deepEqual(last.device, { category: 'HP', os: 'Android 10', browser: 'Chrome 158.0.0.0', model: null }, 'model K dari UA baru harus dibuang');
    const loginsNew = await jsonRequest(base, '/api/me/logins', { cookie: newAndroid.cookie });
    assert.equal(loginsNew.payload.logins[0].deviceLabel, 'HP · Android 10 · Chrome 158.0.0.0', 'label HP Android baru harus bersih tanpa potongan UA');
  } finally {
    if (child) child.kill('SIGTERM');
    await rm(temp, { recursive: true, force: true });
  }
});
