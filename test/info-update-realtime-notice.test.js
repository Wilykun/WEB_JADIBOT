import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function read(file) {
  return fs.readFile(path.join(ROOT, file), 'utf8');
}

test('panel memeriksa Info Update tiap 15 detik dan memberi notifikasi saat ada entri baru', async () => {
  const js = await read('public/app.js');
  assert.ok(js.includes('function startInfoUpdateNoticePolling()'), 'pemeriksa notifikasi harus ada');
  assert.ok(js.includes('infoUpdateNoticeTimer = window.setInterval(() => { void checkInfoUpdateNotice(); }, 15000);'), 'pemeriksa harus jalan tiap 15 detik supaya modal muncul cepat');
  assert.ok(js.includes('if (infoUpdateNoticeTimer) return;'), 'pemeriksa tidak boleh jalan ganda');
  assert.ok(js.includes('startInfoUpdateNoticePolling();'), 'pemeriksa harus dimulai setelah login');
  assert.ok(js.includes("fetch('/info-updates.json', { cache: 'no-store' })"), 'pemeriksa harus membaca daftar terbaru tanpa cache');
  assert.ok(js.includes('void refreshInfoUpdateBadge(updates);'), 'pemeriksa harus memperbarui badge dari data yang sama tanpa unduh ulang');
  assert.ok(js.includes("fetch('/api/info-updates/seen', { credentials: 'same-origin' })"), 'pemeriksa harus membaca penanda dibaca supaya tahu update mana yang belum dibaca');
});

test('kembali ke tab atau jendela langsung memeriksa Info Update tanpa menunggu interval', async () => {
  const js = await read('public/app.js');
  assert.ok(js.includes('function checkInfoUpdateNoticeOnReturn()'), 'harus ada pemeriksa saat kembali ke tab');
  assert.ok(js.includes("document.addEventListener('visibilitychange', () => {\n  if (document.visibilityState === 'visible') checkInfoUpdateNoticeOnReturn();\n});"), 'kembali ke tab harus langsung memeriksa');
  assert.ok(js.includes("window.addEventListener('focus', checkInfoUpdateNoticeOnReturn);"), 'jendela kembali fokus harus langsung memeriksa');
  assert.ok(js.includes('if (!currentUser) return;\n  void checkInfoUpdateNotice();'), 'pemeriksa saat kembali harus diam kalau belum masuk');
});

test('satu entri Info Update baru hanya memunculkan modal sekali, dengan semua update yang belum dibaca', async () => {
  const js = await read('public/app.js');
  const pick = (re, label) => {
    const m = js.match(re);
    assert.ok(m, label);
    return m[0];
  };
  const markerDecl = pick(/let lastNotifiedInfoUpdateMarker = null;/, 'penanda terakhir harus ada');
  const dismissedDecl = pick(/let infoUpdateNoticeDismissedMarker = null;/, 'penanda yang sudah ditutup harus ada');
  const shownDecl = pick(/let infoUpdateNoticeShownMarker = null;/, 'penanda yang sedang tampil harus ada');
  const unseenDecl = pick(/let infoUpdateNoticeUnseen = \[\];/, 'daftar update belum dibaca di modal harus ada');
  const prevOverflowDecl = pick(/let infoUpdateNoticePreviousOverflow = '';/, 'penanda overflow sebelumnya harus ada');
  const markerFn = pick(/function infoUpdateMarker\(update\) \{[\s\S]*?\n\}/, 'fungsi infoUpdateMarker harus bisa diekstrak');
  const countFn = pick(/function countUnreadInfoUpdates\(updates, seen\) \{[\s\S]*?\n\}/, 'fungsi countUnreadInfoUpdates harus bisa diekstrak');
  const unseenFn = pick(/function unseenInfoUpdates\(updates, seen\) \{[\s\S]*?\n\}/, 'fungsi unseenInfoUpdates harus bisa diekstrak');
  const showFn = pick(/function showInfoUpdateNoticeModal\(unseen\) \{[\s\S]*?\n\}/, 'fungsi showInfoUpdateNoticeModal harus bisa diekstrak');
  const hideFn = pick(/function hideInfoUpdateNoticeModal\(\) \{[\s\S]*?\n\}/, 'fungsi hideInfoUpdateNoticeModal harus bisa diekstrak');
  const dismissFn = pick(/async function markInfoUpdateNoticeDismissed\(\) \{[\s\S]*?\n\}/, 'fungsi markInfoUpdateNoticeDismissed harus bisa diekstrak');
  const notifyFn = pick(/function notifyNewInfoUpdate\(updates, seen\) \{[\s\S]*?\n\}/, 'fungsi notifyNewInfoUpdate harus bisa diekstrak');
  const program = `
    ${markerDecl}
    ${dismissedDecl}
    ${shownDecl}
    ${unseenDecl}
    ${prevOverflowDecl}
    function makeEl() {
      const el = {
        classList: { _s: new Set(['hidden']), contains(c) { return this._s.has(c); }, add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); } },
        textContent: '', children: [],
        replaceChildren() { this.children = []; },
        append(child) { this.children.push(child); },
        querySelector() { return { focus() {} }; },
      };
      return el;
    }
    const overlay = makeEl();
    const list = makeEl();
    const countEl = makeEl();
    const document = { body: { style: { overflow: '' } }, querySelector(sel) {
      if (sel === '#info-update-notice-overlay') return overlay;
      if (sel === '#info-update-notice-list') return list;
      if (sel === '#info-update-notice-count') return countEl;
      if (sel === '#info-update-notice-timer-text') return timerText;
      if (sel === '#info-update-notice-timer-fill') return timerFill;
      return null;
    } };
    const timerText = makeEl();
    const timerFill = makeEl();
    timerFill.style = {};
    // Hitung mundur 5 detik: show memulai, entri baru me-restart, Tutup menghentikan.
    let autoReloadStarts = 0;
    let autoReloadStops = 0;
    function startInfoUpdateNoticeAutoReload() { autoReloadStarts += 1; }
    function stopInfoUpdateNoticeAutoReload() { autoReloadStops += 1; }
    let renders = 0;
    function createInfoUpdateItem(update) { renders += 1; return { title: update.title }; }
    // RONDE 46: hide memanggil markInfoUpdateNoticeDismissed (fetch ke server).
    async function fetch() { return { ok: true }; }
    ${markerFn}
    ${countFn}
    ${unseenFn}
    ${showFn}
    ${hideFn}
    ${dismissFn}
    ${notifyFn}
    const entryA = [{ day: 'Jumat, 20 Nov 2026', time: '06.24 WIB', title: 'Info Update kini memberi notifikasi realtime' }];
    const entryB = [{ day: 'Jumat, 20 Nov 2026', time: '06.30 WIB', title: 'Entri berikutnya' }, entryA[0]];
    const out = {};
    notifyNewInfoUpdate(entryA, null);
    out.firstShown = !overlay.classList.contains('hidden');
    out.bodyLockedAfterShow = document.body.style.overflow;
    out.firstCount = countEl.textContent;
    out.firstItems = list.children.length;
    out.firstRenders = renders;
    out.autoReloadStartsAfterFirst = autoReloadStarts;
    notifyNewInfoUpdate(entryA, null);
    out.secondRenders = renders;
    out.autoReloadStartsAfterSame = autoReloadStarts;
    notifyNewInfoUpdate(entryB, null);
    out.thirdItems = list.children.length;
    out.thirdRenders = renders;
    out.autoReloadStartsAfterNew = autoReloadStarts;
    hideInfoUpdateNoticeModal();
    out.afterHideHidden = overlay.classList.contains('hidden');
    out.bodyRestoredAfterHide = document.body.style.overflow;
    out.autoReloadStopsAfterHide = autoReloadStops;
    notifyNewInfoUpdate(entryB, null);
    out.afterDismissRenders = renders;
    out.afterDismissHidden = overlay.classList.contains('hidden');
    out;
  `;
  const out = eval(program);
  assert.equal(out.firstShown, true, 'modal harus muncul saat ada update belum dibaca');
  assert.equal(out.bodyLockedAfterShow, 'hidden', 'scroll halaman di belakang modal harus terkunci saat modal tampil');
  assert.equal(out.bodyRestoredAfterHide, '', 'scroll halaman harus kembali setelah modal ditutup');
  assert.equal(out.firstCount, '1 pembaruan baru belum dibaca.', 'hitungan modal harus akurat untuk satu update');
  assert.equal(out.firstItems, 1, 'modal harus menampilkan satu update yang belum dibaca');
  assert.equal(out.secondRenders, out.firstRenders, 'entri yang sama tidak boleh memunculkan ulang modal');
  assert.equal(out.thirdItems, 2, 'entri baru harus menampilkan semua update yang belum dibaca, bukan hanya yang terbaru');
  assert.equal(out.thirdRenders, out.firstRenders + 2, 'entri baru harus me-render ulang daftar modal');
  assert.equal(out.afterHideHidden, true, 'Tutup harus menyembunyikan modal');
  assert.equal(out.afterDismissRenders, out.thirdRenders, 'entri yang sudah ditutup tidak boleh memunculkan ulang modal');
  assert.equal(out.afterDismissHidden, true, 'modal tetap tersembunyi setelah ditutup');
  assert.equal(out.autoReloadStartsAfterFirst, 1, 'modal tampil harus memulai hitung mundur muat ulang');
  assert.equal(out.autoReloadStartsAfterSame, 1, 'entri yang sama tidak boleh me-restart hitung mundur');
  assert.equal(out.autoReloadStartsAfterNew, 2, 'entri baru harus me-restart hitung mundur dari 5 detik');
  assert.equal(out.autoReloadStopsAfterHide, 1, 'Tutup harus menghentikan hitung mundur supaya halaman tidak termuat ulang');
});

test('badge Info Update bisa memakai daftar yang sudah diunduh pemeriksa notifikasi', async () => {
  const js = await read('public/app.js');
  assert.ok(js.includes('async function refreshInfoUpdateBadge(prefetchedUpdates)'), 'badge harus menerima daftar yang sudah diunduh');
  assert.ok(js.includes("if (updates) {\n      seenResponse = await fetch('/api/info-updates/seen'"), 'daftar yang sudah ada tidak boleh diunduh ulang');
});

test('modal notifikasi Info Update ada di HTML dan memakai ikon kategori', async () => {
  const html = await read('public/index.html');
  const js = await read('public/app.js');
  const css = await read('public/style.css');
  assert.ok(html.includes('id="info-update-notice-overlay"'), 'modal notifikasi Info Update harus ada di HTML');
  assert.ok(html.includes('id="info-update-notice-list"'), 'daftar update di modal harus ada');
  assert.ok(html.includes('id="info-update-notice-count"'), 'hitungan update belum dibaca harus ada');
  assert.ok(html.includes('data-info-update-notice-reload'), 'tombol Muat ulang harus ada');
  assert.ok(html.includes('data-info-update-notice-dismiss-all'), 'tombol Tutup semua harus ada');
  assert.ok(html.includes('data-info-update-notice-close'), 'tombol Tutup harus ada');
  assert.ok(html.includes('data-info-update-notice-more'), 'tautan Lihat update sebelumnya harus ada');
  assert.ok(js.includes('createInfoUpdateItem(update)'), 'item modal harus memakai renderer Info Update yang sama supaya ikon SVG kategorinya ikut');
  assert.ok(js.includes('function dismissAllInfoUpdateNotice()'), 'Tutup semua harus menandai semua update sebagai dibaca');
  assert.ok(css.includes('.info-update-notice-list'), 'daftar modal harus bisa digulir');
  assert.ok(css.includes('.info-update-notice-card'), 'kartu modal harus punya lebar sendiri');
  // Scroll modal tidak boleh merambat ke halaman di belakangnya.
  assert.ok(css.includes('overscroll-behavior:contain'), 'daftar dan kartu modal harus menahan rambatan scroll');
  assert.ok(css.includes('.info-update-notice-list{list-style:none;margin:0 0 10px;padding:0;max-height:min(46dvh,360px);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(104,190,132,.42) transparent;display:flex;flex-direction:column;gap:10px}'), 'daftar modal harus memakai scrollbar tipis dan menahan rambatan scroll');
  assert.ok(js.includes("document.body.style.overflow = 'hidden';"), 'modal tampil harus mengunci scroll halaman');
  assert.ok(js.includes('document.body.style.overflow = infoUpdateNoticePreviousOverflow;'), 'modal ditutup harus mengembalikan scroll halaman');
});

test('ronde 46: Tutup menyimpan penanda tutup ke server supaya modal tidak muncul lagi setelah refresh', async () => {
  const js = await read('public/app.js');
  const server = await read('server/index.js');
  assert.ok(js.includes('function markInfoUpdateNoticeDismissed()'), 'harus ada fungsi simpan penanda tutup');
  assert.ok(js.includes("body: JSON.stringify({ dismissed: { day: newest.day, time: newest.time, title: newest.title } })"), 'penanda tutup harus dikirim sebagai dismissed');
  assert.ok(js.includes('void markInfoUpdateNoticeDismissed();'), 'Tutup harus menyimpan penanda tutup ke server');
  assert.ok(js.includes("if (seen?.dismissed && marker === infoUpdateMarker(seen.dismissed)) return;"), 'pemeriksa harus menghormati penanda tutup dari server');
  assert.ok(server.includes('function writeInfoUpdateDismissed('), 'server harus bisa menyimpan penanda tutup');
  assert.ok(server.includes('dismissed: { ...dismissed, dismissedAt:'), 'penanda tutup harus disimpan dengan waktunya');
  assert.ok(server.includes("if (body?.dismissed && typeof body.dismissed === 'object')"), 'endpoint seen harus menerima penanda tutup');
  assert.ok(!js.includes("marker === infoUpdateNoticeDismissedMarker) return;\n  showInfoUpdateNoticeModal(unseen);"), 'pemeriksa lama tanpa cek server tidak boleh tersisa');
});

test('ronde 46: penanda tutup dari server mencegah modal muncul lagi, entri baru tetap muncul', async () => {
  const js = await read('public/app.js');
  const pick = (re, label) => {
    const m = js.match(re);
    assert.ok(m, label);
    return m[0];
  };
  const dismissedDecl = pick(/let infoUpdateNoticeDismissedMarker = null;/, 'penanda yang sudah ditutup harus ada');
  const shownDecl = pick(/let infoUpdateNoticeShownMarker = null;/, 'penanda yang sedang tampil harus ada');
  const unseenDecl = pick(/let infoUpdateNoticeUnseen = \[\];/, 'daftar update belum dibaca di modal harus ada');
  const prevOverflowDecl = pick(/let infoUpdateNoticePreviousOverflow = '';/, 'penanda overflow sebelumnya harus ada');
  const markerFn = pick(/function infoUpdateMarker\(update\) \{[\s\S]*?\n\}/, 'fungsi infoUpdateMarker harus bisa diekstrak');
  const countFn = pick(/function countUnreadInfoUpdates\(updates, seen\) \{[\s\S]*?\n\}/, 'fungsi countUnreadInfoUpdates harus bisa diekstrak');
  const unseenFn = pick(/function unseenInfoUpdates\(updates, seen\) \{[\s\S]*?\n\}/, 'fungsi unseenInfoUpdates harus bisa diekstrak');
  const showFn = pick(/function showInfoUpdateNoticeModal\(unseen\) \{[\s\S]*?\n\}/, 'fungsi showInfoUpdateNoticeModal harus bisa diekstrak');
  const notifyFn = pick(/function notifyNewInfoUpdate\(updates, seen\) \{[\s\S]*?\n\}/, 'fungsi notifyNewInfoUpdate harus bisa diekstrak');
  const program = `
    ${dismissedDecl}
    ${shownDecl}
    ${unseenDecl}
    ${prevOverflowDecl}
    let lastNotifiedInfoUpdateMarker = null;
    function makeEl() {
      const el = {
        classList: { _s: new Set(['hidden']), contains(c) { return this._s.has(c); }, add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); } },
        textContent: '', children: [],
        replaceChildren() { this.children = []; },
        append(child) { this.children.push(child); },
        querySelector() { return { focus() {} }; },
      };
      return el;
    }
    const overlay = makeEl();
    const list = makeEl();
    const countEl = makeEl();
    const document = { body: { style: { overflow: '' } }, querySelector(sel) {
      if (sel === '#info-update-notice-overlay') return overlay;
      if (sel === '#info-update-notice-list') return list;
      if (sel === '#info-update-notice-count') return countEl;
      if (sel === '#info-update-notice-timer-text') return timerText;
      if (sel === '#info-update-notice-timer-fill') return timerFill;
      return null;
    } };
    const timerText = makeEl();
    const timerFill = makeEl();
    timerFill.style = {};
    function startInfoUpdateNoticeAutoReload() {}
    function stopInfoUpdateNoticeAutoReload() {}
    let renders = 0;
    function createInfoUpdateItem(update) { renders += 1; return { title: update.title }; }
    ${markerFn}
    ${countFn}
    ${unseenFn}
    ${showFn}
    ${notifyFn}
    const entryA = [{ day: 'Sabtu, 28 Nov 2026', time: '13.15 WIB', title: 'Masuk kini bisa pilih akun tersimpan, tanpa ketik sandi' }];
    const entryB = [{ day: 'Sabtu, 28 Nov 2026', time: '13.20 WIB', title: 'Modal Ganti sandi tidak lagi minta sandi sementara' }, entryA[0]];
    const seenDismissedA = { dismissed: { day: entryA[0].day, time: entryA[0].time, title: entryA[0].title } };
    const out = {};
    // Tanpa penanda tutup: modal muncul.
    notifyNewInfoUpdate(entryA, null);
    out.shownWithoutDismiss = !overlay.classList.contains('hidden');
    out.rendersAfterFirst = renders;
    // Dengan penanda tutup dari server untuk entri yang sama: modal TIDAK muncul lagi.
    overlay.classList.add('hidden');
    infoUpdateNoticeShownMarker = null;
    notifyNewInfoUpdate(entryA, seenDismissedA);
    out.hiddenWithServerDismiss = overlay.classList.contains('hidden');
    out.rendersAfterDismiss = renders;
    // Entri baru (lebih baru dari penanda tutup): modal muncul lagi.
    notifyNewInfoUpdate(entryB, seenDismissedA);
    out.shownForNewer = !overlay.classList.contains('hidden');
    out.itemsForNewer = list.children.length;
    out;
  `;
  const out = eval(program);
  assert.equal(out.shownWithoutDismiss, true, 'modal harus muncul tanpa penanda tutup');
  assert.equal(out.hiddenWithServerDismiss, true, 'modal TIDAK boleh muncul lagi untuk entri yang sudah ditutup (penanda server)');
  assert.equal(out.rendersAfterDismiss, out.rendersAfterFirst, 'entri yang sudah ditutup tidak boleh me-render ulang modal');
  assert.equal(out.shownForNewer, true, 'entri baru harus tetap memunculkan modal walau entri lama sudah ditutup');
  assert.equal(out.itemsForNewer, 2, 'entri baru harus menampilkan semua update yang belum dibaca');
});

test('hitung mundur 5 detik di modal Pembaruan lalu muat ulang otomatis, penanda tutup disimpan dulu', async () => {
  const js = await read('public/app.js');
  const pick = (re, label) => {
    const m = js.match(re);
    assert.ok(m, label);
    return m[0];
  };
  const timerDecl = pick(/let infoUpdateNoticeAutoReloadTimer = null;/, 'timer muat ulang harus ada');
  const remainingDecl = pick(/let infoUpdateNoticeAutoReloadRemaining = 0;/, 'sisa hitung mundur harus ada');
  const secondsDecl = pick(/const INFO_UPDATE_NOTICE_AUTO_RELOAD_SECONDS = 5;/, 'hitung mundur harus 5 detik');
  const renderFn = pick(/function renderInfoUpdateNoticeTimer\(\) \{[\s\S]*?\n\}/, 'fungsi render timer harus bisa diekstrak');
  const stopFn = pick(/function stopInfoUpdateNoticeAutoReload\(\) \{[\s\S]*?\n\}/, 'fungsi stop timer harus bisa diekstrak');
  const startFn = pick(/function startInfoUpdateNoticeAutoReload\(\) \{[\s\S]*?\n\}/, 'fungsi start timer harus bisa diekstrak');
  const reloadFn = pick(/async function reloadAfterInfoUpdateNotice\(\) \{[\s\S]*?\n\}/, 'fungsi muat ulang setelah notif harus bisa diekstrak');
  const program = `
    ${timerDecl}
    ${remainingDecl}
    ${secondsDecl}
    const timerText = { textContent: '' };
    const timerFill = { style: { width: '' } };
    const document = { querySelector(sel) {
      if (sel === '#info-update-notice-timer-text') return timerText;
      if (sel === '#info-update-notice-timer-fill') return timerFill;
      return null;
    } };
    let capturedCb = null;
    const cleared = [];
    const window = {
      setInterval(cb) { capturedCb = cb; return 7; },
      clearInterval(id) { cleared.push(id); },
    };
    const order = [];
    async function markInfoUpdateNoticeDismissed() { order.push('dismissed'); }
    const location = { reload() { order.push('reload'); } };
    ${renderFn}
    ${stopFn}
    ${startFn}
    ${reloadFn}
    const out = {};
    startInfoUpdateNoticeAutoReload();
    out.textAtStart = timerText.textContent;
    out.fillAtStart = timerFill.style.width;
    for (let i = 0; i < 10; i += 1) capturedCb();
    out.textAfter1s = timerText.textContent;
    out.fillAfter1s = timerFill.style.width;
    for (let i = 0; i < 40; i += 1) capturedCb();
    out.order = order;
    out.clearedAfterFinish = cleared.slice();
    startInfoUpdateNoticeAutoReload();
    out.textAfterRestart = timerText.textContent;
    stopInfoUpdateNoticeAutoReload();
    out.clearedAfterStop = cleared.slice();
    out;
  `;
  const out = eval(program);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(out.textAtStart, 'Halaman dimuat ulang otomatis dalam 5 detik', 'timer harus mulai dari 5 detik');
  assert.equal(out.fillAtStart, '100%', 'bilah timer harus penuh saat mulai');
  assert.equal(out.textAfter1s, 'Halaman dimuat ulang otomatis dalam 4 detik', 'timer harus berkurang tiap detik');
  assert.equal(out.fillAfter1s, '80%', 'bilah timer harus menyusut mengikuti sisa waktu');
  assert.deepEqual(out.order, ['dismissed', 'reload'], 'habis hitung mundur harus simpan penanda tutup dulu baru muat ulang, supaya modal tidak muncul lagi tanpa henti');
  assert.equal(out.clearedAfterFinish.length, 1, 'interval harus dibersihkan saat hitung mundur habis');
  assert.equal(out.textAfterRestart, 'Halaman dimuat ulang otomatis dalam 5 detik', 'hitung mundur harus mulai lagi dari 5 detik');
  assert.equal(out.clearedAfterStop.length, 2, 'stop harus membersihkan interval');
});

test('modal Pembaruan menampilkan timer hitung mundur yang rapi di layar kecil', async () => {
  const html = await read('public/index.html');
  const css = await read('public/style.css');
  const js = await read('public/app.js');
  assert.ok(html.includes('id="info-update-notice-timer-text"'), 'teks timer hitung mundur harus ada di modal');
  assert.ok(html.includes('id="info-update-notice-timer-fill"'), 'bilah timer hitung mundur harus ada di modal');
  assert.ok(css.includes('.info-update-notice-timer{'), 'timer harus punya gaya sendiri');
  assert.ok(css.includes('.info-update-notice-timer-bar{'), 'bilah timer harus punya gaya sendiri');
  assert.ok(css.includes('.info-update-notice-timer-bar span{'), 'isi bilah timer harus punya gaya sendiri');
  assert.ok(js.includes('void reloadAfterInfoUpdateNotice();'), 'tombol Muat ulang harus lewat jalur yang menyimpan penanda tutup dulu');
});
