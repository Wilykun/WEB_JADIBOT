import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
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
  assert.equal(byId.get('54'), '50127', 'tag 54 harus jumlah unik 50127');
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
  assert.ok(server.includes("const DONASI_FILE = path.join(DATA_DIR, 'donasi.json')"), 'data donasi harus di data/donasi.json');
  assert.ok(server.includes('function saveDonasi()'), 'penyimpanan donasi harus lewat antrean seperti saveChatMessages');
  assert.ok(server.includes('randomBytes(32).toString(\'hex\')'), 'secret webhook kosong harus digenerate dari randomBytes');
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
  assert.ok(server.includes("if (!uniqueFound) return sendError(res, 500, 'Coba lagi.')"), 'bentrok uniqueAmount 20x harus dijawab 500');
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
