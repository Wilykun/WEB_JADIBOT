// Halaman Donasi: QRIS DANA Wily Kun + riwayat + peringkat donatur.
// Klien saja: nav + section + fungsi render/polling/notifikasi. Kontrak
// server (invoice, daftar, webhook) diuji di test/donasi.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('public/index.html');
const js = read('public/app.js');
const css = read('public/style.css');

const STATIC_QRIS = '00020101021126570011ID.DANA.WWW011893600915300009592302090000959230303UMI51440014ID.CO.QRIS.WWW0215ID10254630099160303UMI5204581253033605802ID5908Wily Kun6015Kabupaten Suban61054121163042F93';

test('menu Donasi ada paling atas di grup Utama dan bisa dilihat semua akun', () => {
  const navIndex = html.indexOf('id="donasi-nav"');
  const rankIndex = html.indexOf('id="rankbot-nav"');
  assert.ok(navIndex > -1, 'menu Donasi harus ada di sidebar');
  assert.ok(rankIndex > -1, 'menu Rank Bot harus tetap ada');
  assert.ok(navIndex < rankIndex, 'menu Donasi harus berada sebelum Rank Bot (paling atas grup Utama)');
  assert.ok(navIndex < html.indexOf('href="#profile"'), 'menu Donasi harus tetap di kelompok Utama');
  assert.ok(html.includes('href="#donasi"'), 'menu Donasi harus membuka halaman Donasi');
  assert.ok(html.includes('Donasi</a>'), 'menu Donasi harus bernama Donasi');
  const navTag = html.slice(navIndex, html.indexOf('</a>', navIndex));
  assert.ok(navTag.includes('<svg'), 'menu Donasi harus punya ikon SVG sesuai konteks');
  const navClasses = navTag.match(/class="([^"]*)"/)?.[1] || '';
  assert.ok(!navClasses.split(/\s+/).includes('hidden'), 'menu Donasi tidak boleh tersembunyi');
  assert.ok(!navTag.includes('data-linked-only'), 'menu Donasi tidak butuh WhatsApp tertaut');
});

test('halaman Donasi punya judul, statistik, form, QR, tutorial, riwayat, dan peringkat', () => {
  assert.ok(html.includes('<section id="donasi"'), 'halaman Donasi harus ada');
  assert.ok(html.includes('data-page-view="donasi"'), 'halaman Donasi harus ikut sistem halaman workspace');
  assert.ok(html.includes('<h2 id="donasi-title">Donasi</h2>'), 'halaman Donasi harus berjudul Donasi');
  assert.ok(html.includes('id="donasi-stat-total"'), 'harus ada kartu Total donasi');
  assert.ok(html.includes('id="donasi-stat-count"'), 'harus ada kartu Jumlah donasi');
  assert.ok(html.includes('id="donasi-stat-max"'), 'harus ada kartu Donasi terbesar');
  assert.ok(html.includes('id="donasi-form"'), 'harus ada form donasi');
  assert.ok(html.includes('id="donasi-amount"'), 'form harus punya input nominal');
  assert.ok(html.includes('id="donasi-name"'), 'form harus punya input nama donatur');
  assert.ok(html.includes('id="donasi-message"'), 'form harus punya input pesan');
  assert.ok(html.includes('placeholder="Minimal Rp1.000"'), 'input nominal harus ber-placeholder netral tanpa menyarankan jumlah');
  assert.ok(!html.includes('donasi-chips'), 'tidak boleh ada lagi tombol cepat nominal (chip) di form Donasi');
  assert.ok(!html.includes('data-donasi-amount'), 'tidak boleh ada lagi atribut chip nominal di halaman Donasi');
  assert.ok(html.includes('id="donasi-qr-box"'), 'harus ada area QR dinamis');
  assert.ok(html.includes('id="donasi-qr-amount"'), 'harus ada nominal yang besar');
  assert.ok(html.includes('Wily Kun'), 'area QR harus menyebut nama merchant Wily Kun');
  assert.ok(html.includes('id="donasi-qr-save"'), 'harus ada tombol Simpan gambar QR');
  assert.ok(html.includes('id="donasi-qr-copy"'), 'harus ada tombol Salin nominal');
  assert.ok(html.includes('berlaku 24 jam'), 'harus ada catatan invoice berlaku 24 jam');
  assert.ok(html.includes('Menunggu dibayar'), 'harus ada status Menunggu dibayar');
  assert.ok(html.includes('id="donasi-pending-list"'), 'harus ada daftar invoice pending');
  assert.ok(html.includes('id="donasi-static-qris-img"'), 'harus ada gambar QRIS statis cadangan');
  assert.ok(html.includes('src="/donasi-qris.jpg"'), 'gambar QRIS statis harus memakai /donasi-qris.jpg');
  assert.ok(html.includes('id="donasi-webhook-card"'), 'harus ada kartu secret webhook');
  assert.ok(html.includes('id="donasi-webhook-secret"'), 'kartu webhook harus punya secret');
  assert.ok(html.includes('id="donasi-webhook-url"'), 'kartu webhook harus punya URL');
  assert.ok(html.includes('id="donasi-list"'), 'harus ada daftar riwayat donasi');
  assert.ok(html.includes('id="donasi-ranking"'), 'harus ada peringkat donatur');
  assert.ok(js.includes("donasi: 'Donasi'"), 'judul halaman Donasi harus terdaftar di workspacePageTitles');
  assert.ok(js.includes("document.querySelector('#donasi')?.classList.remove('hidden');"), 'halaman Donasi harus dibuka setelah login');
});

test('donasi seikhlasnya: tanpa batas maksimal, tujuan "buat beli roti dan susu, dan buat beli data internet" tampil', () => {
  assert.ok(html.includes('Donasi seikhlasnya — buat beli roti dan susu, dan buat beli data internet.'), 'tujuan donasi harus tampil di halaman Donasi');
  assert.ok(html.includes('class="donasi-purpose"'), 'kalimat tujuan harus punya gaya sendiri');
  assert.ok(html.includes('Isi nominal seikhlasnya'), 'form harus menyebut nominal seikhlasnya');
  const amountTag = html.slice(html.indexOf('id="donasi-amount"'), html.indexOf('id="donasi-amount"') + 200);
  assert.ok(!amountTag.includes('max='), 'input nominal tidak boleh punya batas maksimal');
  assert.ok(!js.includes('maksimal Rp10.000.000'), 'klien tidak boleh menampilkan batas teknis sebagai batas donasi');
  assert.ok(js.includes('Nominal donasi tidak bisa diproses.'), 'batas teknis di klien harus berpesan netral bila terpicu');
  const server = read('server/index.js');
  assert.ok(!server.includes('maksimal Rp10.000.000'), 'server tidak boleh menampilkan batas teknis sebagai batas donasi');
});

test('tutorial scan menjelaskan dua cara termasuk lewat galeri', () => {
  const tutorial = html.slice(html.indexOf('id="donasi-tutorial"'), html.indexOf('id="donasi-webhook-card"'));
  assert.ok(tutorial.includes('Cara 1'), 'tutorial harus punya Cara 1 (scan langsung)');
  assert.ok(tutorial.includes('Cara 2'), 'tutorial harus punya Cara 2 (lewat gambar)');
  assert.ok(tutorial.includes('galeri'), 'tutorial harus menyebut galeri');
  assert.ok(tutorial.includes('Simpan gambar QR'), 'tutorial harus menyebut tombol Simpan gambar QR');
  assert.ok(tutorial.includes('tidak bisa scan layar sendiri'), 'tutorial harus menjelaskan kenapa cara galeri diperlukan');
  assert.ok(tutorial.includes('JANGAN diubah nominalnya'), 'tutorial harus melarang mengubah nominal');
  assert.ok(tutorial.includes('Rp50.000'), 'tutorial harus mencontohkan nominal yang diketik persis');
  assert.ok(tutorial.includes('sama persis dengan yang diketik'), 'tutorial harus menjelaskan nominal QR sama persis dengan ketikan');
  assert.ok(!tutorial.includes('sudah unik'), 'tutorial tidak boleh lagi menyebut nominal unik');
  assert.ok(!tutorial.includes('Rp50.127'), 'contoh nominal unik lama tidak boleh tersisa di tutorial');
  assert.ok(tutorial.includes('<svg'), 'tutorial harus memakai ikon SVG');
});

test('fungsi Donasi ada: muat, polling, pantau, format waktu, dan render QR', () => {
  assert.ok(js.includes('function loadDonasi()'), 'harus ada pemuat halaman Donasi');
  assert.ok(js.includes("const result = await api('/api/donasi');"), 'Donasi harus dibaca dari /api/donasi');
  assert.ok(js.includes('function startDonasiPolling()'), 'harus ada polling halaman Donasi');
  assert.ok(js.includes('function stopDonasiPolling()'), 'harus ada penghenti polling Donasi');
  assert.ok(js.includes('function startDonasiWatch()'), 'harus ada pantau donasi sejak login');
  assert.ok(js.includes('function formatDonasiWaktu(iso)'), 'harus ada pemformat waktu donasi');
  assert.ok(js.includes('function renderDonasiQr(payload, element)'), 'harus ada perender QR donasi');
  assert.ok(js.includes('function ensureQrcodeGenerator()'), 'pustaka QR harus dimuat malas seperti libphonenumber');
  assert.ok(js.includes("script.src = '/vendor/qrcode-generator.js?v=donasi-fix-20261205';"), 'pustaka QR harus memakai slug cache baru');
  assert.ok(js.includes('function formatRupiah(value)'), 'harus ada pemformat rupiah');
  assert.ok(js.includes('function syncDonasiQrStatus(result)'), 'status kartu QR harus disinkronkan dengan data live');
  assert.ok(js.includes("status.textContent = 'LUNAS';"), 'invoice yang sudah dibayar harus tampil LUNAS di kartu QR');
  assert.ok(js.includes("status.textContent = 'Kedaluwarsa';"), 'invoice yang tidak lagi pending dan tidak dibayar harus tampil Kedaluwarsa');
  assert.ok(js.includes(`const DONASI_STATIC_QRIS = '${STATIC_QRIS}';`), 'payload QRIS statis harus sama dengan QRIS DANA Wily');
  assert.ok(js.includes("if (page === 'donasi') {"), 'membuka Donasi harus memuat data');
  assert.ok(js.includes('startDonasiPolling();'), 'membuka Donasi harus memulai polling');
  assert.ok(js.includes('stopDonasiPolling();'), 'meninggalkan Donasi harus menghentikan polling');
  assert.ok(js.includes('startDonasiWatch();'), 'pantau donasi harus dimulai setelah login');
});

test('formatDonasiWaktu menghasilkan format Indonesia yang diminta (fungsi asli dijalankan)', () => {
  const match = js.match(/function formatDonasiWaktu\(iso\) \{[\s\S]*?\n\}/);
  assert.ok(match, 'fungsi formatDonasiWaktu harus bisa diekstrak dari app.js');
  const format = eval(`(${match[0].replace('function formatDonasiWaktu', 'function')})`);
  assert.equal(format('2026-12-05T07:22:00.000Z'), 'Sabtu, 5 Des 2026 · 14.22 WIB', 'tanggal contoh harus diformat persis seperti yang diminta');
  assert.equal(format('bukan-tanggal'), '—', 'tanggal invalid harus jadi tanda —');
  assert.equal(format(''), '—', 'tanggal kosong harus jadi tanda —');
});

test('notifikasi "Donasi masuk!" hanya untuk Admin Utama dan membuka halaman Donasi', () => {
  assert.ok(js.includes("title: 'Donasi masuk!'"), 'harus ada notifikasi Donasi masuk!');
  assert.ok(js.includes("if (currentUser?.isMainAdmin !== true) return;"), 'popup harus dibatalkan bila bukan Admin Utama — cek sebelum showNoticeOverlay');
  const watchBlock = js.slice(js.indexOf('function checkDonasiNewPaid'));
  assert.ok(watchBlock.indexOf("if (currentUser?.isMainAdmin !== true) return;") < watchBlock.indexOf("showNoticeOverlay({"), 'cek Admin Utama harus terjadi sebelum notifikasi ditampilkan');
  assert.ok(js.includes("context: { kind: 'donasi', version: String(newest.id) }"), 'notifikasi harus memakai dedup per id donasi');
  assert.ok(js.includes("addLabel: 'Lihat Donasi'"), 'notifikasi harus punya tombol Lihat Donasi');
  assert.ok(js.includes("onAdd: () => setWorkspacePage('donasi')"), 'tombol Lihat Donasi harus membuka halaman Donasi');
  assert.ok(js.includes("tanpa pesan"), 'donasi tanpa pesan harus tertulis tanpa pesan');
});

test('form donasi mengirim invoice JSON dan tombol QR menyalin nominal', () => {
  assert.ok(js.includes("await api('/api/donasi/invoice', {"), 'form harus memanggil POST /api/donasi/invoice');
  assert.ok(js.includes("body: JSON.stringify({"), 'body invoice harus JSON.stringify');
  assert.ok(js.includes("link.download = `qris-donasi-${donasiCurrentInvoice.id}.png`;"), 'simpan QR harus mengunduh PNG bernama id invoice');
  assert.ok(js.includes('tekan lama gambar lalu Simpan'), 'petunjuk simpan QR harus menyebut tekan lama di HP');
  assert.ok(js.includes('navigator.clipboard.writeText'), 'salin nominal harus memakai clipboard dengan fallback');
  assert.ok(js.includes("card.hidden = !webhook;"), 'kotak secret hanya tampil bila server mengirim webhook');
});

test('gaya Donasi ada: area QR putih, medali peringkat, kotak secret monospace, aturan HP', () => {
  assert.ok(css.includes('.donasi-qr-box{'), 'area QR harus punya gaya sendiri');
  assert.ok(css.includes('.donasi-qr-box{display:flex;justify-content:center'), 'area QR harus memusatkan kode');
  assert.ok(css.includes('background:#fff'), 'area QR harus berlatar putih supaya bisa discan');
  assert.ok(css.includes('.donasi-ranking-item.rank-top-1 .donasi-rank-position{background:linear-gradient(135deg,#f5c542,#d99a1f)'), 'peringkat 1 harus bermedali emas');
  assert.ok(css.includes('.donasi-ranking-item.rank-top-2 .donasi-rank-position{background:linear-gradient(135deg,#dfe6ea,#9aa7b0)'), 'peringkat 2 harus bermedali perak');
  assert.ok(css.includes('.donasi-ranking-item.rank-top-3 .donasi-rank-position{background:linear-gradient(135deg,#e0a075,#a55f33)'), 'peringkat 3 harus bermedali perunggu');
  assert.ok(css.includes('.donasi-secret-row code{'), 'secret webhook harus punya gaya sendiri');
  assert.ok(css.includes('font-family:ui-monospace'), 'secret webhook harus monospace');
  assert.ok(css.includes('@media(max-width:560px){\n  .donasi-stats{'), 'aturan HP Donasi harus ada di satu blok media terakhir');
  assert.ok(css.includes('#donasi-submit{min-height:44px}'), 'tombol Lanjutkan harus mudah diketuk di HP (44px)');
});

test('slug cache baru dipakai di halaman dan pustaka QR', () => {
  assert.ok(html.includes('/style.css?v=lihat-semua-penjelasan-20261212'), 'style.css harus memakai slug donasi-fix-20261205');
  assert.ok(html.includes('/app.js?v=lihat-semua-penjelasan-20261212'), 'app.js harus memakai slug donasi-fix-20261205');
  assert.ok(!html.includes('notif-tertaut-fiturbot-20261205'), 'slug lama tidak boleh tersisa di halaman');
});

test('klik menu tidak ditolak karena section masih ber-class hidden (regresi #donasi)', () => {
  // Regresi: handler klik nav sempat return dini bila section target masih
  // `hidden` — tab dengan app.js lama di bawah slug baru tidak pernah membuka
  // section Donasi, sehingga klik hanya mengganti URL jadi #donasi tanpa
  // pindah halaman. Guard di setWorkspacePage (nav tersembunyi, judul,
  // peran admin) sudah cukup menjaga halaman terkunci.
  assert.ok(!js.includes("if (!target || target.classList.contains('hidden')) return;"), 'klik menu tidak boleh ditolak karena section masih hidden');
  assert.ok(js.includes('setWorkspacePage(target.id);'), 'klik menu harus membuka halaman target');
  assert.ok(js.includes("document.getElementById(page)?.classList.remove('hidden');"), 'halaman yang dibuka harus dihapus class hidden-nya supaya benar-benar terlihat');
  assert.ok(js.includes("if (item.id === 'backup-nav' && item.classList.contains('nav-item-locked'))"), 'guard menu Backup terkunci harus tetap ada');
  assert.ok(js.includes("if (item.id === 'botcontrol-nav' && item.classList.contains('nav-item-locked'))"), 'guard menu Kontrol Bot terkunci harus tetap ada');
  assert.ok(js.includes("if (item.id === 'data-akun-nav' && item.classList.contains('nav-item-locked'))"), 'guard menu Data Akun terkunci harus tetap ada');
});

test('nominal di bawah minimum: notice terlihat + toast, tanpa invoice/QR', () => {
  const submitBlock = js.slice(js.indexOf("if (!Number.isInteger(amount) || amount < 1000) {"));
  const minBranch = submitBlock.slice(0, submitBlock.indexOf('return;'));
  assert.ok(minBranch.includes('notice.hidden = false;'), 'notice minimal harus dibuat terlihat (hidden = false)');
  assert.ok(minBranch.includes("notice.textContent = 'Isi nominal donasi minimal Rp1.000.';"), 'notice harus menjelaskan minimal Rp1.000');
  assert.ok(minBranch.includes("showToast('Isi nominal donasi minimal Rp1.000.');"), 'toast minimal harus tampil juga');
  assert.ok(!minBranch.includes("api('/api/donasi/invoice'"), 'di bawah minimum tidak boleh ada pemanggilan invoice');
  assert.ok(!minBranch.includes('showDonasiInvoice'), 'di bawah minimum tidak boleh menampilkan QR');
  assert.ok(css.includes('.donasi-notice{'), 'notice harus punya gaya sendiri');
  const noticeCss = css.slice(css.indexOf('.donasi-notice{'));
  assert.ok(noticeCss.includes('border:1px solid rgba(245,197,66'), 'notice harus punya bingkai supaya mudah terlihat');
  assert.ok(noticeCss.includes('font-weight:700'), 'notice harus ditebalkan supaya mudah terlihat');
});

test('UI Donasi tidak lagi menyebut nominal unik', () => {
  const donasiSection = html.slice(html.indexOf('<section id="donasi"'), html.indexOf('id="donasi-webhook-card"'));
  assert.ok(!donasiSection.includes('unik'), 'seksi Donasi tidak boleh lagi menyebut unik');
  assert.ok(donasiSection.includes('<span>Nominal</span>'), 'label kartu QR harus Nominal');
  assert.ok(js.includes("amount.textContent = formatRupiah(invoice.uniqueAmount);"), 'kartu QR harus menampilkan uniqueAmount (kini sama dengan nominal ketikan)');
  assert.ok(js.includes('void copyDonasiText(donasiCurrentInvoice.uniqueAmount,'), 'Salin nominal harus menyalin uniqueAmount (kini sama dengan nominal ketikan)');
  assert.ok(js.includes('showDonasiInvoice({ id: found.id, uniqueAmount: found.uniqueAmount,'), 'Tampilkan QR harus memakai uniqueAmount invoice pending (kini sama dengan nominal ketikan)');
});

test('alur bertahap: tombol Lanjutkan, loading spinner di kartu QR, dan QR basi dibersihkan saat nominal berubah', () => {
  assert.ok(html.includes('id="donasi-submit"'), 'tombol submit donasi harus ada');
  assert.ok(html.includes('>Lanjutkan</button>'), 'tombol submit harus berlabel Lanjutkan');
  assert.ok(!html.includes('Buat QRIS Donasi'), 'label lama Buat QRIS Donasi tidak boleh tersisa');
  assert.ok(js.includes("loading.className = 'donasi-qr-loading';"), 'saat submit, kartu QR harus menampilkan status loading');
  assert.ok(js.includes("spinner.className = 'donasi-spinner';"), 'status loading harus memakai spinner');
  assert.ok(js.includes("loadingText.textContent = 'Membuat kode QRIS…';"), 'status loading harus berteks Membuat kode QRIS…');
  assert.ok(css.includes('.donasi-spinner{'), 'spinner harus punya gaya sendiri');
  assert.ok(css.includes('@keyframes donasi-spin'), 'spinner harus beranimasi putar');
  assert.ok(css.includes('animation:donasi-spin'), 'spinner harus memakai animasi donasi-spin');
  assert.ok(js.includes('function clearDonasiStaleQr()'), 'harus ada pembersih QR basi');
  const clearBlock = js.slice(js.indexOf('function clearDonasiStaleQr()'));
  assert.ok(clearBlock.includes('donasiCurrentInvoice = null;'), 'pembersih harus membuang invoice aktif');
  assert.ok(clearBlock.includes("donasiCurrentQrDataUrl = '';"), 'pembersih harus membuang data URL QR');
  assert.ok(clearBlock.includes('qrCard.hidden = true;'), 'pembersih harus menyembunyikan kartu QR');
  assert.ok(js.includes("document.querySelector('#donasi-amount')?.addEventListener('input'"), 'perubahan nominal harus didengarkan');
  const inputBlock = js.slice(js.indexOf("addEventListener('input'"));
  assert.ok(inputBlock.includes('clearDonasiStaleQr()'), 'event input nominal harus memanggil pembersih QR basi');
  assert.ok(!js.includes('data-donasi-amount'), 'JS Donasi tidak boleh lagi merujuk chip nominal cepat');
  assert.ok(js.includes('showDonasiInvoice(result.invoice);'), 'QR tetap dirender dari invoice yang baru dibuat');
  assert.ok(js.includes("if (notice) notice.textContent = error?.message || 'Gagal membuat kode QRIS. Coba lagi.';"), 'error tetap tampil di notice form');
  assert.ok(js.includes('if (amountInput && Number.isInteger(found.amount)) amountInput.value = String(found.amount);'), 'Tampilkan QR harus mengisi input nominal dengan amount dasar invoice supaya form dan QR sinkron');
});

test('tutorial dan QRIS statis dibungkus spoiler details yang default tertutup; kartu QR utama tetap terlihat', () => {
  const spoilers = html.match(/<details class="donasi-spoiler[^"]*">/g) || [];
  assert.equal(spoilers.length, 3, 'harus ada 3 spoiler Donasi: Cara 1, Cara 2, QRIS statis');
  assert.ok(!html.includes('<details class="donasi-spoiler" open'), 'spoiler tidak boleh terbuka secara default');
  assert.ok(!html.includes('<details class="donasi-spoiler donasi-spoiler-static" open'), 'spoiler QRIS statis tidak boleh terbuka secara default');
  assert.ok(html.includes('<span class="donasi-tutorial-num">Cara 1</span> — Scan langsung</strong><small>HP lain / layar lain</small>'), 'summary Cara 1 harus ringkas: judul + sub-teks kecil');
  assert.ok(html.includes('<span class="donasi-tutorial-num">Cara 2</span> — Scan lewat gambar</strong><small>Dari galeri HP</small>'), 'summary Cara 2 harus ringkas: judul + sub-teks kecil');
  assert.ok(css.includes('.donasi-tutorial-title{'), 'judul tutorial harus punya gaya sendiri (kolom judul + sub-teks)');
  assert.ok(css.includes('.donasi-tutorial-num{color:#3ee69a}'), 'label Cara 1/Cara 2 harus berwarna aksen hijau');
  assert.ok(html.includes('Nominal sudah terisi otomatis dari kode QR'), 'langkah Cara 1 harus benar: nominal selalu terisi otomatis dari QR');
  assert.ok(!html.includes('Masukkan nominal bila belum terisi otomatis'), 'kalimat lama yang tidak akurat harus hilang');
  assert.ok(html.includes('<form id="donasi-form" class="admin-card donasi-card" novalidate>'), 'form harus novalidate supaya notif minimal panel yang tampil, bukan validasi bawaan browser');
  assert.ok(html.includes('>QRIS statis (cadangan)</summary>'), 'summary QRIS statis harus menjelaskan isinya');
  assert.ok(html.includes('<div id="donasi-qr-card"'), 'kartu QR utama harus tetap berupa kartu biasa, bukan di dalam spoiler');
  const qrIndex = html.indexOf('id="donasi-qr-card"');
  const detailsBeforeQr = html.lastIndexOf('<details', qrIndex);
  const detailsCloseBeforeQr = html.lastIndexOf('</details>', qrIndex);
  assert.ok(detailsBeforeQr === -1 || detailsCloseBeforeQr > detailsBeforeQr, 'kartu QR utama tidak boleh berada di dalam spoiler mana pun');
  assert.ok(css.includes('.donasi-spoiler>summary{'), 'spoiler harus punya gaya summary sendiri');
});

test('invoice pending bisa dibatalkan lewat konfirmasi dan POST cancel', () => {
  assert.ok(js.includes("cancelButton.dataset.donasiCancel = item.id;"), 'tiap item pending harus punya tombol Batalkan');
  assert.ok(js.includes("cancelButton.textContent = 'Batalkan';"), 'tombol batal harus berlabel Batalkan');
  assert.ok(js.includes("event.target.closest('[data-donasi-cancel]')"), 'klik Batalkan harus ditangkap di daftar pending');
  assert.ok(js.includes("addLabel: 'Batalkan invoice'"), 'konfirmasi harus bertombol utama Batalkan invoice');
  assert.ok(js.includes("secondaryLabel: 'Tutup'"), 'konfirmasi harus bertombol sekunder Tutup');
  assert.ok(js.includes("await api('/api/donasi/invoice/cancel', {"), 'batal harus memanggil POST /api/donasi/invoice/cancel');
  assert.ok(js.includes('body: JSON.stringify({ id: invoiceId })'), 'body cancel harus JSON { id }');
  assert.ok(js.includes("showToast('Invoice dibatalkan.');"), 'sukses batal harus memberi toast');
  assert.ok(js.includes('void loadDonasi();'), 'sukses batal harus memuat ulang daftar donasi');
  assert.ok(css.includes('.donasi-pending-actions{'), 'tombol pending harus punya wadah aksi sendiri');
});

test('nama donatur auto-detek dari akun login tetap dipertahankan', () => {
  assert.ok(js.includes("if (nameInput && !nameInput.value) nameInput.value = currentUser?.displayName || currentUser?.username || '';"), 'nama harus diisi otomatis dari akun login bila kosong');
  assert.ok(!html.includes('id="donasi-name" disabled'), 'field nama tidak boleh dikunci');
  assert.ok(!html.includes('id="donasi-name" readonly'), 'field nama tidak boleh readonly');
});

test('UI Donasi: judul/deskripsi di tengah, jarak lega, aturan HP', () => {
  assert.ok(css.includes('#donasi .section-heading{flex-direction:column;align-items:center'), 'heading Donasi harus di tengah');
  assert.ok(css.includes('justify-content:center'), 'tujuan donasi harus di tengah');
  assert.ok(css.includes('.donasi-card h3{margin:0 0 6px;font-size:16px;text-align:center}'), 'judul kartu donasi harus di tengah');
  assert.ok(css.includes('text-align:center}'), 'deskripsi kartu donasi harus di tengah');
  assert.ok(css.includes('.donasi-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin-bottom:18px}'), 'jarak antar kartu harus lebih lega');
  assert.ok(css.includes('.donasi-qr-box{padding:12px;max-width:100%}'), 'kartu QR tidak boleh overflow di HP');
  assert.ok(css.includes('.donasi-pending-actions{flex-direction:column}'), 'tombol pending harus menumpuk di HP');
  assert.ok(css.includes('.donasi-pending-actions .button{min-height:44px;width:100%}'), 'tombol pending harus mudah diketuk di HP (44px)');
});
