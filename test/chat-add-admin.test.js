import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { cp, mkdtemp, mkdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fixtureUser(username, role, password) {
  const salt = randomBytes(16).toString('hex');
  const passwordHash = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex');
  return {
    id: randomUUID(), username, email: `${username}@example.test`, displayName: username,
    avatar: 'avatar-01', role, salt, passwordHash, verified: true, createdAt: new Date().toISOString(),
  };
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
    method, headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(5000),
  });
  return {
    status: response.status,
    payload: await response.json(),
    cookie: response.headers.get('set-cookie')?.split(';')[0] || null,
  };
}

const login = (base, identifier, password) => jsonRequest(base, '/api/auth/login', {
  method: 'POST', body: { identifier, password },
});

test('popup Obrolan: tombol role hanya untuk Admin Utama di client', async () => {
  const app = await readFile(path.join(sourceRoot, 'public/app.js'), 'utf8');
  const css = await readFile(path.join(sourceRoot, 'public/style.css'), 'utf8');
  assert.ok(app.includes("currentUser?.isMainAdmin === true"), 'tombol role hanya tampil untuk Admin Utama');
  assert.ok(app.includes("'Jadikan Admin'"), 'member biasa: tombol Jadikan Admin');
  assert.ok(app.includes("'Turunkan jadi Member'"), 'admin biasa: tombol Turunkan jadi Member');
  assert.ok(app.includes("api('/api/admin/users/role'"), 'tombol memanggil endpoint role');
  assert.ok(app.includes('showConfirm(promote'), 'ada konfirmasi sebelum mengubah role');
  assert.ok(app.includes('applyOwnRoleChange(result?.role'), 'role baru diterapkan realtime lewat heartbeat');
  assert.ok(css.includes('.chat-avatar-menu-role{'), 'tombol role punya gaya sendiri');
  assert.ok(css.includes('.chat-avatar-menu-role.is-demote{'), 'demote berwarna beda dari promote');
  assert.ok(app.includes('attachUserPopup(avatarWrap, user)'), 'foto baris Aktivitas Akun/List Pengguna membuka popup yang sama');
  assert.ok(app.includes('attachUserPopup(name, user)'), 'nama baris Aktivitas Akun membuka popup');
  assert.ok(app.includes('attachUserPopup(identityText, user)'), 'nama baris List Pengguna membuka popup, Lihat detail tetap detail');
  assert.ok(app.includes('attachUserPopup(avatarImage, user)'), 'foto baris Rank Bot membuka popup yang sama');
  assert.ok(app.includes('rankBotUsers = rankBotUsers.map'), 'badge role Rank Bot berubah realtime sesudah promote/demote');
  assert.ok(app.includes("if (activeWorkspacePage !== 'chat') setWorkspacePage('chat')"), 'Chat Private dari halaman lain membuka Obrolan dulu');
  assert.ok(app.includes('showRoleNotice(result?.roleNotice)'), 'notifikasi role tampil realtime lewat heartbeat');
  assert.ok(app.includes('showRoleNotice(user.roleNotice)'), 'notifikasi role tampil saat berikutnya membuka panel');
  assert.ok(app.includes("'Kamu sekarang Admin'") && app.includes("'Kamu sekarang Member biasa'"), 'teks notifikasi jujur dua arah');
  assert.ok(css.includes('.role-notice-card{'), 'kartu notifikasi role punya gaya sendiri');
});

test('Admin Utama promote/demote realtime; selain Admin Utama ditolak server', { timeout: 30_000 }, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'readsw-add-admin-test-'));
  const root = path.join(temp, 'project');
  const dataDir = path.join(root, 'runtime-data');
  const mainPassword = 'FixtureMain-Only-Password!';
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
    const main = fixtureUser('fixturemain', 'admin', mainPassword);
    const admin = fixtureUser('fixtureadmin', 'admin', adminPassword);
    const member = fixtureUser('fixturemember', 'member', memberPassword);
    await writeFile(path.join(dataDir, 'store.json'), JSON.stringify({
      users: [main, admin, member], pendingRegistrations: [], bots: [], sessions: [], pairingLogs: [], loginHistory: [],
    }));
    // Folder akun member berisi penanda sesi: harus ikut pindah peran.
    const memberFolder = path.join(root, 'DATA_AKUN', 'MEMBER', 'fixturemember');
    await mkdir(memberFolder, { recursive: true });
    await writeFile(path.join(memberFolder, 'session.json'), '{"fixture":true}');

    const port = await unusedPort();
    const base = `http://127.0.0.1:${port}`;
    const env = {
      ...process.env,
      HOST: '127.0.0.1', PORT: String(port), PANEL_DATA_DIR: 'runtime-data',
      SESSION_SECRET: randomBytes(48).toString('base64url'), NODE_ENV: 'test',
      BOOTSTRAP_ADMIN_USERNAME: 'fixturemain',
    };
    child = spawn(process.execPath, [path.join(root, 'server/index.js')], { cwd: root, env, stdio: 'ignore' });
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (child.exitCode !== null) throw new Error(`fixture server exited with code ${child.exitCode}`);
      try {
        const response = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(500) });
        if (response.ok) { ready = true; break; }
      } catch { /* tunggu fixture siap */ }
      await wait(100);
    }
    assert.equal(ready, true, 'fixture server harus jalan');

    const mainLogin = await login(base, 'fixturemain', mainPassword);
    const adminLogin = await login(base, 'fixtureadmin', adminPassword);
    const memberLogin = await login(base, 'fixturemember', memberPassword);
    assert.equal(mainLogin.payload.user.isMainAdmin, true);
    assert.equal(adminLogin.payload.user.isMainAdmin, false);

    const roleRoute = (cookie, userId, role, confirm = true) => jsonRequest(base, '/api/admin/users/role', {
      method: 'POST', cookie, body: { userId, role, confirm },
    });

    // Admin biasa dan member ditolak server walau menembak endpoint langsung.
    assert.equal((await roleRoute(adminLogin.cookie, member.id, 'admin')).status, 403);
    assert.equal((await roleRoute(memberLogin.cookie, member.id, 'admin')).status, 403);
    // Tanpa konfirmasi ditolak; Admin Utama dan diri sendiri tidak bisa diubah.
    assert.equal((await roleRoute(mainLogin.cookie, member.id, 'admin', false)).status, 400);
    assert.equal((await roleRoute(mainLogin.cookie, main.id, 'member')).status, 400);
    assert.equal((await roleRoute(mainLogin.cookie, 'tidak-ada', 'admin')).status, 404);
    assert.equal((await roleRoute(mainLogin.cookie, admin.id, 'admin')).status, 409);

    // Promote member -> admin.
    const promoted = await roleRoute(mainLogin.cookie, member.id, 'admin');
    assert.equal(promoted.status, 200);
    assert.equal(promoted.payload.user.role, 'admin');
    // Folder akun ikut pindah ke ADMIN, file sesi tidak hilang.
    await stat(path.join(root, 'DATA_AKUN', 'ADMIN', 'fixturemember', 'session.json'));
    // Realtime tanpa login ulang: sesi lama member kini admin.
    const memberMe = await jsonRequest(base, '/api/me', { cookie: memberLogin.cookie });
    assert.equal(memberMe.payload.user.role, 'admin');
    const memberHeartbeat = await jsonRequest(base, '/api/me/heartbeat', { method: 'POST', cookie: memberLogin.cookie, body: {} });
    assert.equal(memberHeartbeat.payload.role, 'admin');
    // Notifikasi promote menunggu dibaca target, sekali saja sesudah ack.
    assert.equal(memberHeartbeat.payload.roleNotice.role, 'admin');
    assert.equal(memberMe.payload.user.roleNotice.role, 'admin');
    const ack = await jsonRequest(base, '/api/me/role-notice/ack', {
      method: 'POST', cookie: memberLogin.cookie, body: { at: memberHeartbeat.payload.roleNotice.at },
    });
    assert.equal(ack.status, 200);
    const heartbeatAfterAck = await jsonRequest(base, '/api/me/heartbeat', { method: 'POST', cookie: memberLogin.cookie, body: {} });
    assert.equal(heartbeatAfterAck.payload.roleNotice, null);
    // Hak admin langsung berlaku.
    assert.equal((await jsonRequest(base, '/api/admin/users', { cookie: memberLogin.cookie })).status, 200);

    // Demote admin -> member.
    const demoted = await roleRoute(mainLogin.cookie, member.id, 'member');
    assert.equal(demoted.status, 200);
    assert.equal(demoted.payload.user.role, 'member');
    await stat(path.join(root, 'DATA_AKUN', 'MEMBER', 'fixturemember', 'session.json'));
    const memberMeAfter = await jsonRequest(base, '/api/me', { cookie: memberLogin.cookie });
    assert.equal(memberMeAfter.payload.user.role, 'member');
    assert.equal(memberMeAfter.payload.user.roleNotice.role, 'member', 'notifikasi demote jujur menunggu dibaca');
    assert.equal((await jsonRequest(base, '/api/admin/users', { cookie: memberLogin.cookie })).status, 403);

    // Tercatat per user + audit.
    const store = JSON.parse(await readFile(path.join(dataDir, 'store.json'), 'utf8'));
    const saved = store.users.find((item) => item.id === member.id);
    assert.equal(saved.role, 'member');
    assert.equal(saved.roleChangedBy, main.id);
    assert.ok(saved.roleChangedAt);
    assert.deepEqual(
      store.adminAudit.filter((entry) => entry.targetId === member.id).map((entry) => entry.action),
      ['role_admin', 'role_member'],
    );
  } finally {
    if (child && child.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([new Promise((resolve) => child.once('exit', resolve)), wait(3000)]);
      if (child.exitCode === null) child.kill('SIGKILL');
    }
    await rm(temp, { recursive: true, force: true });
  }
});
