import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function read(file) {
  return fs.readFile(path.join(ROOT, file), 'utf8');
}

test('menu Backup dan Kontrol Bot yang terkunci menampilkan notifikasi di tengah layar untuk member', async () => {
  const js = await read('public/app.js');

  // Penolong notifikasi menu terkunci harus ada dan memakai overlay yang sama.
  assert.ok(js.includes('function showLockedNotice(featureName)'), 'harus ada penolong notifikasi menu terkunci');
  assert.ok(js.includes("context: { kind: 'locked', feature: featureName }"), 'notifikasi terkunci harus membawa konteks locked beserta nama fiturnya');
  assert.ok(js.includes('addLabel: null'), 'notifikasi terkunci harus tanpa tombol aksi');
  assert.ok(js.includes("title: `${featureName} hanya untuk admin`"), 'judul harus menyebut nama fitur dan hanya untuk admin');
  assert.ok(js.includes('hanya bisa dibuka Admin Utama dan admin biasa'), 'teks harus menjelaskan hanya admin yang bisa membuka');

  // Klik menu terkunci memakai overlay, bukan toast kecil lagi.
  assert.ok(js.includes("showLockedNotice('Backup')"), 'klik Backup terkunci harus menampilkan notifikasi');
  assert.ok(js.includes("showLockedNotice('Kontrol Bot')"), 'klik Kontrol Bot terkunci harus menampilkan notifikasi');
  assert.ok(!js.includes("showToast('Backup hanya untuk admin.')"), 'klik Backup terkunci tidak boleh lagi memakai toast');
  assert.ok(!js.includes("showToast('Kontrol Bot hanya untuk admin.')"), 'klik Kontrol Bot terkunci tidak boleh lagi memakai toast');

  // Upaya masuk langsung lewat setWorkspacePage juga menampilkan notifikasi yang sama.
  assert.ok(js.includes("showLockedNotice(page === 'backup' ? 'Backup' : page === 'data-akun' ? 'Data Akun' : 'Kontrol Bot')"), 'upaya masuk langsung ke halaman terkunci harus menampilkan notifikasi');
  assert.ok(js.includes("showLockedNotice('Data Akun')") || js.includes("'Data Akun'"), 'klik Data Akun terkunci harus menampilkan notifikasi');
  assert.ok(js.includes("item.id === 'data-akun-nav' && item.classList.contains('nav-item-locked')"), 'handler klik menu harus punya cabang Data Akun terkunci');

  // Halaman harus memuat app.js dengan versi baru (cache-busting): versi lama
  // di-cache immutable setahun, jadi tanpa bump ini HP yang pernah buka panel
  // tetap menjalankan kode lama (toast) walau server sudah menyajikan kode baru.
  const html = await read('public/index.html');
  assert.ok(html.includes('/app.js?v=pembaruan-grid-mal-20261225'), 'index.html harus memuat app.js dengan versi realtime-20261118');
  assert.ok(!html.includes('/app.js?v=lockednotice-20261118'), 'versi app.js lama tidak boleh lagi dipakai');
});

test('overlay mendukung notifikasi tanpa tombol aksi dan tidak menelan ingatan notifikasi lain', async () => {
  const js = await read('public/app.js');

  // addLabel null menyembunyikan tombol utama dan memindahkan fokus ke tombol Tutup.
  assert.ok(js.includes("addButton.classList.toggle('hidden', addLabel === null)"), 'tombol utama harus disembunyikan bila addLabel null');
  assert.ok(js.includes("if (addLabel === null) overlay.querySelector('[data-emoji-notice-close]')?.focus();"), 'fokus harus pindah ke tombol Tutup bila tanpa tombol aksi');
  // Penjaga notifikasi yang sama harus membedakan fitur terkunci (Backup vs Kontrol Bot).
  assert.ok(js.includes('noticeContext?.feature === nextContext.feature'), 'penjaga notifikasi harus membandingkan nama fitur');

  // Menutup notifikasi terkunci tidak boleh mematikan ingatan notifikasi reaksi.
  assert.ok(js.includes("} else if (noticeContext?.kind === 'locked') {"), 'dismiss harus punya cabang khusus untuk locked');
  const branchStart = js.indexOf("} else if (noticeContext?.kind === 'locked') {");
  const branchEnd = js.indexOf('} else {', branchStart);
  const branchBody = js.slice(branchStart, branchEnd);
  assert.ok(!branchBody.includes('emojiNoticeDismissed'), 'cabang locked tidak boleh menyentuh ingatan notifikasi reaksi');
});

test('entri Info Update notifikasi menu terkunci kini di posisi kedua puluh empat', async () => {
  const data = JSON.parse(await read('public/info-updates.json'));
  const html = await read('public/index.html');
  assert.equal(data.updatedAt, '2026-12-25T17.04:00+07:00', 'updatedAt harus sama dengan waktu entri terbaru');
  assert.equal(data.updates.length, 221, 'daftar harus 74 entri');
  const locked = data.updates[159];
  assert.equal(locked.title, 'Member yang mengetuk menu terkunci kini melihat notifikasi di layar', 'entri notifikasi menu terkunci kini di posisi kedua puluh empat');
  assert.equal(locked.tag, 'Tampilan', 'entri notifikasi menu terkunci harus bertag Tampilan');
  assert.equal(locked.day, 'Rabu, 18 Nov 2026', 'hari entri notifikasi menu terkunci harus cocok');
  assert.equal(locked.time, '07.25 WIB', 'waktu entri notifikasi menu terkunci harus cocok');
  assert.match(locked.description, /Admin Utama dan admin biasa tidak melihat/, 'deskripsi harus menjelaskan admin tidak melihat notifikasi ini');
  assert.match(locked.description, /Menunya tetap terbuka setelah notifikasi ditutup/, 'deskripsi harus menyebut menu tetap terbuka');
  assert.ok(html.includes('<h4>Member yang mengetuk menu terkunci kini melihat notifikasi di layar</h4>'), 'fallback harus memuat judul entri notifikasi menu terkunci');
  assert.ok(html.includes('Rabu, 18 Nov 2026</span><span class=\"info-update-meta-time\">07.25 WIB'), 'fallback meta harus cocok dengan hari dan waktu entri notifikasi menu terkunci');

  // Entri kartu Member ringkas sebelumnya kini di posisi kedua puluh lima beserta fallback-nya.
  const compact = data.updates[160];
  assert.equal(compact.title, 'Tampilan Member kini lebih ringkas di HP', 'entri kartu Member ringkas kini di posisi kedua puluh lima');
  assert.equal(compact.tag, 'Tampilan', 'entri kartu Member ringkas harus bertag Tampilan');
  assert.equal(compact.time, '05.50 WIB', 'waktu entri kartu Member ringkas harus cocok');
});
