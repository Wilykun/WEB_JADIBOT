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
  const showFn = pick(/function showInfoUpdateNoticeModal\(unseen, \{ buildChanged = false \} = \{\}\) \{[\s\S]*?\n\}/, 'fungsi showInfoUpdateNoticeModal harus bisa diekstrak');
  const hideFn = pick(/function hideInfoUpdateNoticeModal\(\) \{[\s\S]*?\n\}/, 'fungsi hideInfoUpdateNoticeModal harus bisa diekstrak');
  const dismissFn = pick(/async function markInfoUpdateNoticeDismissed\(\) \{[\s\S]*?\n\}/, 'fungsi markInfoUpdateNoticeDismissed harus bisa diekstrak');
  const notifyFn = pick(/function notifyNewInfoUpdate\(updates, seen, liveBuild = null\) \{[\s\S]*?\n\}/, 'fungsi notifyNewInfoUpdate harus bisa diekstrak');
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
    const timerText = makeEl();
    const timerFill = makeEl();
    timerFill.style = {};
    const document = { body: { style: { overflow: '' } }, querySelector(sel) {
      if (sel === '#info-update-notice-overlay') return overlay;
      if (sel === '#info-update-notice-list') return list;
      if (sel === '#info-update-notice-count') return countEl;
      if (sel === '#info-update-notice-timer-text') return timerText;
      if (sel === '#info-update-notice-timer-fill') return timerFill;
      return null;
    } };
    let renders = 0;
    function createInfoUpdateItem(update) { renders += 1; return { title: update.title }; }
    // RONDE 46: hide memanggil markInfoUpdateNoticeDismissed (fetch ke server).
    async function fetch() { return { ok: true }; }
    // Timer hitung mundur di-stub: show memanggilnya, tapi interval asli
    // tidak dijalankan di eval ini (diuji terpisah lewat sim + tes timer).
    const loadedPanelBuild = 'slug-lama';
    let infoUpdateNoticePendingBuild = null;
    let infoUpdateNoticeDismissedBuild = null;
    function infoUpdateContentHash(update) { return update?.hash || ''; }
    function startInfoUpdateNoticeAutoReload() {}
    function stopInfoUpdateNoticeAutoReload() {}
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
    notifyNewInfoUpdate(entryA, null);
    out.secondRenders = renders;
    notifyNewInfoUpdate(entryB, null);
    out.thirdItems = list.children.length;
    out.thirdRenders = renders;
    hideInfoUpdateNoticeModal();
    out.afterHideHidden = overlay.classList.contains('hidden');
    out.bodyRestoredAfterHide = document.body.style.overflow;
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
  // Hitung mundur 5 detik ADA (dikembalikan atas permintaan Wily) — tapi
  // hanya berjalan saat tab terlihat (lihat tes timer di bawah).
  assert.ok(js.includes('const INFO_UPDATE_NOTICE_AUTO_RELOAD_SECONDS = 5'), 'hitung mundur muat ulang otomatis harus 5 detik');
  assert.ok(js.includes('function startInfoUpdateNoticeAutoReload()'), 'modal harus memulai hitung mundur saat tampil');
  assert.ok(js.includes("document.visibilityState !== 'visible'"), 'hitung mundur harus jeda saat tab di latar');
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
  assert.ok(js.includes("body: JSON.stringify({ dismissed: { day: newest.day, time: newest.time, title: newest.title, hash: infoUpdateContentHash(newest) } })"), 'penanda tutup harus dikirim sebagai dismissed');
  assert.ok(js.includes('void markInfoUpdateNoticeDismissed();'), 'Tutup harus menyimpan penanda tutup ke server');
  assert.ok(js.includes("if (!buildChanged && seen?.dismissed && marker === infoUpdateMarker(seen.dismissed)) return;"), 'pemeriksa harus menghormati penanda tutup dari server');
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
  const showFn = pick(/function showInfoUpdateNoticeModal\(unseen, \{ buildChanged = false \} = \{\}\) \{[\s\S]*?\n\}/, 'fungsi showInfoUpdateNoticeModal harus bisa diekstrak');
  const notifyFn = pick(/function notifyNewInfoUpdate\(updates, seen, liveBuild = null\) \{[\s\S]*?\n\}/, 'fungsi notifyNewInfoUpdate harus bisa diekstrak');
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
    const loadedPanelBuild = 'slug-lama';
    let infoUpdateNoticePendingBuild = null;
    let infoUpdateNoticeDismissedBuild = null;
    function infoUpdateContentHash(update) { return update?.hash || ''; }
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

test('modal Pembaruan punya hitung mundur 5 detik yang hanya jalan saat tab terlihat', async () => {
  const js = await read('public/app.js');
  // Hitung mundur ADA (dikembalikan atas permintaan Wily): tampilkan teks +
  // bilah, lalu muat ulang otomatis sesudah 5 detik — TAPI hanya saat tab
  // terlihat. Bila tab di latar, hitung mundur jeda supaya modal tidak hilang
  // sebelum pengguna sempat melihatnya.
  assert.ok(js.includes('const INFO_UPDATE_NOTICE_AUTO_RELOAD_SECONDS = 5'), 'hitung mundur harus 5 detik');
  assert.ok(js.includes('function startInfoUpdateNoticeAutoReload()'), 'harus ada pemulai hitung mundur');
  assert.ok(js.includes('function stopInfoUpdateNoticeAutoReload()'), 'harus ada penghenti hitung mundur');
  assert.ok(js.includes('function renderInfoUpdateNoticeTimer()'), 'harus ada render teks + bilah hitung mundur');
  assert.ok(js.includes("document.visibilityState !== 'visible'"), 'hitung mundur harus jeda saat tab tidak terlihat');
  assert.ok(js.includes('infoUpdateNoticeAutoReloadRemaining -= 1;'), 'hitung mundur harus berkurang tiap detik saat tab terlihat');
  assert.ok(js.includes('void reloadAfterInfoUpdateNotice();'), 'sesudah hitung mundur habis halaman dimuat ulang otomatis');
  // Timer dimulai saat modal tampil dan dihentikan saat modal ditutup.
  assert.ok(js.includes('startInfoUpdateNoticeAutoReload();'), 'modal tampil harus memulai hitung mundur');
  const hideFn = js.match(/function hideInfoUpdateNoticeModal\(\) \{[\s\S]*?\n\}/);
  assert.ok(hideFn, 'fungsi sembunyikan modal harus bisa diekstrak');
  assert.ok(hideFn[0].includes('stopInfoUpdateNoticeAutoReload();'), 'modal ditutup harus menghentikan hitung mundur');
  const dismissAllFn = js.match(/async function dismissAllInfoUpdateNotice\(\) \{[\s\S]*?\n\}/);
  assert.ok(dismissAllFn, 'fungsi Tutup semua harus bisa diekstrak');
  assert.ok(dismissAllFn[0].includes('stopInfoUpdateNoticeAutoReload();'), 'Tutup semua harus menghentikan hitung mundur');
  // Tombol "Muat ulang" manual tetap ada dan tetap menyimpan penanda tutup
  // dulu sebelum memuat ulang — itu pilihan pengguna, bukan otomatis.
  assert.ok(js.includes('async function reloadAfterInfoUpdateNotice()'), 'fungsi muat ulang manual harus tetap ada');
  const reloadFn = js.match(/async function reloadAfterInfoUpdateNotice\(\) \{[\s\S]*?\n\}/);
  assert.ok(reloadFn, 'fungsi muat ulang manual harus bisa diekstrak');
  assert.ok(reloadFn[0].includes('markInfoUpdateNoticeDismissed()'), 'muat ulang manual harus simpan penanda tutup dulu');
  assert.ok(reloadFn[0].includes('Promise.race'), 'fetch penanda yang menggantung tidak boleh menahan muat ulang');
  assert.ok(reloadFn[0].includes('location.reload();'), 'muat ulang manual harus memuat ulang halaman');
});

test('modal Pembaruan punya timer hitung mundur (teks + bilah) dan tombol Muat ulang manual tetap ada', async () => {
  const html = await read('public/index.html');
  const css = await read('public/style.css');
  const js = await read('public/app.js');
  assert.ok(html.includes('id="info-update-notice-timer-text"'), 'teks timer hitung mundur harus ada di modal');
  assert.ok(html.includes('id="info-update-notice-timer-fill"'), 'bilah timer hitung mundur harus ada di modal');
  assert.ok(css.includes('.info-update-notice-timer{'), 'timer harus punya gaya');
  assert.ok(css.includes('.info-update-notice-timer-bar{'), 'bilah timer harus punya gaya');
  assert.ok(js.includes('startInfoUpdateNoticeAutoReload'), 'modal harus memulai hitung mundur muat ulang otomatis');
  assert.ok(js.includes('void reloadAfterInfoUpdateNotice();'), 'tombol Muat ulang harus lewat jalur yang menyimpan penanda tutup dulu');
});

test('modal Pembaruan menempel: ketuk latar tidak menutup, fokus awal ke Tutup bukan Muat ulang', async () => {
  const js = await read('public/app.js');
  // Ketuk latar (backdrop) TIDAK boleh menutup modal: ketukan tak sengaja di
  // luar kartu membuat notif hilang sebelum sempat dibaca dan menyimpan
  // penanda tutup — modal hanya tertutup lewat tombolnya sendiri.
  const overlayHandler = js.match(/document\.querySelector\('#info-update-notice-overlay'\)\?\.addEventListener\('click', \(event\) => \{[\s\S]*?\n\}\);/);
  assert.ok(overlayHandler, 'penangan klik overlay notif harus bisa diekstrak');
  assert.ok(!overlayHandler[0].includes('event.target === event.currentTarget'), 'ketuk latar tidak boleh menutup modal');
  assert.ok(overlayHandler[0].includes("event.target.closest('[data-info-update-notice-close]')"), 'tombol Tutup tetap menutup modal');
  assert.ok(overlayHandler[0].includes("event.target.closest('[data-info-update-notice-dismiss-all]')"), 'tombol Tutup semua tetap berfungsi');
  assert.ok(overlayHandler[0].includes("event.target.closest('[data-info-update-notice-reload]')"), 'tombol Muat ulang tetap berfungsi');
  // Fokus awal jatuh ke Tutup (bukan Muat ulang): Enter/Space tak sengaja
  // tidak boleh memuat ulang halaman dan menghilangkan modal.
  assert.ok(js.includes("overlay.querySelector('[data-info-update-notice-close]')?.focus();"), 'fokus awal modal harus ke tombol Tutup');
  assert.ok(!js.includes("overlay.querySelector('[data-info-update-notice-reload]')?.focus();"), 'fokus awal modal tidak boleh ke tombol Muat ulang');
});

test('tab lama mendeteksi slug build baru: modal muncul realtime walau entri sudah dibaca/ditutup', async () => {
  const js = await read('public/app.js');
  const server = await read('server/index.js');
  assert.ok(server.includes('function panelBuildSlug()'), 'server harus membaca slug build live dari index.html');
  assert.ok(server.includes('build: panelBuildSlug()'), 'health harus memuat slug build live');
  assert.ok(js.includes('const loadedPanelBuild ='), 'klien harus tahu slug yang dimuat tab ini');
  assert.ok(js.includes("fetch('/api/health', { cache: 'no-store' })"), 'pemeriksa harus membaca slug live tanpa cache');
  assert.ok(js.includes('notifyNewInfoUpdate(updates, seen, liveBuild);'), 'slug live harus diteruskan ke penentu notifikasi');
  assert.ok(js.includes('Versi panel baru tersedia'), 'modal versi baru harus menjelaskan muat ulang');
  // Hash isi: entri diamandemen (judul/jam sama, deskripsi berubah) adalah
  // penanda baru, jadi modal muncul lagi.
  assert.ok(js.includes('function infoUpdateContentHash(update)'), 'penanda entri harus memakai hash isi');
  assert.ok(js.includes('hash: infoUpdateContentHash(newest)'), 'penanda dibaca/tutup harus menyimpan hash isi');
  assert.ok(server.includes("hash: String(body?.hash || '')"), 'server harus menyimpan hash penanda dibaca');
});

test('modal Pembaruan muat utuh: daftar scroll di dalam, tombol selalu terlihat, jeda saat interaksi', async () => {
  const css = await read('public/style.css');
  const js = await read('public/app.js');
  assert.ok(css.includes('.info-update-notice-card{display:flex;flex-direction:column;overflow:hidden}'), 'kartu modal harus flex kolom muat layar');
  assert.ok(css.includes('.info-update-notice-list{flex:1 1 auto;min-height:0}'), 'daftar entri harus scroll di dalam modal');
  assert.ok(css.includes('.info-update-notice-actions{position:sticky;bottom:0'), 'tombol modal harus selalu terlihat di bawah');
  assert.ok(css.includes('.info-update-notice-list .info-update-item h4{min-height:0;overflow-wrap:anywhere}'), 'judul entri modal tidak boleh kepotong');
  assert.ok(js.includes('function pauseInfoUpdateNoticeForInteraction()'), 'interaksi user harus menjeda hitung mundur');
  assert.ok(js.includes('infoUpdateNoticeInteractionPaused) return;'), 'hitung mundur harus berhenti saat user berinteraksi');
  assert.ok(js.includes('Muat ulang otomatis dijeda'), 'jeda hitung mundur harus jujur tertulis');
});
