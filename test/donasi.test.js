import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import fs, { cp, mkdtemp, mkdir, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DONASI_STATIC_QRIS,
  buildDynamicQrisPayload,
  crc16Ccitt,
  parseQrisTlv,
  verifyQrisCrc,
} from '../server/donasi-qris.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const STATIC = '00020101021126570011ID.DANA.WWW011893600915300009592302090000959230303UMI51440014ID.CO.QRIS.WWW0215ID10254630099160303UMI5204581253033605802ID5908Wily Kun6015Kabupaten Suban61054121163042F93';

test('QRIS statis DANA Wily: payload + CRC terverifikasi', () => {
  assert.equal(DONASI_STATIC_QRIS, STATIC, 'payload statis harus sama dengan QRIS DANA Wily yang terverifikasi');
  assert.equal(crc16Ccitt(DONASI_STATIC_QRIS.slice(0, -4)), '2F93', 'CRC-16/CCITT-FALSE dari payload tanpa tag 63 harus 2F93');
  assert.equal(verifyQrisCrc(DONASI_STATIC_QRIS), true, 'payload statis harus lolos verifikasi CRC');
  assert.equal(verifyQrisCrc(`${DONASI_STATIC_QRIS.slice(0, -4)}0000`), false, 'CRC yang salah harus gagal verifikasi');
  assert.equal(verifyQrisCrc(''), false, 'payload kosong harus gagal verifikasi');
  assert.equal(crc16Ccitt('123456789'), '29B1', 'CRC-16/CCITT-FALSE("123456789") harus 29B1 (vektor uji standar)');
});

test('parseQrisTlv mengurai tag top-level dalam urutan asli', () => {
  const tags = parseQrisTlv(DONASI_STATIC_QRIS);
  const byId = new Map(tags.map((tag) => [tag.id, tag.value]));
  assert.equal(byId.get('00'), '01', 'tag 00 harus 01');
  assert.equal(byId.get('01'), '11', 'tag 01 statis harus 11');
  assert.equal(byId.get('53'), '360', 'tag 53 harus 360 (IDR)');
  assert.equal(byId.get('59'), 'Wily Kun', 'tag 59 harus nama merchant Wily Kun');
  assert.equal(byId.get('63'), '2F93', 'tag 63 harus CRC 2F93');
  assert.equal(tags.some((tag) => tag.id === '54'), false, 'payload statis tidak boleh punya tag 54');
  assert.deepEqual(parseQrisTlv(''), [], 'payload kosong menghasilkan daftar kosong');
});

test('buildDynamicQrisPayload: tag 01 jadi 12, tag 54 disisipkan setelah 53, CRC valid', () => {
  const dynamic = buildDynamicQrisPayload(DONASI_STATIC_QRIS, 50127);
  const tags = parseQrisTlv(dynamic);
  const byId = new Map(tags.map((tag) => [tag.id, tag.value]));
  assert.equal(byId.get('01'), '12', 'tag 01 payload dinamis harus 12');
  assert.equal(byId.get('54'), '50127', 'tag 54 harus 50127');
  assert.equal(tags[tags.findIndex((tag) => tag.id === '53') + 1].id, '54', 'tag 54 harus tepat setelah tag 53');
  assert.equal(verifyQrisCrc(dynamic), true, 'payload dinamis harus lolos verifikasi CRC');
  // Semua tag lain (kecuali 01/54/63) harus sama dengan payload statis.
  const staticTags = parseQrisTlv(DONASI_STATIC_QRIS).filter((tag) => !['01', '54', '63'].includes(tag.id));
  const dynamicTags = tags.filter((tag) => !['01', '54', '63'].includes(tag.id));
  assert.deepEqual(dynamicTags, staticTags, 'tag lain tidak boleh berubah');
  assert.equal(tags.filter((tag) => tag.id === '54').length, 1, 'tag 54 tidak boleh duplikat');
  assert.equal(tags.filter((tag) => tag.id === '63').length, 1, 'tag 63 tidak boleh duplikat');
});

test('buildDynamicQrisPayload dengan amount 10000', () => {
  const dynamic = buildDynamicQrisPayload(DONASI_STATIC_QRIS, 10000);
  const byId = new Map(parseQrisTlv(dynamic).map((tag) => [tag.id, tag.value]));
  assert.equal(byId.get('54'), '10000', 'tag 54 harus 10000');
  assert.equal(byId.get('01'), '12', 'tag 01 harus 12');
  assert.equal(verifyQrisCrc(dynamic), true, 'payload harus lolos verifikasi CRC');
});

test('server donasi: route invoice + daftar + webhook ada dan aman', async () => {
  const server = await fs.readFile(path.join(ROOT, 'server/index.js'), 'utf8');

  assert.ok(server.includes("import { DONASI_STATIC_QRIS, buildDynamicQrisPayload } from './donasi-qris.js';"), 'server harus mengimpor utilitas QRIS donasi');
  assert.ok(server.includes("const DONASI_DIR = path.join(DATA_DIR, 'donasi')"), 'data donasi harus di folder data/donasi/');
  assert.ok(server.includes("const DONASI_CONFIG_FILE = path.join(DONASI_DIR, 'config.json')"), 'secret webhook harus di data/donasi/config.json');
  assert.ok(server.includes("const DONASI_UNMATCHED_FILE = path.join(DONASI_DIR, 'unmatched', 'unmatched.json')"), 'pembayaran tak cocok harus di data/donasi/unmatched/unmatched.json');
  assert.ok(server.includes("const DONASI_LEGACY_FILE = path.join(DATA_DIR, 'donasi.json')"), 'file legacy data/donasi.json harus dikenali untuk migrasi');
  assert.ok(!server.includes('DONASI_FILE'), 'tidak boleh ada lagi jalur yang menulis ke DONASI_FILE lama');
  assert.ok(server.includes('function donasiAccountDir(item)'), 'folder akun donor harus lewat donasiAccountDir');
  assert.ok(server.includes(".toLowerCase().replace(/[^a-z0-9_-]/g, '')"), 'username folder akun harus disanitasi ke [a-z0-9_-]');
  assert.ok(server.includes("|| 'unknown'"), 'donasi tanpa username dan userId harus jatuh ke folder unknown, bukan hilang');
  assert.ok(server.includes("await atomicWriteJson(path.join(dir, 'donasi.json'), { donations: items })"), 'saveDonasi harus menulis file donasi.json per akun');
  assert.ok(server.includes("await atomicWriteJson(DONASI_CONFIG_FILE, { webhookSecret: donasiStore.webhookSecret })"), 'saveDonasi harus menulis config.json');
  assert.ok(server.includes("await atomicWriteJson(DONASI_UNMATCHED_FILE, { unmatched: donasiStore.unmatched })"), 'saveDonasi harus menulis file unmatched');
  assert.ok(server.includes('function loadDonasiStore()'), 'boot harus memuat donasi lewat loadDonasiStore');
  assert.ok(server.includes('await loadDonasiStore();'), 'boot harus memanggil loadDonasiStore');
  assert.ok(server.includes("await fs.rename(DONASI_LEGACY_FILE, `${DONASI_LEGACY_FILE}.migrated-${stamp}`)"), 'migrasi legacy harus me-rename file lama jadi .migrated-YYYYMMDD-HHMM, bukan menghapus');
  assert.ok(server.includes("if (parsed && Array.isArray(parsed.donations)) donasiStore.donations.push(...parsed.donations)"), 'load harus menggabungkan donasi dari semua file per akun');
  assert.ok(server.includes('function saveDonasi()'), 'penyimpanan donasi harus lewat antrean seperti saveChatMessages');
  assert.ok(server.includes('donasiWriteQueue'), 'penyimpanan donasi harus lewat antrean tulis');
  assert.ok(server.includes("await fs.chmod(DONASI_CONFIG_FILE, 0o600)"), 'config.json harus chmod 0600 seperti file donasi lama');
  assert.ok(server.includes('Number.isFinite(time)'), 'donasiWibDay harus tahan terhadap tanggal rusak');
  assert.ok(server.includes('const uniqueAmount = amount;'), 'invoice harus memakai nominal yang diketik persis sebagai uniqueAmount');
  assert.ok(server.includes('const uniqueCode = 0;'), 'uniqueCode harus 0 (tidak ada lagi kode unik)');
  assert.ok(!server.includes('reservedAmounts'), 'tidak boleh ada lagi logika reservasi jumlah unik');
  assert.ok(!server.includes('randomInt(100, 1000)'), 'tidak boleh ada lagi kode unik acak 100..999');
  assert.ok(server.includes('const candidates = donasiStore.donations'), 'webhook harus mengumpulkan semua invoice pending dengan jumlah sama');
  assert.ok(server.includes('candidates.find((item) => normalizeName(item.donorName) === senderKey || normalizeName(item.displayName) === senderKey)'), 'webhook harus mengutamakan invoice yang nama donaturnya cocok dengan nama pengirim');
  assert.ok(server.includes(') || candidates[0];'), 'tanpa nama cocok, webhook harus mengambil invoice pending tertua (FIFO)');
  // Route batalkan invoice.
  assert.ok(server.includes("route === 'POST /api/donasi/invoice/cancel'"), 'server harus punya route batalkan invoice');
  assert.ok(server.includes("allowRateLimit(`donasi-invoice-cancel:${user.id}`, 30, 60 * 1000)"), 'batalkan invoice harus dibatasi 30/menit per user');
  assert.ok(server.includes("if (invoice.userId !== user.id && !isMainAdmin(user)) return sendError(res, 403, 'Hanya pemilik invoice atau Admin Utama yang bisa membatalkan.')"), 'batalkan invoice hanya boleh oleh pemilik atau Admin Utama');
  assert.ok(server.includes("if (invoice.status !== 'pending') return sendError(res, 400, 'Invoice sudah tidak bisa dibatalkan.')"), 'hanya invoice pending yang bisa dibatalkan');
  assert.ok(server.includes("invoice.status = 'cancelled'"), 'batalkan invoice harus mengubah status jadi cancelled');
  assert.ok(server.includes("return sendJson(res, 200, { ok: true, id: invoice.id })"), 'batalkan invoice sukses harus menjawab {ok:true, id}');
  // Invoice cancelled tidak boleh muncul di pending maupun paid.
  assert.ok(server.includes(".filter((item) => item.status === 'paid')"), 'daftar donasi hanya boleh berisi status paid');
  assert.ok(server.includes(".filter((item) => item.status === 'pending' && (isAdmin || item.userId === user.id))"), 'daftar pending hanya boleh berisi status pending');
  assert.ok(server.includes("route === 'POST /api/donasi/invoice'"), 'server harus punya route buat invoice');
  assert.ok(server.includes("route === 'GET /api/donasi'"), 'server harus punya route daftar donasi');
  assert.ok(server.includes("route === 'POST /api/donasi/webhook'"), 'server harus punya route webhook QRIS Hook');
  assert.ok(server.includes("route !== 'POST /api/donasi/webhook' && req.method !== 'GET' && !checkOrigin(req)"), 'webhook harus dikecualikan dari gate checkOrigin');
  assert.ok(server.includes('donasiSecretEqual(secret, donasiStore.webhookSecret)'), 'webhook harus membandingkan secret dengan waktu konstan');
  assert.ok(server.includes("sendError(res, 401, 'Secret webhook tidak valid.')"), 'secret webhook yang salah harus dijawab 401');
  assert.ok(server.includes("allowRateLimit(`donasi-webhook:${ip}`, 60, 60 * 1000)"), 'webhook harus dibatasi 60/menit per IP');
  assert.ok(server.includes('donasiStore.unmatched'), 'pembayaran tak cocok harus masuk daftar unmatched');
  assert.ok(server.includes("if (duplicate) return sendJson(res, 200, { ok: true, duplicate: true })"), 'webhook harus idempotent per event_id');
  assert.ok(server.includes('DONASI_PENDING_TTL_MS'), 'invoice pending harus kedaluwarsa setelah 24 jam');
  assert.ok(server.includes("if (isAdmin) body.webhook = { secret: donasiStore.webhookSecret, url: 'https://readsw.my.id/api/donasi/webhook' }"), 'secret webhook hanya boleh dikirim ke Admin Utama');
  assert.ok(server.includes("uniqueAmount === amount"), 'webhook harus mencocokkan pembayaran lewat uniqueAmount');
  assert.ok(server.includes("`DN-${today}-${String(todayCount + 1).padStart(4, '0')}`"), 'ID invoice harus DN-YYYYMMDD-nomor urut hari itu');
  assert.ok(server.includes('function donasiWibDay'), 'nomor urut invoice harus memakai tanggal WIB');
  assert.ok(server.includes("['/vendor/qrcode-generator.js', ['vendor/qrcode-generator.js', 'text/javascript; charset=utf-8']]"), 'aset qrcode-generator.js harus terdaftar di Map aset');
  assert.ok(server.includes("['/donasi-qris.jpg', ['donasi-qris.jpg', 'image/jpeg']]"), 'aset donasi-qris.jpg harus terdaftar di Map aset');
  // Secret tidak boleh bocor ke respons non-admin: satu-satunya kemunculan
  // webhook.secret di respons harus berada di dalam cabang isAdmin.
  const webhookAssignments = server.match(/body\.webhook = \{ secret: donasiStore\.webhookSecret/g) || [];
  assert.equal(webhookAssignments.length, 1, 'secret webhook hanya boleh dikirim di satu tempat (cabang Admin Utama)');
  assert.ok(server.includes("donasiStore.webhookSecret, url: 'https://readsw.my.id/api/donasi/webhook'"), 'URL webhook harus https://readsw.my.id/api/donasi/webhook');
});

test('aset donasi ada di public/', async () => {
  const qrLib = await fs.readFile(path.join(ROOT, 'public/vendor/qrcode-generator.js'), 'utf8');
  assert.ok(qrLib.includes('MIT license'), 'qrcode-generator.js harus membawa header lisensi MIT');
  assert.ok(qrLib.length > 50000, 'qrcode-generator.js harus utuh (~56KB)');
  const jpg = await fs.readFile(path.join(ROOT, 'public/donasi-qris.jpg'));
  assert.equal(jpg[0], 0xFF, 'donasi-qris.jpg harus file JPEG');
  assert.equal(jpg[1], 0xD8, 'donasi-qris.jpg harus file JPEG');
});

// --- Uji perilaku nyata: migrasi legacy, struktur per akun, route cancel. ---
const sourceRoot = ROOT;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fixtureUser(username, email, role, password) {
  const salt = randomBytes(16).toString('hex');
  const passwordHash = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex');
  return { id: randomUUID(), username, email, displayName: username, avatar: 'avatar-01', role, salt, passwordHash, verified: true, createdAt: new Date().toISOString() };
}

function wibDay(date = new Date()) {
  return new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10).replace(/-/g, '');
}

async function unusedPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function jsonRequest(base, route, { method = 'GET', body, cookie, headers: extraHeaders } = {}) {
  const headers = { Origin: base, Accept: 'application/json', ...extraHeaders };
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

async function login(base, identifier, password) {
  const result = await jsonRequest(base, '/api/auth/login', { method: 'POST', body: { identifier, password } });
  return { ...result, cookie: result.cookie };
}

test('donasi: migrasi legacy ke folder per akun + invoice + cancel + webhook', { timeout: 60_000 }, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'readsw-donasi-test-'));
  const root = path.join(temp, 'project');
  const dataDir = path.join(root, 'runtime-data');
  const adminPassword = 'FixtureAdmin-Only-Password!';
  const memberPassword = 'FixtureMember-Only-Password!';
  const secret = randomBytes(48).toString('base64url');
  let child;
  try {
    await mkdir(root, { recursive: true });
    await cp(path.join(sourceRoot, 'server'), path.join(root, 'server'), { recursive: true });
    await cp(path.join(sourceRoot, 'public'), path.join(root, 'public'), { recursive: true });
    await cp(path.join(sourceRoot, 'package.json'), path.join(root, 'package.json'));
    await symlink(path.join(sourceRoot, 'node_modules'), path.join(root, 'node_modules'), 'dir');
    await mkdir(dataDir, { recursive: true });
    const admin = fixtureUser('fixtureadmin', 'fixtureadmin@example.test', 'admin', adminPassword);
    const member1 = fixtureUser('donormember', 'donormember@example.test', 'member', memberPassword);
    const member2 = fixtureUser('donormember2', 'donormember2@example.test', 'member', memberPassword);
    await writeFile(path.join(dataDir, 'store.json'), JSON.stringify({
      users: [admin, member1, member2], pendingRegistrations: [], bots: [], sessions: [], pairingLogs: [], loginHistory: [],
    }));
    // Legacy data/donasi.json: secret + 1 paid + 1 pending + 1 unmatched.
    const legacySecret = randomBytes(32).toString('hex');
    const nowIso = new Date().toISOString();
    const today = wibDay();
    const seedPaid = {
      id: `DN-${today}-0001`, userId: member1.id, username: 'DonorMember', displayName: 'DonorMember',
      donorName: 'DonorMember', message: '', amount: 5000, uniqueAmount: 5000, uniqueCode: 0,
      status: 'paid', senderName: 'Donatur Tes', paymentSource: 'DANA', eventId: 'evt-seed-paid',
      createdAt: nowIso, paidAt: nowIso, payload: '',
    };
    const seedPending = {
      id: `DN-${today}-0002`, userId: member2.id, username: 'Donor Member 2!', displayName: 'Donor Member 2!',
      donorName: 'Donor Member 2!', message: 'semangat', amount: 10000, uniqueAmount: 10000, uniqueCode: 0,
      status: 'pending', senderName: '', paymentSource: '', eventId: '',
      createdAt: nowIso, paidAt: null, payload: 'PAYLOAD-SEED',
    };
    await writeFile(path.join(dataDir, 'donasi.json'), JSON.stringify({
      webhookSecret: legacySecret,
      donations: [seedPaid, seedPending],
      unmatched: [{ eventId: 'evt-seed-1', amount: 9999, senderName: 'Siapa', paymentSource: 'DANA', receivedAt: nowIso, raw: {} }],
    }));

    const port = await unusedPort();
    const base = `http://127.0.0.1:${port}`;
    const env = {
      ...process.env,
      HOST: '127.0.0.1', PORT: String(port), PANEL_DATA_DIR: 'runtime-data', SESSION_SECRET: secret, NODE_ENV: 'test',
      BOOTSTRAP_ADMIN_USERNAME: 'fixtureadmin',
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

    // Migrasi: legacy di-rename, config + file per akun + unmatched terbentuk.
    const dataFiles = await readdir(dataDir);
    assert.ok(!dataFiles.includes('donasi.json'), 'file legacy donasi.json harus sudah di-rename setelah migrasi');
    const migrated = dataFiles.find((name) => /^donasi\.json\.migrated-\d{8}-\d{4}$/.test(name));
    assert.ok(migrated, 'legacy harus di-rename jadi donasi.json.migrated-YYYYMMDD-HHMM');
    const migratedLegacy = JSON.parse(await readFile(path.join(dataDir, migrated), 'utf8'));
    assert.equal(migratedLegacy.webhookSecret, legacySecret, 'file hasil rename harus berisi isi legacy utuh');
    const config = JSON.parse(await readFile(path.join(dataDir, 'donasi', 'config.json'), 'utf8'));
    assert.equal(config.webhookSecret, legacySecret, 'config.json harus memakai secret dari legacy');
    assert.deepEqual(Object.keys(config), ['webhookSecret'], 'config.json hanya boleh berisi webhookSecret');
    assert.equal((await stat(path.join(dataDir, 'donasi', 'config.json'))).mode & 0o777, 0o600, 'config.json harus chmod 0600');
    const member1File = JSON.parse(await readFile(path.join(dataDir, 'donasi', 'donormember', 'donasi.json'), 'utf8'));
    assert.deepEqual(member1File.donations.map((item) => item.id), [seedPaid.id], 'donasi username DonorMember harus masuk folder donormember');
    const member2File = JSON.parse(await readFile(path.join(dataDir, 'donasi', 'donormember2', 'donasi.json'), 'utf8'));
    assert.deepEqual(member2File.donations.map((item) => item.id), [seedPending.id], "username 'Donor Member 2!' harus disanitasi jadi folder donormember2");
    const unmatchedFile = JSON.parse(await readFile(path.join(dataDir, 'donasi', 'unmatched', 'unmatched.json'), 'utf8'));
    assert.deepEqual(unmatchedFile.unmatched.map((item) => item.eventId), ['evt-seed-1'], 'unmatched legacy harus pindah ke folder unmatched');

    const adminLogin = await login(base, 'fixtureadmin', adminPassword);
    const member1Login = await login(base, 'donormember', memberPassword);
    const member2Login = await login(base, 'donormember2', memberPassword);
    assert.equal(adminLogin.status, 200);
    assert.equal(member1Login.status, 200);
    assert.equal(member2Login.status, 200);

    // Secret tidak bocor ke member; Admin Utama menerimanya.
    const asMember1 = await jsonRequest(base, '/api/donasi', { cookie: member1Login.cookie });
    assert.equal(asMember1.status, 200);
    assert.equal(asMember1.payload.webhook, undefined, 'secret webhook tidak boleh dikirim ke member');
    assert.deepEqual(asMember1.payload.donations.map((item) => item.id), [seedPaid.id], 'riwayat paid harus memuat donasi seed');
    assert.deepEqual(asMember1.payload.pending, [], 'member tidak boleh melihat pending milik member lain');
    const asAdmin = await jsonRequest(base, '/api/donasi', { cookie: adminLogin.cookie });
    assert.equal(asAdmin.status, 200);
    assert.equal(asAdmin.payload.webhook.secret, legacySecret, 'Admin Utama harus menerima secret webhook');
    assert.deepEqual(asAdmin.payload.pending.map((item) => item.id), [seedPending.id], 'admin harus melihat semua pending');

    // Invoice baru: nomor urut menghitung 2 donasi seed hari ini.
    const inv1 = await jsonRequest(base, '/api/donasi/invoice', { method: 'POST', cookie: member1Login.cookie, body: { amount: 1000 } });
    assert.equal(inv1.status, 200);
    assert.equal(inv1.payload.invoice.id, `DN-${wibDay()}-0003`, 'invoice baru harus bernomor urut 0003 (2 seed hari ini)');
    assert.equal(inv1.payload.invoice.uniqueAmount, 1000, 'uniqueAmount harus sama persis dengan nominal yang diketik (1000)');
    assert.equal(inv1.payload.invoice.uniqueCode, 0, 'uniqueCode harus 0');
    assert.equal(inv1.payload.invoice.amount, 1000, 'amount harus 1000');
    const inv1Tags = new Map(parseQrisTlv(inv1.payload.invoice.payload).map((tag) => [tag.id, tag.value]));
    assert.equal(inv1Tags.get('54'), '1000', 'payload QRIS invoice harus membawa tag 54 = 1000 (nominal persis)');
    assert.equal(inv1Tags.get('01'), '12', 'payload QRIS invoice harus dinamis (tag 01 = 12)');
    assert.equal(verifyQrisCrc(inv1.payload.invoice.payload), true, 'payload QRIS invoice harus lolos verifikasi CRC');

    // Di bawah minimum: server menolak, tanpa invoice.
    const invTooSmall = await jsonRequest(base, '/api/donasi/invoice', { method: 'POST', cookie: member1Login.cookie, body: { amount: 999 } });
    assert.equal(invTooSmall.status, 400, 'invoice di bawah Rp1.000 harus ditolak 400');
    const invZero = await jsonRequest(base, '/api/donasi/invoice', { method: 'POST', cookie: member1Login.cookie, body: { amount: 0 } });
    assert.equal(invZero.status, 400, 'invoice Rp0 harus ditolak 400');

    // Batalkan sebagai pemilik: sukses, hilang dari pending, tersimpan cancelled di disk.
    const cancel1 = await jsonRequest(base, '/api/donasi/invoice/cancel', { method: 'POST', cookie: member1Login.cookie, body: { id: inv1.payload.invoice.id } });
    assert.equal(cancel1.status, 200);
    assert.deepEqual(cancel1.payload, { ok: true, id: inv1.payload.invoice.id }, 'cancel sukses harus menjawab {ok:true, id}');
    const afterCancel = await jsonRequest(base, '/api/donasi', { cookie: member1Login.cookie });
    assert.ok(!afterCancel.payload.pending.some((item) => item.id === inv1.payload.invoice.id), 'invoice cancelled tidak boleh muncul di pending');
    assert.ok(!afterCancel.payload.donations.some((item) => item.id === inv1.payload.invoice.id), 'invoice cancelled tidak boleh muncul di paid');
    const member1AfterCancel = JSON.parse(await readFile(path.join(dataDir, 'donasi', 'donormember', 'donasi.json'), 'utf8'));
    const cancelledOnDisk = member1AfterCancel.donations.find((item) => item.id === inv1.payload.invoice.id);
    assert.equal(cancelledOnDisk.status, 'cancelled', 'status cancelled harus tersimpan di file per akun');
    assert.equal(member1AfterCancel.donations.find((item) => item.id === seedPaid.id).status, 'paid', 'donasi lain di file akun yang sama tidak boleh ikut berubah');

    // Batalkan lagi: 400 (sudah bukan pending).
    const cancelAgain = await jsonRequest(base, '/api/donasi/invoice/cancel', { method: 'POST', cookie: member1Login.cookie, body: { id: inv1.payload.invoice.id } });
    assert.equal(cancelAgain.status, 400, 'invoice yang sudah cancelled tidak bisa dibatalkan lagi');

    // Invoice kedua: nomor urut tetap naik (cancelled ikut dihitung).
    const inv2 = await jsonRequest(base, '/api/donasi/invoice', { method: 'POST', cookie: member1Login.cookie, body: { amount: 1000 } });
    assert.equal(inv2.status, 200);
    assert.equal(inv2.payload.invoice.id, `DN-${wibDay()}-0004`, 'invoice baru setelah cancel harus 0004, bukan memakai ulang 0003');

    // Bukan pemilik: 403. Tanpa login: 401. ID kosong: 400. ID tidak ada: 404.
    const cancelOther = await jsonRequest(base, '/api/donasi/invoice/cancel', { method: 'POST', cookie: member2Login.cookie, body: { id: inv2.payload.invoice.id } });
    assert.equal(cancelOther.status, 403, 'member lain tidak boleh membatalkan invoice orang lain');
    const cancelNoAuth = await jsonRequest(base, '/api/donasi/invoice/cancel', { method: 'POST', body: { id: inv2.payload.invoice.id } });
    assert.equal(cancelNoAuth.status, 401, 'batalkan invoice tanpa login harus 401');
    const cancelNoId = await jsonRequest(base, '/api/donasi/invoice/cancel', { method: 'POST', cookie: member1Login.cookie, body: {} });
    assert.equal(cancelNoId.status, 400, 'batalkan invoice tanpa id harus 400');
    const cancelMissing = await jsonRequest(base, '/api/donasi/invoice/cancel', { method: 'POST', cookie: member1Login.cookie, body: { id: 'DN-20000101-9999' } });
    assert.equal(cancelMissing.status, 404, 'batalkan invoice yang tidak ada harus 404');

    // Admin Utama boleh membatalkan invoice member.
    const cancelByAdmin = await jsonRequest(base, '/api/donasi/invoice/cancel', { method: 'POST', cookie: adminLogin.cookie, body: { id: inv2.payload.invoice.id } });
    assert.equal(cancelByAdmin.status, 200);
    assert.deepEqual(cancelByAdmin.payload, { ok: true, id: inv2.payload.invoice.id });

    // Invoice ketiga + webhook: cocok, idempotent, lalu tersimpan paid di disk.
    const inv3 = await jsonRequest(base, '/api/donasi/invoice', { method: 'POST', cookie: member1Login.cookie, body: { amount: 2000 } });
    assert.equal(inv3.status, 200);
    assert.equal(inv3.payload.invoice.id, `DN-${wibDay()}-0005`, 'invoice ketiga harus 0005');
    const webhookBadSecret = await jsonRequest(base, '/api/donasi/webhook', {
      method: 'POST', headers: { 'x-webhook-secret': 'salah' },
      body: { event_id: 'evt-test-1', payment: { amount: inv3.payload.invoice.uniqueAmount, sender_name: 'Donatur', payment_source: 'DANA' } },
    });
    assert.equal(webhookBadSecret.status, 401, 'webhook dengan secret salah harus 401');
    const webhook = await jsonRequest(base, '/api/donasi/webhook', {
      method: 'POST', headers: { 'x-webhook-secret': legacySecret },
      body: { event_id: 'evt-test-1', payment: { amount: inv3.payload.invoice.uniqueAmount, sender_name: 'Donatur', payment_source: 'DANA' } },
    });
    assert.equal(webhook.status, 200);
    assert.deepEqual(webhook.payload, { ok: true, matched: inv3.payload.invoice.id, donor: 'donormember' }, 'webhook harus mencocokkan invoice lewat uniqueAmount');
    const webhookRepeat = await jsonRequest(base, '/api/donasi/webhook', {
      method: 'POST', headers: { 'x-webhook-secret': legacySecret },
      body: { event_id: 'evt-test-1', payment: { amount: inv3.payload.invoice.uniqueAmount, sender_name: 'Donatur', payment_source: 'DANA' } },
    });
    assert.deepEqual(webhookRepeat.payload, { ok: true, duplicate: true }, 'webhook harus idempotent per event_id');
    const paidList = await jsonRequest(base, '/api/donasi', { cookie: member1Login.cookie });
    assert.ok(paidList.payload.donations.some((item) => item.id === inv3.payload.invoice.id && item.status === 'paid'), 'invoice yang dibayar webhook harus muncul di riwayat paid');
    const member1Final = JSON.parse(await readFile(path.join(dataDir, 'donasi', 'donormember', 'donasi.json'), 'utf8'));
    assert.equal(member1Final.donations.find((item) => item.id === inv3.payload.invoice.id).status, 'paid', 'status paid harus tersimpan di file per akun (round-trip simpan/muat)');

    // Webhook yang tidak cocok masuk unmatched di struktur baru.
    const webhookNoMatch = await jsonRequest(base, '/api/donasi/webhook', {
      method: 'POST', headers: { 'x-webhook-secret': legacySecret },
      body: { event_id: 'evt-nomatch', payment: { amount: 777777, sender_name: 'Entah', payment_source: 'DANA' } },
    });
    assert.deepEqual(webhookNoMatch.payload, { ok: true, matched: null });
    const unmatchedFinal = JSON.parse(await readFile(path.join(dataDir, 'donasi', 'unmatched', 'unmatched.json'), 'utf8'));
    assert.deepEqual(unmatchedFinal.unmatched.map((item) => item.eventId), ['evt-seed-1', 'evt-nomatch'], 'unmatched baru harus menempel di file unmatched');

    // Webhook dengan jumlah sama: nama donatur yang cocok menang atas FIFO.
    const invA = await jsonRequest(base, '/api/donasi/invoice', { method: 'POST', cookie: member1Login.cookie, body: { amount: 3000, donorName: 'Budi Santoso' } });
    assert.equal(invA.status, 200);
    assert.equal(invA.payload.invoice.uniqueAmount, 3000, 'invoice kedua dengan jumlah sama harus tetap 3000');
    const invB = await jsonRequest(base, '/api/donasi/invoice', { method: 'POST', cookie: member2Login.cookie, body: { amount: 3000, donorName: 'Ani Wijaya' } });
    assert.equal(invB.status, 200);
    assert.equal(invB.payload.invoice.uniqueAmount, 3000, 'invoice ketiga dengan jumlah sama harus tetap 3000');
    const webhookName = await jsonRequest(base, '/api/donasi/webhook', {
      method: 'POST', headers: { 'x-webhook-secret': legacySecret },
      body: { event_id: 'evt-name-match', payment: { amount: 3000, sender_name: 'ani wijaya', payment_source: 'DANA' } },
    });
    assert.deepEqual(webhookName.payload, { ok: true, matched: invB.payload.invoice.id, donor: 'donormember2' }, 'webhook harus mencocokkan invoice yang nama donaturnya sama dengan pengirim (case-insensitive, abaikan spasi), bukan yang tertua');
    // Tanpa nama cocok: invoice pending tertua dengan jumlah sama (FIFO).
    const webhookFifo = await jsonRequest(base, '/api/donasi/webhook', {
      method: 'POST', headers: { 'x-webhook-secret': legacySecret },
      body: { event_id: 'evt-fifo', payment: { amount: 3000, sender_name: 'Tidak Cocok', payment_source: 'DANA' } },
    });
    assert.deepEqual(webhookFifo.payload, { ok: true, matched: invA.payload.invoice.id, donor: 'donormember' }, 'tanpa nama cocok, webhook harus mencocokkan invoice pending tertua dengan jumlah sama');
    // FIFO dengan dua pending: yang dibuat duluan yang menang.
    const invC = await jsonRequest(base, '/api/donasi/invoice', { method: 'POST', cookie: member1Login.cookie, body: { amount: 4000, donorName: 'Citra' } });
    assert.equal(invC.status, 200);
    const invD = await jsonRequest(base, '/api/donasi/invoice', { method: 'POST', cookie: member2Login.cookie, body: { amount: 4000, donorName: 'Dedi' } });
    assert.equal(invD.status, 200);
    const webhookFifo2 = await jsonRequest(base, '/api/donasi/webhook', {
      method: 'POST', headers: { 'x-webhook-secret': legacySecret },
      body: { event_id: 'evt-fifo-2', payment: { amount: 4000, sender_name: 'Siapa Saja', payment_source: 'DANA' } },
    });
    assert.deepEqual(webhookFifo2.payload, { ok: true, matched: invC.payload.invoice.id, donor: 'donormember' }, 'dengan dua pending berjumlah sama dan tanpa nama cocok, webhook harus mencocokkan yang dibuat duluan');
  } finally {
    if (child && child.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([new Promise((resolve) => child.once('exit', resolve)), wait(3000)]);
      if (child.exitCode === null) child.kill('SIGKILL');
    }
    await rm(temp, { recursive: true, force: true });
  }
});
