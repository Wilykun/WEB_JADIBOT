const authView = document.querySelector('#auth-view');
const appView = document.querySelector('#app-view');
const bootScreen = document.querySelector('#boot-screen');
const loginForm = document.querySelector('#login-form');
const registerForm = document.querySelector('#register-form');
const forgotForm = document.querySelector('#forgot-form');
const verificationForm = document.querySelector('#verification-form');
const adminAccessForm = document.querySelector('#admin-access-form');
const authMessage = document.querySelector('#auth-message');
const accountNotice = document.querySelector('#account-notice');
const accountNoticeTitle = document.querySelector('#account-notice-title');
const accountNoticeReason = document.querySelector('#account-notice-reason');
const accountNoticeContact = document.querySelector('#account-notice-contact');
const accountNoticeWhatsapp = document.querySelector('#account-notice-whatsapp');
const accountNoticeBack = document.querySelector('#account-notice-back');
const ADMIN_WHATSAPP_URL = 'https://wa.me/6289688206739';
const ADMIN_TELEGRAM_URL = 'https://t.me/Wilykun1994';
const toast = document.querySelector('#toast');
let currentUser = null;
let verificationIdentifier = '';
let selectedMode = null;
let workerAutoStart = false;
let toastTimer;
let pairingPollTimer;
let pairingCountdownTimer;
let lastPairingStatus = null;
let lastPairing = null;
let pairingCooldownTimer;
let pairingCooldownUntil = 0;
let verificationCooldownTimer;
let verificationCooldownUntil = 0;
let logPollTimer;
let storySaveTimer;
let storySaveQueue = Promise.resolve();
let storySaveRevision = 0;

const APPEARANCE_STORAGE_KEY = 'readsw-console-theme';
const AUTH_MODE_STORAGE_KEY = 'readsw-console-auth-mode';
const LAST_PAGE_STORAGE_KEY = 'readsw-console-last-page';
function savedAuthMode() {
  try {
    return window.sessionStorage.getItem(AUTH_MODE_STORAGE_KEY) === 'register' ? 'register' : 'login';
  } catch {
    return 'login';
  }
}

function applyAppearanceTheme(theme, persist = false) {
  const selectedTheme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = selectedTheme;
  document.querySelectorAll('input[name="appearance-theme"]').forEach((input) => {
    input.checked = input.value === selectedTheme;
    input.closest('.theme-option')?.classList.toggle('is-selected', input.checked);
  });
  if (persist) {
    try { window.localStorage.setItem(APPEARANCE_STORAGE_KEY, selectedTheme); } catch { /* Theme still applies for this page load. */ }
  }
}
let savedAppearanceTheme = 'dark';
try { savedAppearanceTheme = window.localStorage.getItem(APPEARANCE_STORAGE_KEY) || 'dark'; } catch { /* Use the default dark theme if storage is unavailable. */ }
applyAppearanceTheme(savedAppearanceTheme);
document.addEventListener('change', (event) => {
  const themeInput = event.target.closest?.('input[name="appearance-theme"]');
  if (themeInput && ['dark', 'light'].includes(themeInput.value)) {
    applyAppearanceTheme(themeInput.value, true);
    // Warna keping salju menyesuaikan tema supaya tetap terlihat.
    if (snowEnabled && currentUser) startSnow();
  }
});

// Animasi salju Natal: canvas tunggal ringan mengikuti pola terbukti
// (requestAnimationFrame, keping dibatasi menurut luas layar, jeda saat tab
// tersembunyi, sprite digambar sekali lalu dipakai ulang, DPR dibatasi).
// Default NYALA; saklar di pojok header tersimpan per akun di server
// (snowEnabled), jadi tiap member nyala/matinya sendiri-sendiri.
const snowToggle = document.querySelector('#snow-toggle');
const snowReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let snowEnabled = true;
let snowCanvas = null;
let snowCtx = null;
let snowFlakes = [];
let snowRaf = 0;
let snowLastTime = 0;
let snowSprite = null;
let snowFlakeSprite = null;
let snowResizeTimer = 0;

function makeSnowSprite(flakeShape) {
  const size = 48;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const ctx = sprite.getContext('2d');
  const light = document.documentElement.dataset.theme === 'light';
  const core = light ? 'rgba(90,150,195,0.95)' : 'rgba(255,255,255,0.98)';
  if (flakeShape) {
    ctx.strokeStyle = core;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.translate(size / 2, size / 2);
    for (let arm = 0; arm < 6; arm += 1) {
      ctx.save();
      ctx.rotate((arm * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -20);
      ctx.moveTo(0, -13);
      ctx.lineTo(-5.5, -18);
      ctx.moveTo(0, -13);
      ctx.lineTo(5.5, -18);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    const glow = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    glow.addColorStop(0, core);
    glow.addColorStop(0.35, light ? 'rgba(130,185,225,0.55)' : 'rgba(235,248,255,0.6)');
    glow.addColorStop(1, 'rgba(235,248,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
  }
  return sprite;
}

function snowFlakeCount(width, height) {
  // Keping terbatas: HP sekitar 40, desktop maksimal 100.
  return Math.max(36, Math.min(72, Math.round((width * height) / 16000)));
}

let snowRespawnColumn = 0;

function seedSnowFlakes(width, height) {
  // Sebaran MERATA: keping ditempatkan per petak grid (jitter di dalam
  // petaknya), bukan acak murni yang menumpuk di satu area dan kosong di
  // area lain. Seluruh lebar + tinggi layar terisi seimbang, termasuk
  // area sidebar.
  const gentle = snowReducedMotion.matches;
  const count = gentle ? Math.ceil(snowFlakeCount(width, height) / 2.5) : snowFlakeCount(width, height);
  const cols = Math.max(4, Math.round(Math.sqrt(count * (width / Math.max(height, 1)))));
  const rows = Math.ceil(count / cols);
  snowFlakes = Array.from({ length: count }, (_, index) => {
    const depth = Math.random();
    const col = index % cols;
    const row = Math.floor(index / cols);
    return {
      x: ((col + 0.15 + Math.random() * 0.7) / cols) * width,
      y: ((row + Math.random()) / rows) * height,
      radius: 1.5 + depth * 3.1,
      speed: (24 + depth * 38) * (gentle ? 0.55 : 1),
      sway: 6 + Math.random() * 13,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.45 + depth * 0.55,
      shape: index % 6 === 0,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.5,
    };
  });
}

function resizeSnow() {
  if (!snowCanvas || !snowCtx) return;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const dpr = 1;
  snowCanvas.width = Math.round(width * dpr);
  snowCanvas.height = Math.round(height * dpr);
  snowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const target = snowReducedMotion.matches
    ? Math.ceil(snowFlakeCount(width, height) / 2.5)
    : snowFlakeCount(width, height);
  if (snowFlakes.length !== target) seedSnowFlakes(width, height);
}

function drawSnowFrame(time) {
  snowRaf = 0;
  if (!snowEnabled || document.hidden || !snowCtx) return;
  // Maksimal ~30 frame/detik: tetap smooth, jauh lebih ringan dari 60.
  if (snowLastTime && time - snowLastTime < 32) {
    snowRaf = window.requestAnimationFrame(drawSnowFrame);
    return;
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const delta = Math.min(0.05, snowLastTime ? (time - snowLastTime) / 1000 : 0.016);
  snowLastTime = time;
  snowCtx.clearRect(0, 0, width, height);
  for (const flake of snowFlakes) {
    flake.y += flake.speed * delta;
    flake.phase += delta * 0.9;
    flake.angle += flake.spin * delta;
    if (flake.y > height + 12) {
      flake.y = -12;
      // Respawn bergiliran per kolom lebar layar supaya sebaran tetap
      // merata, tidak menumpuk di satu sisi.
      const cols = 12;
      snowRespawnColumn = (snowRespawnColumn + 1) % cols;
      flake.x = ((snowRespawnColumn + Math.random()) / cols) * width;
    }
    const x = flake.x + Math.sin(flake.phase) * flake.sway * 0.35;
    const size = flake.shape ? flake.radius * 7 : flake.radius * 5;
    snowCtx.globalAlpha = flake.alpha;
    if (flake.shape) {
      snowCtx.drawImage(snowFlakeSprite, x - size / 2, flake.y - size / 2, size, size);
    } else {
      snowCtx.drawImage(snowSprite, x - size / 2, flake.y - size / 2, size, size);
    }
  }
  snowCtx.globalAlpha = 1;
  snowRaf = window.requestAnimationFrame(drawSnowFrame);
}

function startSnow() {
  if (!snowEnabled || document.hidden) return;
  if (!snowCanvas) {
    snowCanvas = document.createElement('canvas');
    snowCanvas.className = 'snow-canvas';
    snowCanvas.setAttribute('aria-hidden', 'true');
    document.body.append(snowCanvas);
    snowCtx = snowCanvas.getContext('2d');
    if (!snowCtx) return;
  }
  snowSprite = makeSnowSprite(false);
  snowFlakeSprite = makeSnowSprite(true);
  snowCanvas.style.display = '';
  resizeSnow();
  if (!snowRaf) {
    snowLastTime = 0;
    snowRaf = window.requestAnimationFrame(drawSnowFrame);
  }
}

function stopSnow() {
  if (snowRaf) window.cancelAnimationFrame(snowRaf);
  snowRaf = 0;
  snowLastTime = 0;
  if (snowCanvas) snowCanvas.style.display = 'none';
}

function applySnowSetting(enabled) {
  snowEnabled = enabled !== false;
  if (snowToggle) {
    snowToggle.classList.toggle('is-on', snowEnabled);
    snowToggle.setAttribute('aria-pressed', String(snowEnabled));
    const label = snowEnabled ? 'Salju Natal: nyala' : 'Salju Natal: mati';
    snowToggle.title = label;
    snowToggle.setAttribute('aria-label', label);
  }
  if (snowEnabled && currentUser) startSnow();
  else stopSnow();
}

let snowSaveSequence = 0;
snowToggle?.addEventListener('click', () => {
  if (!currentUser) return;
  const next = !snowEnabled;
  // Tampilan berubah SEKETIKA; simpan ke server jalan di latar tanpa
  // menahan tombol, jadi ketukan bolak-balik tidak pernah macet/delay.
  applySnowSetting(next);
  showToast(next ? 'Salju Natal dinyalakan — tersimpan untuk akunmu.' : 'Salju Natal dimatikan — tersimpan untuk akunmu.');
  const sequence = ++snowSaveSequence;
  const userId = currentUser.id;
  api('/api/me', { method: 'PATCH', body: JSON.stringify({ snowEnabled: next }) })
    .then((result) => {
      if (sequence !== snowSaveSequence || currentUser?.id !== userId) return;
      currentUser = { ...currentUser, snowEnabled: result.user.snowEnabled !== false };
      if ((result.user.snowEnabled !== false) !== snowEnabled) applySnowSetting(result.user.snowEnabled !== false);
    })
    .catch((error) => {
      if (sequence !== snowSaveSequence || currentUser?.id !== userId) return;
      applySnowSetting(!next);
      showToast(error.message || 'Pengaturan salju belum tersimpan. Coba lagi.');
    });
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopSnow();
  else if (snowEnabled && currentUser) startSnow();
});
window.addEventListener('resize', () => {
  if (!snowEnabled || !currentUser) return;
  window.clearTimeout(snowResizeTimer);
  snowResizeTimer = window.setTimeout(resizeSnow, 150);
});
snowReducedMotion.addEventListener?.('change', () => {
  // Berubah ke mode lembut/penuh, salju tetap tampil selama saklar nyala.
  snowFlakes = [];
  if (snowEnabled && currentUser) startSnow();
});
window.addEventListener('pageshow', () => { if (snowEnabled && currentUser) startSnow(); });
window.addEventListener('focus', () => { if (snowEnabled && currentUser) startSnow(); });

// Menu hamburger: sidebar jadi panel dropdown (port dari preview v11).
const menuToggle = document.querySelector('#menu-toggle');
const sidebar = document.querySelector('#app-sidebar');
const sidebarBackdrop = document.querySelector('#sidebar-backdrop');
const sidebarClose = document.querySelector('#sidebar-close');

function setMenu(open) {
  if (!menuToggle || !sidebar) return;
  sidebar.classList.toggle('is-open', open);
  sidebarBackdrop?.classList.toggle('is-open', open);
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Tutup menu' : 'Buka menu');
}

sidebarClose?.addEventListener('click', () => setMenu(false));

menuToggle?.addEventListener('click', () => {
  setMenu(!sidebar.classList.contains('is-open'));
});
document.addEventListener('click', (event) => {
  if (!sidebar?.classList.contains('is-open')) return;
  if (sidebar.contains(event.target) || menuToggle?.contains(event.target)) return;
  // Ketukan di atas overlay modal (misalnya tombol Tutup pada notifikasi menu
  // terkunci) bukan ketukan di luar menu: menunya harus tetap terbuka.
  if (event.target.closest?.('#emoji-notice-overlay, .confirm-overlay')) return;
  setMenu(false);
});
document.addEventListener('keydown', (event) => {
  // Escape saat overlay modal terbuka hanya menutup overlay itu, bukan menunya.
  if (event.key === 'Escape' && !document.querySelector('#emoji-notice-overlay:not(.hidden)') && !document.querySelector('.confirm-overlay')) setMenu(false);
});

const modeNames = {
  readonly: 'Read Only',
  readonly_readsw: 'Read Only + ReadSW',
  online24: 'Online 24 Jam',
};
const modeDescriptions = {
  readonly: 'Tandai story sebagai dilihat tanpa reaksi emoji otomatis.',
  readonly_readsw: 'Tandai story sebagai dilihat lalu kirim emoji pilihan dengan delay acak.',
  online24: 'Kirim presence available berkala selama host persisten aktif.',
};
const DEFAULT_STORY_SETTINGS = { autoReaction: true, delayMinSeconds: 1, delayMaxSeconds: 20, emojiPoolVersion: 3, emojiMode: 'both', emojiOptions: ['💚'], emojiPool: ['💚'] };
// Mode aktivasi emoji per akun: 'single' hanya entri Single yang dipakai
// reaksi, 'gabung' hanya entri Gabung, 'both' keduanya. Akun lama tanpa
// field ini = Keduanya; akun baru menerima default Single dari server.
let selectedEmojiMode = 'both';
const EMOJI_MODE_LABELS = { single: 'Single saja', gabung: 'Gabung saja', both: 'Keduanya' };
function normalizeEmojiMode(value) {
  return ['single', 'gabung', 'both'].includes(value) ? value : 'both';
}
function emojiModeAllows(emoji, mode = selectedEmojiMode) {
  if (mode === 'single') return !isGabungEmoji(emoji);
  if (mode === 'gabung') return isGabungEmoji(emoji);
  return true;
}

const motivationQuote = document.querySelector('#motivation-quote');
const motivationLines = [
  'Mulai dari satu langkah kecil; konsistensi membuatnya berarti.',
  'Pelan-pelan tetap maju. Yang penting, terus bergerak.',
  'Hal besar sering tumbuh dari kebiasaan sederhana.',
  'Rapikan rencana, jaga fokus, lalu lanjutkan dengan tenang.',
  'Kamu tidak harus sempurna untuk mulai berkembang.',
  'Hari ini kesempatan baru untuk mencoba lagi.',
];
let motivationTimer;
let lastMotivationIndex = -1;

function startMotivationQuote() {
  if (!motivationQuote || authView.classList.contains('hidden')) return;
  clearTimeout(motivationTimer);
  let nextIndex = Math.floor(Math.random() * motivationLines.length);
  if (motivationLines.length > 1 && nextIndex === lastMotivationIndex) {
    nextIndex = (nextIndex + 1 + Math.floor(Math.random() * (motivationLines.length - 1))) % motivationLines.length;
  }
  lastMotivationIndex = nextIndex;
  const quote = motivationLines[nextIndex];
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if (reducedMotion) {
    motivationQuote.textContent = quote;
    motivationTimer = setTimeout(startMotivationQuote, 7000);
    return;
  }
  let character = 0;
  motivationQuote.textContent = '';
  const typeNextCharacter = () => {
    if (authView.classList.contains('hidden')) return;
    character += 1;
    motivationQuote.textContent = quote.slice(0, character);
    if (character < quote.length) {
      motivationTimer = setTimeout(typeNextCharacter, 34);
    } else {
      motivationTimer = setTimeout(startMotivationQuote, 4700);
    }
  };
  typeNextCharacter();
}
startMotivationQuote();

for (const id of ['#story-delay-min', '#story-delay-max']) {
  const select = document.querySelector(id);
  for (let second = 1; second <= 20; second += 1) {
    const option = document.createElement('option');
    option.value = String(second);
    option.textContent = `${second} detik`;
    select.append(option);
  }
}

// Entri emoji reaksi dua kategori seperti ReadSwEsm_V1: Single = satu
// grapheme, Gabung = beberapa grapheme dalam satu string yang dikirim
// sebagai satu reaksi. Kategori ditentukan dari jumlah grapheme.
// Entri gabung boleh teks + emoji ("UANG MELEMAH 🐚") atau teks saja
// ("Uang melemah"), sama seperti .emojiadd di bot.
function emojiGraphemeList(value) {
  const text = String(value || '');
  return typeof Intl.Segmenter === 'function'
    ? [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)].map((part) => part.segment)
    : [...text];
}
function emojiClusterCount(value) {
  return emojiGraphemeList(value).filter((part) => part.trim()).length;
}
function isGabungEmoji(value) {
  return emojiClusterCount(value) > 1;
}
// Satu entri Single = tepat 1 grapheme dan grapheme itu emoji
// (huruf/digit polos bukan emoji; bendera dan keycap termasuk).
// Kolom tambah Single boleh banyak entri begini sekaligus; edit entri
// Single wajib tepat satu.
function isSingleEmojiEntry(value) {
  if (emojiClusterCount(value) !== 1) return false;
  return /\p{Extended_Pictographic}/u.test(value)
    || /^[\u{1F1E6}-\u{1F1FF}]{2}$/u.test(value)
    || /^[0-9#*]\uFE0F?\u20E3$/u.test(value);
}

function renderEmojiChips(grid, entries, selected, emptyText) {
  grid.replaceChildren();
  if (!entries.length) {
    const empty = document.createElement('small');
    empty.className = 'emoji-empty';
    empty.textContent = emptyText;
    grid.append(empty);
    return;
  }
  for (const emoji of entries) {
    const gabung = isGabungEmoji(emoji);
    const item = document.createElement('div');
    item.className = gabung ? 'emoji-item emoji-item-gabung' : 'emoji-item';
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.className = gabung ? 'emoji-choice emoji-choice-gabung' : 'emoji-choice';
    choice.dataset.emoji = emoji;
    choice.textContent = gabung ? `[${emoji}]` : emoji;
    choice.setAttribute('aria-pressed', String(selected.has(emoji)));
    choice.setAttribute('aria-label', `${emoji} ${selected.has(emoji) ? 'aktif' : 'nonaktif'}`);
    choice.classList.toggle('selected', selected.has(emoji));
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'emoji-edit';
    edit.dataset.editEmoji = emoji;
    edit.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
    edit.setAttribute('aria-label', `Edit entri ${emoji}`);
    edit.title = 'Edit entri';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'emoji-remove';
    remove.dataset.removeEmoji = emoji;
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Hapus emoji ${emoji} dari akun ini`);
    item.append(choice, edit, remove);
    grid.append(item);
  }
}

function renderEmojiPool(options, selectedPool) {
  const selected = new Set(Array.isArray(selectedPool) ? selectedPool : []);
  const unique = [...new Set(Array.isArray(options) ? options : [])];
  const singles = unique.filter((emoji) => !isGabungEmoji(emoji));
  const gabung = unique.filter((emoji) => isGabungEmoji(emoji));
  renderEmojiChips(document.querySelector('#story-emoji-grid'), singles, selected, 'Belum ada emoji. Tambahkan satu di bawah.');
  renderEmojiChips(document.querySelector('#story-emoji-gabung-grid'), gabung, selected, 'Belum ada entri gabung. Tambahkan emoji, teks, atau gabungan keduanya di bawah.');
  const emojiCount = document.querySelector('#story-emoji-count');
  if (emojiCount) {
    // Penghitung 3 kartu berikon SVG (Single · Gabung · Total emoji);
    // angka diisi per kartu, aria-label menjaga bacaan lengkapnya.
    const countSingle = document.querySelector('#story-emoji-count-single');
    const countGabung = document.querySelector('#story-emoji-count-gabung');
    const countTotal = document.querySelector('#story-emoji-count-total');
    if (countSingle) countSingle.textContent = String(singles.length);
    if (countGabung) countGabung.textContent = String(gabung.length);
    if (countTotal) countTotal.textContent = String(unique.length);
    emojiCount.setAttribute('aria-label', `Single: ${singles.length} · Gabung: ${gabung.length} · Total emoji: ${unique.length}`);
  }
  const singleCount = document.querySelector('#story-emoji-single-count');
  if (singleCount) singleCount.textContent = String(singles.length);
  const gabungCount = document.querySelector('#story-emoji-gabung-count');
  if (gabungCount) gabungCount.textContent = String(gabung.length);
  syncEmojiModeUi(unique, selected);
}

// Pemilih mode + petunjuk akurat: kategori terpilih yang kosong berarti
// bot tidak mengirim reaksi (tidak fallback ke kategori lain), dan entri
// kategori lain yang tersimpan diberi tahu belum aktif sampai mode diganti.
// Tab kategori mengikuti mode aktif secara realtime: mode Single saja
// menyembunyikan tab + panel Gabung, mode Gabung saja menyembunyikan tab
// + panel Single, Keduanya menampilkan dua-duanya. Tab Lihat semua dan
// pemilih mode selalu tampil. Kalau tab yang sedang terbuka ikut hilang,
// otomatis pindah ke tab yang tampil.
function activateEmojiTab(target) {
  document.querySelectorAll('[data-emoji-tab]').forEach((item) => {
    const active = item.dataset.emojiTab === target;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-selected', String(active));
  });
  document.querySelector('#story-emoji-panel-single')?.classList.toggle('hidden', target !== 'single');
  document.querySelector('#story-emoji-panel-gabung')?.classList.toggle('hidden', target !== 'gabung');
}
function syncEmojiTabsVisibility() {
  const showSingle = selectedEmojiMode !== 'gabung';
  const showGabung = selectedEmojiMode !== 'single';
  document.querySelector('#story-emoji-tab-single')?.classList.toggle('hidden', !showSingle);
  document.querySelector('#story-emoji-tab-gabung')?.classList.toggle('hidden', !showGabung);
  const activeTab = document.querySelector('[data-emoji-tab].is-active')?.dataset.emojiTab;
  if ((activeTab === 'single' && !showSingle) || (activeTab === 'gabung' && !showGabung) || !activeTab) {
    activateEmojiTab(showSingle ? 'single' : 'gabung');
  } else {
    // Panel kategori yang disembunyikan mode tidak boleh tetap tampil.
    document.querySelector('#story-emoji-panel-single')?.classList.toggle('hidden', activeTab !== 'single');
    document.querySelector('#story-emoji-panel-gabung')?.classList.toggle('hidden', activeTab !== 'gabung');
  }
  // Teks bantuan kolom Single tidak menunjuk tab yang sedang hilang:
  // pada mode Single saja tab Gabung tersembunyi, jadi dijelaskan cara
  // membukanya lewat pemilih mode.
  const singleHelp = document.querySelector('#story-emoji-help');
  if (singleHelp) {
    singleHelp.textContent = selectedEmojiMode === 'single'
      ? 'Emoji saja, boleh banyak sekaligus — tempel beberapa emoji (mis. ☀️⭐⚡) atau pisahkan dengan koma/baris baru. Teks masuk kategori Gabung — ganti mode ke Gabung saja atau Keduanya untuk membukanya. Langsung tersimpan.'
      : 'Emoji saja, boleh banyak sekaligus — tempel beberapa emoji (mis. ☀️⭐⚡) atau pisahkan dengan koma/baris baru. Teks masuk tab Gabung. Langsung tersimpan.';
  }
}
// Akhiran penjelasan saat teks ditolak di kolom Single: pada mode Single
// saja tab Gabung sedang hilang, jadi sebut cara membukanya.
function gabungTabHintSuffix() {
  return selectedEmojiMode === 'single' ? ' — ganti mode ke Gabung saja atau Keduanya untuk membukanya' : '';
}
function syncEmojiModeUi(options, selectedPool) {
  document.querySelectorAll('[data-emoji-mode]').forEach((button) => {
    const active = button.dataset.emojiMode === selectedEmojiMode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  syncEmojiTabsVisibility();
  const warning = document.querySelector('#story-emoji-mode-warning');
  if (!warning) return;
  const entries = Array.isArray(options) ? options : [];
  const pool = selectedPool instanceof Set ? selectedPool : new Set(selectedPool || []);
  const activeSingles = entries.filter((emoji) => !isGabungEmoji(emoji) && pool.has(emoji)).length;
  const activeGabung = entries.filter((emoji) => isGabungEmoji(emoji) && pool.has(emoji)).length;
  const hasSingles = entries.some((emoji) => !isGabungEmoji(emoji));
  const hasGabung = entries.some((emoji) => isGabungEmoji(emoji));
  let text = '';
  if (selectedEmojiMode === 'single' && activeSingles === 0) {
    text = 'Mode Single saja aktif, tetapi belum ada entri Single yang aktif — bot tidak mengirim reaksi sampai ada Single aktif atau mode diganti. Entri Gabung tidak dipakai pada mode ini.';
  } else if (selectedEmojiMode === 'gabung' && activeGabung === 0) {
    text = 'Mode Gabung saja aktif, tetapi belum ada entri Gabung yang aktif — bot tidak mengirim reaksi sampai ada Gabung aktif atau mode diganti. Entri Single tidak dipakai pada mode ini.';
  } else if (selectedEmojiMode === 'single' && hasGabung) {
    text = 'Mode Single saja: reaksi hanya dari entri Single aktif. Entri Gabung tersimpan tetapi belum aktif — ganti mode ke Gabung saja atau Keduanya agar Gabung dipakai.';
  } else if (selectedEmojiMode === 'gabung' && hasSingles) {
    text = 'Mode Gabung saja: reaksi hanya dari entri Gabung aktif. Entri Single tersimpan tetapi belum aktif — ganti mode ke Single saja atau Keduanya agar Single dipakai.';
  }
  warning.textContent = text;
  warning.classList.toggle('hidden', !text);
}

function applyStorySettings(settings, mode = selectedMode) {
  const raw = settings || {};
  const legacyDefault = raw.emojiPoolVersion !== 2 && raw.emojiPoolVersion !== 3 && !Array.isArray(raw.emojiOptions)
    && Array.isArray(raw.emojiPool) && raw.emojiPool.length === 1 && raw.emojiPool[0] === '❤️';
  const values = { ...DEFAULT_STORY_SETTINGS, ...raw };
  if (legacyDefault) {
    values.emojiOptions = ['💚'];
    values.emojiPool = ['💚'];
    values.emojiPoolVersion = 3;
  }
  const min = Math.min(20, Math.max(1, Number(values.delayMinSeconds) || 1));
  const max = Math.min(20, Math.max(min, Number(values.delayMaxSeconds) || 20));
  document.querySelector('#story-delay-min').value = String(min);
  document.querySelector('#story-delay-max').value = String(max);
  const reaction = document.querySelector('#story-reaction-enabled');
  reaction.checked = mode === 'readonly_readsw' && (typeof values.autoReaction === 'boolean' ? values.autoReaction : true);
  reaction.disabled = false;
  selectedEmojiMode = normalizeEmojiMode(values.emojiMode);
  const options = Array.isArray(values.emojiOptions) ? values.emojiOptions : values.emojiPool;
  renderEmojiPool(options, Array.isArray(values.emojiPool) ? values.emojiPool : DEFAULT_STORY_SETTINGS.emojiPool);
  syncStoryEmojiNotice();
}

function readStorySettings() {
  return {
    autoReaction: document.querySelector('#story-reaction-enabled').checked,
    delayMinSeconds: Number(document.querySelector('#story-delay-min').value),
    delayMaxSeconds: Number(document.querySelector('#story-delay-max').value),
    randomDelay: true,
    emojiPoolVersion: 3,
    emojiMode: selectedEmojiMode,
    emojiOptions: [...document.querySelectorAll('.emoji-choice')].map((button) => button.dataset.emoji),
    emojiPool: [...document.querySelectorAll('.emoji-choice.selected')].map((button) => button.dataset.emoji),
  };
}

// Notifikasi reaksi di layar (overlay di tengah layar, bukan notifikasi bawaan
// browser dan bukan kartu di bawah pengaturan): muncul saat mode Read Only +
// ReadSW tidak bisa mengirim reaksi sama sekali — tidak ada emoji dan reaksi
// otomatis mati, jadi bot hanya menandai story sebagai dibaca (ReadSW biasa).
// Sekali ditutup, notifikasi tidak muncul lagi sampai keadaannya hilang lalu
// Notifikasi di layar (overlay di tengah layar, bukan notifikasi bawaan browser
// dan bukan kartu di bawah pengaturan): satu komponen bersama untuk semua
// pemberitahuan yang harus terlihat — peringatan reaksi emoji dan pengingat
// tautan WhatsApp. Sekali ditutup, notifikasi tidak muncul lagi sampai
// keadaannya hilang lalu muncul kembali. Tombol aksi menutup notifikasi lalu
// menjalankan aksi konteksnya (mengarahkan ke kolom emoji, atau membuka
// halaman Pairing).
let emojiNoticeDismissed = false;
let noticeContext = null;
// Akun Kontrol Bot yang notifikasinya sudah ditutup selagi keadaannya masih
// aktif — ditutup per akun supaya admin tidak diganggu berulang kali.
const botControlEmojiNoticeDismissed = new Set();
function showNoticeOverlay({ title, text, context, addTarget, addLabel, onAdd, secondaryLabel, onSecondary, icon }) {
  const overlay = document.querySelector('#emoji-notice-overlay');
  if (!overlay) return;
  const nextContext = { ...(context || {}), addTarget: addTarget || null, onAdd: onAdd || null, onSecondary: onSecondary || null };
  // Notifikasi yang sama sudah tampil: jangan ambil alih fokus pengguna dengan
  // menampilkannya ulang (misalnya saat daftar Kontrol Bot diperbarui tiap 15 detik).
  if (!overlay.classList.contains('hidden')
    && noticeContext?.kind === nextContext.kind
    && noticeContext?.userId === nextContext.userId
    && noticeContext?.feature === nextContext.feature
    && noticeContext?.version === nextContext.version) return;
  document.querySelector('#emoji-notice-title').textContent = title;
  document.querySelector('#emoji-notice-text').textContent = text;
  const iconElement = overlay.querySelector('.notice-icon');
  if (iconElement) iconElement.textContent = icon || '!';
  const addButton = overlay.querySelector('[data-emoji-notice-add]');
  if (addButton) {
    // addLabel null berarti notifikasi ini tanpa tombol aksi (misalnya
    // pemberitahuan menu terkunci): sembunyikan tombol utamanya.
    addButton.classList.toggle('hidden', addLabel === null);
    if (addLabel !== null) addButton.textContent = addLabel || 'Tambah emoji';
  }
  // Tombol kedua: secondaryLabel mengganti label "Tutup" bawaan dengan aksi
  // lain (misalnya "Lihat Profil" di notif tertaut); tanpa secondaryLabel
  // tombol ini tetap "Tutup" dan hanya menutup modal.
  const secondaryButton = overlay.querySelector('[data-emoji-notice-secondary]');
  if (secondaryButton) secondaryButton.textContent = secondaryLabel || 'Tutup';
  noticeContext = nextContext;
  overlay.classList.remove('hidden');
  if (addLabel === null) overlay.querySelector('[data-emoji-notice-close]')?.focus();
  else addButton?.focus();
}
function hideNoticeOverlay() {
  document.querySelector('#emoji-notice-overlay')?.classList.add('hidden');
  noticeContext = null;
}
function dismissNoticeOverlay() {
  if (noticeContext?.kind === 'botcontrol' && noticeContext.userId) {
    botControlEmojiNoticeDismissed.add(noticeContext.userId);
  } else if (noticeContext?.kind === 'link') {
    botLinkNoticeDismissed = true;
  } else if (noticeContext?.kind === 'locked') {
    // Tanpa ingatan: notifikasi menu terkunci tampil lagi tiap kali menunya diketuk.
  } else if (noticeContext?.kind === 'linked') {
    // Tanpa ingatan: tiap tautan baru tampil lagi.
  } else if (noticeContext?.kind === 'accountactivitylogin') {
    // Tanpa ingatan: tiap login baru tampil lagi, dan menutup kartu ini
    // tidak boleh mematikan pengingat reaksi emoji (cabang else di bawah).
  } else {
    emojiNoticeDismissed = true;
  }
  hideNoticeOverlay();
}
function syncStoryEmojiNotice() {
  // Pengingat tautan lebih penting: member yang belum tertaut tidak bisa
  // menjalankan bot sama sekali, jadi notifikasi reaksinya menunggu sampai
  // WhatsApp tertaut.
  if (isBotLockedForMember()) return;
  const active = selectedMode === 'readonly_readsw'
    && document.querySelector('#story-reaction-enabled')?.checked !== true
    && document.querySelectorAll('.emoji-choice.selected').length === 0;
  if (!active) {
    emojiNoticeDismissed = false;
    if (noticeContext?.kind === 'self' || !noticeContext) hideNoticeOverlay();
    return;
  }
  if (emojiNoticeDismissed) return;
  showNoticeOverlay({
    title: 'Reaksi emoji tidak aktif',
    text: 'Tidak ada emoji dan reaksi otomatis mati — bot hanya menandai story sebagai dibaca, tanpa mengirim reaksi. Tambahkan emoji dan nyalakan reaksi otomatis bila mau ada reaksi.',
    context: { kind: 'self' },
    addTarget: document.querySelector('#story-emoji-input'),
  });
}

// Membuka kartu Kontrol Bot seorang member (dipakai tombol "Tambah emoji" di
// notifikasi supaya kolom emoji member itu terlihat dan bisa difokuskan).
function openBotControlCard(userId) {
  expandedBotControlUserId = userId;
  botControlUsersList.querySelectorAll('.member-account-item').forEach((item) => {
    const button = item.querySelector('[data-botcontrol-toggle]');
    const panel = item.querySelector('.member-account-details');
    const isOpen = Boolean(button && button.dataset.userId === userId);
    button?.setAttribute('aria-expanded', String(isOpen));
    button?.setAttribute('aria-label', `${isOpen ? 'Tutup' : 'Buka'} kontrol bot @${button?.dataset.username || ''}`);
    const label = button?.querySelector('.member-account-toggle-label');
    if (label) label.textContent = isOpen ? 'Tutup kontrol' : 'Kontrol bot';
    if (panel) panel.hidden = !isOpen;
    item.classList.toggle('is-open', isOpen);
  });
}

document.querySelector('#emoji-notice-overlay')?.addEventListener('click', (event) => {
  if (event.target === event.currentTarget) dismissNoticeOverlay();
  const closeButton = event.target.closest('[data-emoji-notice-close]');
  if (closeButton) dismissNoticeOverlay();
  const secondaryButton = event.target.closest('[data-emoji-notice-secondary]');
  if (secondaryButton) {
    // Tangkap konteks dulu: dismissNoticeOverlay mengosongkan konteksnya.
    const onSecondary = noticeContext?.onSecondary;
    dismissNoticeOverlay();
    if (typeof onSecondary === 'function') onSecondary();
    return;
  }
  const addButton = event.target.closest('[data-emoji-notice-add]');
  if (addButton) {
    // Tangkap konteks dulu: dismissNoticeOverlay mengosongkan konteksnya.
    const target = noticeContext?.addTarget;
    const userId = noticeContext?.userId;
    const kind = noticeContext?.kind;
    const onAdd = noticeContext?.onAdd;
    dismissNoticeOverlay();
    if (typeof onAdd === 'function') { onAdd(); return; }
    if (kind === 'botcontrol' && userId) openBotControlCard(userId);
    if (target && document.contains(target)) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => target.focus({ preventScroll: true }), 250);
    }
  }
});
for (const eventName of ['pointerdown', 'wheel', 'touchstart', 'keydown']) {
  document.querySelector('#info-update-notice-overlay')?.addEventListener(eventName, pauseInfoUpdateNoticeForInteraction, { passive: true });
}
document.querySelector('#info-update-notice-overlay')?.addEventListener('click', (event) => {
  // Ketuk latar (backdrop) TIDAK lagi menutup modal: ketukan tak sengaja di
  // luar kartu (apalagi di HP) membuat notif hilang sebelum sempat dibaca dan
  // menyimpan penanda tutup ke server — modal hanya tertutup lewat tombolnya
  // sendiri (Tutup / Tutup semua / Muat ulang / Lihat update sebelumnya).
  if (event.target.closest('[data-info-update-notice-close]')) { hideInfoUpdateNoticeModal(); return; }
  if (event.target.closest('[data-info-update-notice-dismiss-all]')) { void dismissAllInfoUpdateNotice(); return; }
  if (event.target.closest('[data-info-update-notice-reload]')) { void reloadAfterInfoUpdateNotice(); return; }
  if (event.target.closest('[data-info-update-notice-more]')) {
    hideInfoUpdateNoticeModal();
    setWorkspacePage('infoupdate');
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !document.querySelector('#emoji-notice-overlay')?.classList.contains('hidden')) dismissNoticeOverlay();
  if (event.key === 'Escape' && !document.querySelector('#info-update-notice-overlay')?.classList.contains('hidden')) hideInfoUpdateNoticeModal();
});

// Validasi entri reaksi, sama persis dengan validator server: Single =
// 1 grapheme, Gabung = 2..100 grapheme; teks diterima (bot tidak
// membatasi, panel mempertahankan batas wajar ini).
function isValidEmojiEntry(value) {
  if (typeof value !== 'string' || !value || value.trim() !== value) return false;
  if (/[\u0000-\u001F\u007F]/.test(value)) return false;
  const clusters = emojiClusterCount(value);
  if (clusters === 1) return value.length <= 32;
  return clusters >= 2 && clusters <= 100 && value.length <= 500;
}

// Parser kolom tambah emoji, meniru _parseEmojiInput ReadSwEsm_V1:
// antar-entri dipisahkan koma atau baris baru. Segmen berspasi yang semua
// tokennya satu grapheme dipecah jadi entri single sendiri-sendiri
// ("🐚 🐚 🐚" = 3 single); selain itu segmen utuh jadi satu entri
// ("UANG RUPIAH MELEMAH 🐚" = 1 gabung, "🐚🐚🐚" = 1 gabung).
// Kategori tiap entri diturunkan dari jumlah grapheme, dari kolom mana pun.
function parseEmojiInput(value) {
  const segments = String(value || '').split(/[\n\r,，、]+/u).map((segment) => segment.trim()).filter(Boolean);
  const entries = [];
  const invalid = [];
  const duplicateEntries = [];
  for (const segment of segments) {
    let parts;
    if (/\s/.test(segment)) {
      const tokens = segment.split(/\s+/u).filter(Boolean);
      const allSingle = tokens.every((token) => emojiClusterCount(token) === 1);
      parts = allSingle ? tokens : [segment];
    } else {
      parts = [segment];
    }
    for (const part of parts) {
      const entry = part.normalize('NFC');
      if (!isValidEmojiEntry(entry)) invalid.push(part);
      else if (entries.includes(entry)) duplicateEntries.push(entry);
      else entries.push(entry);
    }
  }
  return { entries, invalid, duplicateEntries: [...new Set(duplicateEntries)] };
}

// Parser kolom tambah Single: emoji saja, tapi boleh banyak sekaligus.
// Tempel ☀️⭐⚡ tanpa pemisah dipecah per grapheme jadi entri Single
// sendiri-sendiri; koma/baris baru/spasi juga pemisah. Teks (huruf/
// digit/kata) dikumpulkan sebagai rejected supaya bisa diberitahukan
// akurat dan tetap di kolom, bukan hilang diam-diam. Aturan "tepat 1
// emoji" hanya untuk EDIT entri Single, bukan kolom tambah ini.
function parseSingleEmojiInput(value) {
  const entries = [];
  const rejected = [];
  let textRun = '';
  const flushText = () => {
    if (textRun) rejected.push(textRun);
    textRun = '';
  };
  for (const grapheme of emojiGraphemeList(String(value || '').normalize('NFC'))) {
    if (!grapheme.trim() || /[,，、]/u.test(grapheme)) {
      flushText();
      continue;
    }
    if (isSingleEmojiEntry(grapheme)) {
      flushText();
      entries.push(grapheme);
    } else if (!/[\u0000-\u001F\u007F]/u.test(grapheme)) {
      textRun += grapheme;
    } else {
      flushText();
    }
  }
  flushText();
  const unique = [...new Set(entries)];
  const duplicateEntries = [...new Set(entries.filter((entry, index) => entries.indexOf(entry) !== index))];
  return { entries: unique, rejected, duplicateEntries };
}

applyStorySettings(DEFAULT_STORY_SETTINGS, null);

async function api(url, options = {}) {
  // RONDE 38: WiFi yang putus sesaat tidak boleh langsung jadi error.
  // Kalau fetch gagal di level jaringan, coba lagi SEKALI setelah 1,5 detik.
  // Hanya untuk GET dan POST lupa-sandi (aman diulang: sandi sementara belum
  // pernah dilihat pengguna, jadi kalau percobaan pertama ternyata sampai ke
  // server, yang kedua menimpa dengan sandi sementara baru yang sama-sama
  // belum dilihat). POST lain (buat sandi baru, ubah sandi, masuk) TIDAK
  // diulang — percobaan pertama yang sampai ke server sudah mengubah keadaan,
  // jadi mengulang justru bisa menampilkan error yang menyesatkan.
  const method = String(options.method || 'GET').toUpperCase();
  const retryable = method === 'GET' || url === '/api/auth/forgot-password';
  const attempts = retryable ? 2 : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1500));
    let response;
    try {
      response = await fetch(url, {
        credentials: 'same-origin',
        ...options,
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers || {}),
        },
      });
    } catch {
      if (attempt + 1 < attempts) continue;
      // RONDE 37: fetch gagal di level jaringan (HP tanpa internet / sinyal
      // putus) melempar TypeError 'Failed to fetch' — tampilkan pesan yang
      // dimengerti pengguna, bukan pesan mentah browser.
      throw new Error('Tidak ada koneksi internet. Periksa jaringanmu lalu coba lagi.');
    }
    let payload = {};
    try { payload = await response.json(); } catch { /* API errors are rendered generically */ }
    if (!response.ok) {
      const error = new Error(payload.error || 'Permintaan belum berhasil.');
      error.status = response.status;
      error.payload = payload;
      throw error;
    }
    return payload;
  }
}

function setAuthMessage(text, success = false) {
  authMessage.textContent = text;
  authMessage.classList.toggle('hidden', !text);
  authMessage.classList.toggle('success', success);
  authMessage.classList.toggle('is-banned', /diblokir oleh admin/i.test(text));
}

// Panel pemberitahuan untuk akun yang diblokir atau dihapus: form login disembunyikan dan diganti panel berisi alasan plus kontak admin untuk pengajuan buka blokir atau pertanyaan.
function showAccountNotice(kind, reason) {
  const deleted = kind === 'deleted';
  accountNoticeTitle.textContent = deleted ? 'Maaf, akun Anda telah dihapus oleh admin.' : 'Maaf, akun Anda diblokir.';
  const cleanReason = String(reason || '').trim();
  accountNoticeReason.textContent = cleanReason ? `Alasan: ${cleanReason}` : '';
  accountNoticeReason.classList.toggle('hidden', !cleanReason);
  accountNoticeContact.textContent = deleted
    ? 'Untuk informasi lebih lanjut, hubungi admin:'
    : 'Untuk pengajuan buka blokir, hubungi admin:';
  accountNoticeWhatsapp.href = `${ADMIN_WHATSAPP_URL}?text=${encodeURIComponent(deleted
    ? 'Halo, saya ingin menanyakan akun saya yang dihapus.'
    : 'Halo, saya ingin mengajukan buka blokir akun saya.')}`;
  loginForm.classList.add('hidden');
  registerForm.classList.add('hidden');
  verificationForm.classList.add('hidden');
  document.querySelector('#auth-switch')?.classList.add('hidden');
  setAuthMessage('');
  accountNotice.classList.remove('hidden');
}

function hideAccountNotice() {
  accountNotice.classList.add('hidden');
  document.querySelector('#auth-switch')?.classList.remove('hidden');
}

accountNoticeBack?.addEventListener('click', () => {
  hideAccountNotice();
  setAuthMode('login');
});

function showToast(text) {
  toast.textContent = text;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

// Dialog konfirmasi buatan panel menggantikan window.confirm bawaan browser agar tampilannya menyatu dengan tema panel dan muat di layar HP, dengan tombol Batal sebagai pilihan aman bila dialog ditutup.
function showConfirm({ title, message, confirmLabel = 'Oke', cancelLabel = 'Batal', danger = false }) {
  return new Promise((resolve) => {
    const previousOverflow = document.body.style.overflow;
    const overlay = document.createElement('div');
    overlay.className = 'confirm-overlay';
    const dialog = document.createElement('div');
    dialog.className = 'confirm-dialog';
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', title);
    const titleElement = document.createElement('h3');
    titleElement.className = 'confirm-title';
    titleElement.textContent = title;
    const messageElement = document.createElement('p');
    messageElement.className = 'confirm-message';
    messageElement.textContent = message;
    const actions = document.createElement('div');
    actions.className = 'confirm-actions';
    const cancelButton = document.createElement('button');
    cancelButton.type = 'button';
    cancelButton.className = 'button-secondary';
    cancelButton.textContent = cancelLabel;
    const confirmButton = document.createElement('button');
    confirmButton.type = 'button';
    confirmButton.className = danger ? 'button-danger' : 'button-primary';
    confirmButton.textContent = confirmLabel;
    actions.append(cancelButton, confirmButton);
    dialog.append(titleElement, messageElement, actions);
    overlay.append(dialog);
    document.body.append(overlay);
    document.body.style.overflow = 'hidden';
    const close = (result) => {
      document.removeEventListener('keydown', onKeyDown, true);
      overlay.remove();
      document.body.style.overflow = previousOverflow;
      resolve(result);
    };
    const onKeyDown = (event) => { if (event.key === 'Escape') close(false); };
    document.addEventListener('keydown', onKeyDown, true);
    overlay.addEventListener('click', (event) => { if (event.target === overlay) close(false); });
    cancelButton.addEventListener('click', () => close(false));
    confirmButton.addEventListener('click', () => close(true));
    cancelButton.focus();
  });
}

function setAuthSubmitLoading(button, context, loading) {
  if (!button) return;
  if (loading) {
    if (!button.dataset.defaultContent) button.dataset.defaultContent = button.innerHTML;
    const labels = {
      login: 'Memeriksa akun…',
      register: 'Membuat akun…',
      verification: 'Mengaktifkan akun…',
    };
    button.classList.add('is-loading', `is-loading-${context}`);
    button.setAttribute('aria-busy', 'true');
    button.disabled = true;
    button.innerHTML = `<span class="auth-button-spinner" aria-hidden="true"></span><span>${labels[context] || 'Memproses…'}</span>`;
    return;
  }
  button.classList.remove('is-loading', 'is-loading-login', 'is-loading-register', 'is-loading-verification');
  button.removeAttribute('aria-busy');
  button.disabled = false;
  if (button.dataset.defaultContent) button.innerHTML = button.dataset.defaultContent;
}

function waitForAuthAnimation(task, duration = 3000) {
  const startedAt = Date.now();
  return Promise.resolve(task).then(async (result) => {
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, duration - (Date.now() - startedAt))));
    return result;
  }, async (error) => {
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, duration - (Date.now() - startedAt))));
    throw error;
  });
}

function setLogoutLoading(button, loading) {
  if (!button) return;
  if (loading) {
    if (!button.dataset.defaultContent) button.dataset.defaultContent = button.innerHTML;
    button.disabled = true;
    button.classList.add('is-logging-out');
    button.setAttribute('aria-busy', 'true');
    button.innerHTML = '<span class="logout-button-spinner" aria-hidden="true">↻</span><span>Keluar…</span>';
    return;
  }
  button.disabled = false;
  button.classList.remove('is-logging-out');
  button.removeAttribute('aria-busy');
  if (button.dataset.defaultContent) button.innerHTML = button.dataset.defaultContent;
}

function setAuthMode(mode) {
  const registering = mode === 'register';
  hideAccountNotice();
  clearVerificationCooldown();
  try { window.sessionStorage.setItem(AUTH_MODE_STORAGE_KEY, registering ? 'register' : 'login'); } catch { /* Mode tetap berjalan tanpa storage. */ }
  // Jangan lompat ke atas kalau pengguna sedang mengetik di kolom auth —
  // setAuthMode() bisa jalan belakangan (boot() selesai lambat) dan
  // scrollTo(0) saat mengetik membuat halaman terpental.
  const authInputFocused = document.activeElement && authView.contains(document.activeElement)
    && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
  if (!authInputFocused) {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.querySelector('.auth-panel')?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }
  authView.classList.toggle('is-registering', registering);
  loginForm.classList.toggle('hidden', registering);
  registerForm.classList.toggle('hidden', !registering);
  forgotForm?.classList.add('hidden');
  verificationForm.classList.add('hidden');
  adminAccessForm?.classList.add('hidden');
  document.querySelector('#auth-eyebrow').textContent = registering ? 'MULAI DARI SINI' : 'SELAMAT DATANG KEMBALI';
  document.querySelector('#auth-title').textContent = registering ? 'Buat akun baru' : 'Masuk ke akunmu';
  document.querySelector('#auth-subtitle').textContent = registering
    ? 'Akun baru dibuat setelah kode verifikasi berhasil.'
    : 'Lanjutkan mengatur dashboard bot kamu.';
  document.querySelector('#auth-switch').innerHTML = registering
    ? 'Sudah punya akun? <button type="button" data-action="show-login">Masuk</button>'
    : 'Belum punya akun? <button type="button" data-action="show-register">Daftar</button>';
  setAuthMessage('');
  if (!registering) document.querySelectorAll('[data-password-toggle]').forEach((toggle) => setPasswordVisibility(toggle, false));
  if (registering) {
    registerPasswordInput.value = '';
    registerConfirmPasswordInput.value = '';
    updatePasswordStrength();
    updatePasswordConfirmation();
  }
  // RONDE 42: tampilkan pemilih akun tersimpan di mode masuk; sembunyikan
  // saat daftar (akun baru belum tersimpan di perangkat ini).
  if (registering) {
    loginFormRevealedByUser = false;
    document.querySelector('#saved-accounts')?.classList.add('hidden');
  } else {
    void loadSavedAccounts();
  }
}

// Lupa sandi (ronde 33, email saja): tampilkan formulir lupa sandi dan
// sembunyikan formulir login/daftar; kembali lewat setAuthMode('login').
function showForgotForm() {
  hideAccountNotice();
  loginFormRevealedByUser = false;
  loginForm.classList.add('hidden');
  registerForm.classList.add('hidden');
  verificationForm.classList.add('hidden');
  adminAccessForm?.classList.add('hidden');
  forgotForm?.classList.remove('hidden');
  document.querySelector('#auth-eyebrow').textContent = 'LUPA SANDI';
  document.querySelector('#auth-title').textContent = 'Reset kata sandi';
  document.querySelector('#auth-subtitle').textContent = 'Sandi sementara langsung tampil di halaman ini, lalu buat sandi barumu.';
  document.querySelector('#auth-switch').innerHTML = 'Ingat sandimu? <button type="button" data-action="show-login">Masuk</button>';
  document.querySelector('#forgot-account')?.classList.add('hidden');
  document.querySelector('#forgot-notfound')?.classList.add('hidden');
  document.querySelector('#forgot-temp')?.classList.add('hidden');
  document.querySelector('#forgot-confirm')?.classList.add('hidden');
  document.querySelector('#forgot-confirm-error')?.classList.add('hidden');
  document.querySelector('#forgot-confirm-loading')?.classList.add('hidden');
  document.querySelector('#forgot-reset')?.classList.add('hidden');
  document.querySelector('#forgot-reset-done')?.classList.add('hidden');
  document.querySelector('#forgot-account-file')?.classList.add('hidden');
  document.querySelector('#forgot-reset-match')?.classList.add('hidden');
  document.querySelector('#forgot-reset-message')?.classList.add('hidden');
  forgotTempPassword = '';
  forgotResetEmail = '';
  forgotAccountFileText = '';
  setAuthMessage('');
  // RONDE 42: isi pemilih email dari akun tersimpan di browser ini.
  void loadSavedAccounts();
}

function showVerificationForm(payload) {
  hideAccountNotice();
  clearVerificationCooldown();
  loginForm.classList.add('hidden');
  registerForm.classList.add('hidden');
  adminAccessForm?.classList.add('hidden');
  verificationForm.classList.remove('hidden');
  document.querySelector('#auth-eyebrow').textContent = 'SATU LANGKAH LAGI';
  document.querySelector('#auth-title').textContent = 'Verifikasi akunmu';
  document.querySelector('#auth-subtitle').textContent = 'Masukkan kode CAPTCHA 5 karakter sebelum masuk ke dashboard.';
  setVerificationPrompt(payload);
  document.querySelector('#auth-switch').innerHTML = 'Perlu melanjutkan pendaftaran? <button type="button" data-action="show-register">Kembali ke formulir</button>';
  setAuthMessage('Pendaftaran tersimpan sementara. Akun permanen baru dibuat setelah kode verifikasi benar.');
}

function showAdminAccessForm(identifier) {
  hideAccountNotice();
  loginForm.classList.add('hidden');
  registerForm.classList.add('hidden');
  verificationForm.classList.add('hidden');
  adminAccessForm?.classList.remove('hidden');
  document.querySelector('#auth-eyebrow').textContent = 'SATU LANGKAH LAGI';
  document.querySelector('#auth-title').textContent = 'Kode akses admin';
  document.querySelector('#auth-subtitle').textContent = 'Verifikasi berhasil. Masukkan kode akses untuk membuat akun admin.';
  document.querySelector('#auth-switch').innerHTML = 'Perlu melanjutkan pendaftaran? <button type="button" data-action="show-register">Kembali ke formulir</button>';
  setAuthMessage('Verifikasi berhasil. Akun admin baru dibuat setelah kode akses benar.');
  document.querySelector('#admin-access-code')?.focus();
}

function setVerificationPrompt(payload) {
  if (!payload?.prompt) return false;
  document.querySelector('#verification-prompt').textContent = payload.prompt;
  const input = document.querySelector('#verification-code');
  input.value = '';
  input.disabled = false;
  return true;
}

function clearVerificationCooldown() {
  if (verificationCooldownTimer) clearInterval(verificationCooldownTimer);
  verificationCooldownTimer = null;
  verificationCooldownUntil = 0;
  const status = document.querySelector('#verification-cooldown');
  const input = document.querySelector('#verification-code');
  const button = verificationForm.querySelector('button[type="submit"]');
  if (status) {
    status.textContent = '';
    status.classList.add('hidden');
    status.classList.remove('is-ready');
  }
  if (input) input.disabled = false;
  if (button && !button.classList.contains('is-loading')) {
    button.disabled = false;
    if (button.dataset.defaultContent) button.innerHTML = button.dataset.defaultContent;
  }
}

function startVerificationCooldown(until) {
  const deadline = Number(until);
  if (!Number.isFinite(deadline) || deadline <= Date.now()) return;
  clearInterval(verificationCooldownTimer);
  verificationCooldownUntil = deadline;
  const status = document.querySelector('#verification-cooldown');
  const input = document.querySelector('#verification-code');
  const button = verificationForm.querySelector('button[type="submit"]');
  if (!button.dataset.defaultContent) button.dataset.defaultContent = button.innerHTML;
  status.classList.remove('hidden', 'is-ready');
  const update = () => {
    const remaining = Math.max(0, Math.ceil((verificationCooldownUntil - Date.now()) / 1000));
    if (remaining <= 0) {
      clearInterval(verificationCooldownTimer);
      verificationCooldownTimer = null;
      verificationCooldownUntil = 0;
      input.disabled = false;
      button.disabled = false;
      button.innerHTML = button.dataset.defaultContent;
      status.textContent = 'Jeda selesai. Masukkan kode baru yang tampil.';
      status.classList.add('is-ready');
      setAuthMessage('Jeda selesai. Kamu bisa mencoba lagi dengan kode terbaru.', true);
      input.focus();
      return;
    }
    input.disabled = true;
    button.disabled = true;
    button.innerHTML = `Tunggu ${remaining} detik`;
    status.textContent = `Jeda percobaan aktif. Coba lagi dalam ${remaining} detik.`;
  };
  update();
  verificationCooldownTimer = setInterval(update, 250);
}

function setPasswordVisibility(toggle, visible) {
  const input = document.getElementById(toggle.getAttribute('aria-controls'));
  if (!input) return;
  const label = toggle.dataset.passwordLabel || 'kata sandi';
  const action = visible ? 'Sembunyikan' : 'Tampilkan';
  input.type = visible ? 'text' : 'password';
  toggle.setAttribute('aria-pressed', String(visible));
  toggle.setAttribute('aria-label', `${action} ${label}`);
  toggle.title = `${action} ${label}`;
}

async function pasteIntoField(button) {
  const input = document.getElementById(button.dataset.pasteTarget);
  if (!input) return;
  try {
    if (!navigator.clipboard?.readText) throw new Error('Clipboard API unavailable');
    const clipboardText = await navigator.clipboard.readText();
    if (!clipboardText) {
      showToast('Clipboard kosong. Salin teks terlebih dahulu.');
      return;
    }
    input.value = input.id === 'pairing-phone'
      ? clipboardText.replace(/\D/g, '').slice(0, 15)
      : clipboardText;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
    showToast(input.id === 'pairing-phone' ? 'Nomor ditempel. Periksa kode negara dan digitnya.' : 'Kata sandi ditempel.');
  } catch {
    showToast('Clipboard tidak diizinkan browser. Tekan lama kolom lalu pilih Tempel.');
    input.focus();
  }
}

document.querySelectorAll('[data-paste-target]').forEach((button) => {
  button.addEventListener('click', () => { void pasteIntoField(button); });
});

document.querySelectorAll('[data-password-toggle]').forEach((toggle) => {
  toggle.addEventListener('click', () => setPasswordVisibility(toggle, toggle.getAttribute('aria-pressed') !== 'true'));
});

const registerPasswordInput = registerForm.querySelector('[name="password"]');
const registerConfirmPasswordInput = registerForm.querySelector('[name="confirmPassword"]');
const registerPasswordMatchHint = document.querySelector('#register-password-match');
const registerPasswordStrength = document.querySelector('#register-password-strength');
const registerPasswordStrengthBars = [...registerPasswordStrength.querySelectorAll('.password-strength-bars i')];
const registerPasswordStrengthLabel = registerPasswordStrength.querySelector('.password-strength-label');

function getPasswordStrength(password) {
  if (!password) return { score: 0, label: 'Mulai ketik kata sandi' };
  let score = 0;
  const categories = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9\s]/].filter((pattern) => pattern.test(password)).length;
  if (password.length >= 12) score = 1;
  if (password.length >= 12 && categories >= 2) score = 2;
  if (password.length >= 14 && categories >= 3) score = 3;
  if (password.length >= 16 && categories === 4 && !/(.)\1{2,}|1234|password|qwerty/i.test(password)) score = 4;
  return { score, label: ['Mulai ketik kata sandi', 'Lemah', 'Sedang', 'Kuat', 'Sangat kuat'][score] };
}

function updatePasswordStrength() {
  const { score, label } = getPasswordStrength(registerPasswordInput.value);
  registerPasswordStrength.dataset.score = String(score);
  registerPasswordStrengthLabel.textContent = label;
  registerPasswordStrengthBars.forEach((bar, index) => bar.classList.toggle('is-filled', index < score));
}

function updatePasswordConfirmation() {
  const hasConfirmation = registerConfirmPasswordInput.value.length > 0;
  const matches = hasConfirmation && registerPasswordInput.value === registerConfirmPasswordInput.value;
  registerConfirmPasswordInput.setCustomValidity(hasConfirmation && !matches ? 'Kata sandi belum cocok.' : '');
  registerPasswordMatchHint.classList.toggle('is-match', matches);
  registerPasswordMatchHint.classList.toggle('is-mismatch', hasConfirmation && !matches);
  registerPasswordMatchHint.textContent = !hasConfirmation
    ? 'Masukkan ulang kata sandi yang sama.'
    : matches ? 'Kata sandi cocok.' : 'Kata sandi belum cocok.';
}
updatePasswordStrength();
registerPasswordInput.addEventListener('input', updatePasswordConfirmation);
registerPasswordInput.addEventListener('input', updatePasswordStrength);
registerConfirmPasswordInput.addEventListener('input', updatePasswordConfirmation);

function initials(value) {
  const parts = String(value || 'R').trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((part) => Array.from(part)[0] || '').join('').toUpperCase() || 'R';
}

function prettyDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));
}

function prettyDateTime(value) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return 'Belum ada aktivitas';
  return `${new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(value))} WIB`;
}

function formatRelativeAgo(value) {
  const time = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(time) || time <= 0) return null;
  const diff = Date.now() - time;
  if (diff < 45 * 1000) return 'baru saja';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `${minutes} menit yang lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest ? `${hours} jam ${rest} menit yang lalu` : `${hours} jam yang lalu`;
  }
  const days = Math.floor(hours / 24);
  return `${days} hari yang lalu`;
}

function formatPanelActivityNote(user) {
  if (user.panelActive) return 'Sedang online di web sekarang.';
  const ago = formatRelativeAgo(user.lastSeen);
  if (!ago) return 'Belum pernah membuka panel web.';
  return `Terakhir online di web ${ago}.`;
}

function modeSummary(mode) {
  return modeDescriptions[mode] || 'Pilih preferensi bot untuk menyimpannya.';
}

// Kartu mode di HP tersusun ke bawah (grid satu kolom), bukan lagi carousel
// geser ke samping — jadi tidak ada lagi logika posisi, titik indikator, atau
// kartu terbuka yang mengikuti scroll. Dua helper di bawah dipakai filter
// Fitur Bot untuk mengetahui kartu mana yang masih terlihat.
function planModeCards() {
  return [...document.querySelectorAll('.plan-card')];
}
function planModeVisibleCards() {
  return planModeCards().filter((card) => !card.classList.contains('is-filtered-out'));
}

// Pencarian + pil kategori Fitur Bot: memfilter 6 item (3 kartu mode, 2 delay,
// 1 emoji) berdasarkan kategori dan kata kunci.
let fiturbotFilterCategory = 'all';
let fiturbotFilterQuery = '';
function fiturbotFilterCounts() {
  const counts = { all: 0, mode: 0, delay: 0, emoji: 0 };
  document.querySelectorAll('[data-fiturbot-item]').forEach((item) => {
    counts.all += 1;
    if (Object.hasOwn(counts, item.dataset.fiturbotCategory)) counts[item.dataset.fiturbotCategory] += 1;
  });
  return counts;
}
function updateFiturbotFilterCounts() {
  const counts = fiturbotFilterCounts();
  document.querySelectorAll('[data-fiturbot-filters] [data-filter-count]').forEach((countEl) => {
    const key = countEl.dataset.filterCount;
    if (Object.hasOwn(counts, key)) countEl.textContent = String(counts[key]);
  });
}
function fiturbotItemMatches(item) {
  if (fiturbotFilterCategory !== 'all' && item.dataset.fiturbotCategory !== fiturbotFilterCategory) return false;
  if (!fiturbotFilterQuery) return true;
  return (item.dataset.fiturbotSearch || '').includes(fiturbotFilterQuery);
}
function applyFiturbotFilter() {
  const items = [...document.querySelectorAll('[data-fiturbot-item]')];
  let visibleCount = 0;
  items.forEach((item) => {
    const match = fiturbotItemMatches(item);
    item.classList.toggle('is-filtered-out', !match);
    if (match) visibleCount += 1;
  });
  // Kolom pemilih emoji mengikuti saklar reaksi emoji: tampil hanya bila saklarnya lolos filter.
  const reactionSwitch = document.querySelector('.story-reaction-switch[data-fiturbot-item]');
  document.querySelector('.emoji-pool-field')?.classList.toggle('is-filtered-out', !!reactionSwitch?.classList.contains('is-filtered-out'));
  // Seksi Delay & emoji hanya tampil bila ada pengaturannya yang lolos filter.
  const storyCard = document.querySelector('.story-settings-card[data-page-view="mode"]');
  const storyVisible = items.some((item) => item.closest('.story-settings-card') && !item.classList.contains('is-filtered-out'));
  storyCard?.classList.toggle('is-filtered-out', !storyVisible);
  // Wadah kartu disembunyikan bila tidak ada kartu yang lolos filter.
  const cardsVisible = items.some((item) => item.classList.contains('plan-card') && !item.classList.contains('is-filtered-out'));
  document.querySelector('.plan-grid[data-page-view="mode"]')?.classList.toggle('is-filtered-out', !cardsVisible);
  document.querySelector('#fiturbot-filter-empty')?.toggleAttribute('hidden', visibleCount !== 0);
  updateFiturbotFilterCounts();
}
document.querySelector('#fiturbot-search')?.addEventListener('input', (event) => {
  fiturbotFilterQuery = String(event.target.value || '').trim().toLowerCase();
  applyFiturbotFilter();
});
document.querySelector('[data-fiturbot-filters]')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-fiturbot-filter]');
  if (!button) return;
  fiturbotFilterCategory = button.dataset.fiturbotFilter;
  document.querySelectorAll('[data-fiturbot-filters] .filter-pill').forEach((pill) => {
    const active = pill === button;
    pill.classList.toggle('is-active', active);
    pill.setAttribute('aria-pressed', String(active));
  });
  applyFiturbotFilter();
});
applyFiturbotFilter();

// Kartu mode Fitur Bot adalah switch card (tanpa spoiler): seluruh kartu bisa
// diketuk untuk mengganti mode, dan penanda status di kartu selalu mengikuti
// class selected yang sama dengan tombol Aktif di dalam kartu.
function renderPlanCardStatuses() {
  document.querySelectorAll('.plan-card').forEach((card) => {
    const status = card.querySelector('[data-plan-status]');
    if (!status) return;
    const active = card.classList.contains('selected');
    status.classList.toggle('is-active', active);
    status.textContent = active ? '✓ Aktif' : 'Tidak aktif';
  });
}
function applyBot(bot, defaultStorySettings = null) {
  selectedMode = bot?.mode === 'online24' ? 'readonly' : bot?.mode || null;
  const online24 = bot?.online24 === true || bot?.mode === 'online24';
  workerAutoStart = bot?.autoStart === true;
  // Akun tanpa profil bot memakai pengaturan standar dari server —
  // termasuk default mode Single untuk akun yang baru daftar.
  applyStorySettings(bot?.storySettings || defaultStorySettings || DEFAULT_STORY_SETTINGS, selectedMode);
  document.querySelectorAll('[data-plan-card]').forEach((card) => {
    card.classList.toggle('selected', card.dataset.planCard === selectedMode);
    const button = card.querySelector('.select-plan');
    if (button) {
      const active = card.dataset.planCard === selectedMode;
      // Saklar mode: kenop bergeser lewat class .is-on, label ikut state
      // (sama seperti saklar Online 24 Jam; pemilihan mode tetap eksklusif).
      button.classList.toggle('is-on', active);
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-label', active ? `${modeNames[card.dataset.planCard]} sedang aktif` : `Aktifkan ${modeNames[card.dataset.planCard]}`);
      const modeLabel = button.querySelector('.fitur-toggle-label');
      if (modeLabel) modeLabel.textContent = active ? 'Aktif' : 'Aktifkan';
    }
  });
  const onlineCard = document.querySelector('[data-online-addon]');
  const onlineButton = onlineCard?.querySelector('[data-online24-toggle]');
  onlineCard?.classList.toggle('selected', online24);
  if (onlineButton) {
    // Saklar on/off: kenop bergeser lewat class .is-on, label ikut state.
    onlineButton.classList.toggle('is-on', online24);
    onlineButton.setAttribute('aria-pressed', String(online24));
    onlineButton.setAttribute('aria-label', online24 ? 'Online 24 Jam sedang aktif' : 'Aktifkan Online 24 Jam');
    const onlineLabel = onlineButton.querySelector('.fitur-toggle-label');
    if (onlineLabel) onlineLabel.textContent = online24 ? 'Aktif' : 'Aktifkan';
  }
  // Penanda status di kartu selalu mengikuti state mode yang sama dengan
  // tombol di dalam kartu.
  renderPlanCardStatuses();
  document.querySelector('#current-mode').textContent = selectedMode
    ? `${modeNames[selectedMode]}${online24 ? ' + Online 24 Jam' : ''}`
    : 'Belum dipilih';
  document.querySelector('#mode-summary').textContent = selectedMode
    ? `${modeSummary(selectedMode)}${online24 ? ' Presence online berkala aktif selama host berjalan.' : ''}`
    : modeSummary(selectedMode);
  document.querySelector('#saved-label').textContent = bot?.updatedAt
    ? `Preferensi disimpan · ${prettyDate(bot.updatedAt)}`
    : 'Belum ada perubahan';
}

// Pengingat untuk member biasa yang WhatsApp-nya belum tertaut: fitur bot
// belum aktif, dan menautkan WhatsApp adalah satu-satunya jalan mengaktifkannya.
// Admin (Admin Utama dan admin biasa) tidak pernah melihat notifikasi ini dan
// pengaturannya tidak pernah dikunci. Status tautan dibaca dari penanda yang
// sama dengan lencana koneksi, jadi notifikasi ini muncul dan hilang realtime
// mengikuti poll status pairing. Notifikasinya tampil sebagai overlay di tengah
// layar (komponen yang sama dengan notifikasi reaksi), bukan kartu di bawah.
let botLinkNoticeDismissed = false;
let botLinkNoticeVersion = null;
function isBotLockedForMember() {
  return Boolean(currentUser) && currentUser.role !== 'admin' && document.body.dataset.whatsappLinked === 'false';
}
// Detail alasan + waktu sesi terputus untuk notifikasi "WhatsApp belum
// tertaut": contoh "Logout dari WhatsApp — Jumat, 20 Nov 2026, 21.07 WIB."
// Format tanggalnya sama dengan label waktu Aktivitas Akun (hari, tanggal,
// bulan, tahun, pukul WIB).
function formatUnlinkDetail(lastUnlink) {
  if (!lastUnlink?.at) return null;
  const when = accountActivityTimeLabel(lastUnlink.at);
  if (!when) return null;
  const reasonText = {
    manual: 'Logout dari WhatsApp',
    rejected: 'Sesi ditolak WhatsApp',
    unreachable: 'Koneksi WhatsApp terputus berulang kali',
  }[lastUnlink.reason] || 'Sesi WhatsApp terputus';
  return `${reasonText} — ${when} WIB.`;
}
function showLinkNoticeOverlay() {
  const detail = formatUnlinkDetail(lastPairing?.lastUnlink);
  const version = lastPairing?.lastUnlink?.at || null;
  botLinkNoticeVersion = version;
  showNoticeOverlay({
    title: 'WhatsApp belum tertaut',
    text: detail
      ? `Fitur bot belum aktif untuk akun ini. ${detail} Tautkan WhatsApp dulu — begitu tertaut, Read Only + ReadSW dan Online 24 Jam otomatis aktif.`
      : 'Fitur bot belum aktif untuk akun ini. Tautkan WhatsApp dulu — begitu tertaut, Read Only + ReadSW dan Online 24 Jam otomatis aktif.',
    context: { kind: 'link', version },
    addLabel: 'Buka Pairing WhatsApp',
    onAdd: () => setWorkspacePage('pairing'),
  });
}
function syncBotLinkNotice() {
  const locked = isBotLockedForMember();
  document.querySelectorAll('.select-plan, [data-online24-toggle]').forEach((button) => {
    button.classList.toggle('is-locked', locked);
    button.setAttribute('aria-disabled', String(locked));
  });
  document.querySelectorAll('#story-delay-min, #story-delay-max, #story-reaction-enabled, #story-emoji-input, #story-emoji-add, #story-emoji-gabung-input, #story-emoji-gabung-add, #save-story-settings, #story-emoji-grid button, #story-emoji-gabung-grid button').forEach((control) => {
    control.disabled = locked;
  });
  if (!locked) {
    botLinkNoticeDismissed = false;
    if (noticeContext?.kind === 'link') hideNoticeOverlay();
    return;
  }
  // Sesi terputus lagi dengan kejadian baru (alasan/waktu berbeda): notifikasi
  // yang sempat ditutup harus muncul lagi supaya alasannya terbaca realtime.
  const unlinkVersion = lastPairing?.lastUnlink?.at || null;
  if (unlinkVersion && unlinkVersion !== botLinkNoticeVersion) botLinkNoticeDismissed = false;
  if (botLinkNoticeDismissed) return;
  // Notifikasi hanya muncul saat member sedang berada di halaman Fitur Bot —
  // di halaman lain (misalnya dashboard setelah login) notifikasinya tidak
  // menutupi layar dan menunggu sampai member masuk ke Fitur Bot.
  if (activeWorkspacePage !== 'mode') return;
  showLinkNoticeOverlay();
}
function showBotLinkNotice() {
  // Tampilan eksplisit — dipakai saat member mencoba masuk Fitur Bot atau
  // mengetuk tombol mode yang terkunci: tampilkan walau notifikasinya sempat
  // ditutup dan walau member belum berada di halaman Fitur Bot.
  botLinkNoticeDismissed = false;
  showLinkNoticeOverlay();
}

// Menu terkunci untuk member (Backup / Kontrol Bot): tampilkan notifikasi di
// tengah layar, bukan toast kecil. Admin (Admin Utama dan admin biasa) tidak
// pernah melihat notifikasi ini karena mereka bisa membuka kedua halaman itu.
function showLockedNotice(featureName) {
  showNoticeOverlay({
    title: `${featureName} hanya untuk admin`,
    text: `${featureName} hanya bisa dibuka Admin Utama dan admin biasa. Akun member tidak bisa memakai fitur ini — hubungi admin bila butuh bantuan.`,
    context: { kind: 'locked', feature: featureName },
    addLabel: null,
  });
}

let workerRuntimeTimer = null;
function formatWorkerRuntime(startedAt) {
  const timestamp = Number(startedAt);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '—';
  const totalSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [
    days ? `${days} hari` : '',
    hours ? `${hours} jam` : '',
    minutes ? `${minutes} mnt` : '',
    `${seconds} dtk`,
  ].filter(Boolean).join(' ');
}
function updateWorkerRuntimeDisplays() {
  document.querySelectorAll('[data-worker-runtime]').forEach((element) => {
    if (element.classList.contains('member-worker-runtime') && !element.dataset.workerRuntime) {
      element.textContent = 'Belum aktif';
      return;
    }
    const duration = formatWorkerRuntime(element.dataset.workerRuntime);
    if (element.id === 'bot-worker-runtime') {
      element.textContent = `Runtime bot: ${duration}`;
    } else if (element.dataset.runtimePrefix) {
      element.textContent = `${element.dataset.runtimePrefix} · ${duration}`;
    } else {
      element.textContent = duration;
    }
  });
}
function ensureWorkerRuntimeTicker() {
  updateWorkerRuntimeDisplays();
  if (!workerRuntimeTimer) workerRuntimeTimer = window.setInterval(updateWorkerRuntimeDisplays, 1000);
}

let expandedAdminUserId = null;
const adminUsersList = document.querySelector('#admin-users');
const adminBackupStatus = document.querySelector('#admin-backup-status');
function setAdminBackupStatus(message, isError = false) {
  if (!adminBackupStatus) return;
  adminBackupStatus.textContent = message;
  adminBackupStatus.classList.toggle('is-error', isError);
}
function backupBytesLabel(bytes) {
  const value = Number(bytes) || 0;
  return value >= 1024 * 1024 ? `${(value / (1024 * 1024)).toFixed(1)} MiB` : `${Math.ceil(value / 1024)} KiB`;
}
async function loadAdminBackupSnapshots() {
  const list = document.querySelector('#admin-backup-snapshots');
  if (!list || currentUser?.role !== 'admin') return;
  try {
    const { snapshots = [] } = await api('/api/admin/backup/snapshots');
    list.replaceChildren();
    if (!snapshots.length) {
      list.textContent = 'Belum ada restore point otomatis.';
      return;
    }
    const items = document.createElement('ul');
    for (const snapshot of snapshots) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = `/api/admin/backup/snapshot?name=${encodeURIComponent(snapshot.name)}`;
      link.textContent = `Unduh ${snapshot.name}`;
      const detail = document.createElement('span');
      detail.textContent = ` · ${backupBytesLabel(snapshot.bytes)} · ${new Date(snapshot.createdAt).toLocaleString('id-ID')}`;
      item.append(link, detail);
      items.append(item);
    }
    list.append(items);
  } catch (error) {
    list.textContent = error.message;
    if (error.status === 401) showAuth();
  }
}
document.querySelector('#admin-backup-refresh-snapshots')?.addEventListener('click', () => void loadAdminBackupSnapshots());
function setTelegramConfigPill(which, state) {
  const pill = document.querySelector(which === 'token' ? '#admin-backup-telegram-token-pill' : '#admin-backup-telegram-chatid-pill');
  if (!pill) return;
  const labels = { idle: 'Belum diperiksa', checking: 'Memeriksa…', valid: 'Valid', invalid: 'Tidak valid' };
  pill.dataset.state = state;
  pill.textContent = labels[state] || labels.idle;
}

function telegramTargetParts(parts) {
  const fragment = document.createDocumentFragment();
  for (const part of parts) {
    if (typeof part === 'string') {
      fragment.append(part);
    } else {
      const span = document.createElement('span');
      span.className = 'telegram-target-nowrap';
      span.textContent = part.text;
      fragment.append(span);
    }
  }
  return fragment;
}

function renderTelegramConfigStatus({ configured, chatId, botUsername, chatValid }) {
  const target = document.querySelector('#admin-backup-telegram-target');
  const button = document.querySelector('#admin-backup-telegram-send');
  if (!target) return;
  if (!configured) {
    target.textContent = 'Bot Telegram belum diatur. Isi token bot dan chat ID di bawah ini.';
  } else if (chatValid) {
    target.replaceChildren(telegramTargetParts(botUsername
      ? ['Bot Telegram siap — ', { text: `@${botUsername}` }, ' · ', { text: `chat ${chatId}` }, '. Backup dikirim ke chat itu.']
      : ['Bot Telegram siap — backup dikirim ke ', { text: `chat ${chatId}` }, '. Pastikan kamu sudah /start bot-nya.']));
  } else {
    target.replaceChildren(telegramTargetParts(botUsername
      ? ['Token tersimpan (', { text: `@${botUsername}` }, '), tapi chat belum valid — periksa chat ID dan pastikan bot sudah di-/start.']
      : ['Token tersimpan, tapi chat belum valid — periksa chat ID dan pastikan bot sudah di-/start.']));
  }
  if (button) button.disabled = !(configured && chatValid);
}

function setTelegramTokenHintVisible(visible) {
  const hint = document.querySelector('#admin-backup-telegram-token-hint');
  if (hint) hint.hidden = !visible;
}

async function loadAdminBackupTelegramStatus() {
  const target = document.querySelector('#admin-backup-telegram-target');
  const button = document.querySelector('#admin-backup-telegram-send');
  if (!target || currentUser?.role !== 'admin') return;
  try {
    const status = await api('/api/admin/backup/telegram-status');
    renderTelegramConfigStatus(status);
    const chatInput = document.querySelector('#admin-backup-telegram-chatid');
    if (chatInput && !chatInput.value && status.chatIdValue) chatInput.value = status.chatIdValue;
    // chatIdValue hanya dikembalikan bila token tersimpan sama dengan yang
    // efektif, jadi keberadaannya menandai token sudah tersimpan di server.
    telegramTokenStored = Boolean(status.configured && status.chatIdValue);
    setTelegramTokenHintVisible(telegramTokenStored);
    // Pil token mengikuti isi kolom, bukan token tersimpan: kolom token tidak
    // pernah diisi ulang dari server, jadi kolom kosong selalu Belum diperiksa
    // walau token tersimpan sudah valid — kevalidan token tersimpan sudah
    // ditunjukkan baris status dan petunjuk di bawah kolom.
    setTelegramConfigPill('token', 'idle');
    setTelegramConfigPill('chat', status.configured ? (status.chatValid ? 'valid' : 'invalid') : 'idle');
  } catch (error) {
    target.textContent = 'Tidak dapat memeriksa pengaturan bot Telegram.';
    if (button) button.disabled = true;
    if (error.status === 401) showAuth();
  }
}

let telegramConfigSaveTimer = null;
let telegramConfigWired = false;
let telegramTokenStored = false;

function scheduleTelegramConfigSave() {
  const tokenInput = document.querySelector('#admin-backup-telegram-token');
  const chatInput = document.querySelector('#admin-backup-telegram-chatid');
  if (!tokenInput || !chatInput) return;
  if (telegramConfigSaveTimer) clearTimeout(telegramConfigSaveTimer);
  const botToken = tokenInput.value.trim();
  const chatId = chatInput.value.trim();
  if (!chatId) return;
  if (!botToken && !telegramTokenStored) return;
  telegramConfigSaveTimer = setTimeout(() => void saveTelegramConfig(botToken, chatId), 800);
}

async function saveTelegramConfig(botToken, chatId) {
  const saveStatus = document.querySelector('#admin-backup-telegram-save-status');
  setTelegramConfigPill('token', 'checking');
  setTelegramConfigPill('chat', 'checking');
  if (saveStatus) saveStatus.textContent = 'Memeriksa token dan chat ID ke Telegram…';
  try {
    const result = await api('/api/admin/backup/telegram-config', { method: 'PUT', body: JSON.stringify({ botToken, chatId }) });
    renderTelegramConfigStatus(result);
    telegramTokenStored = true;
    setTelegramTokenHintVisible(true);
    // Pil token hanya Valid bila kolom token berisi token yang baru diperiksa;
    // simpan chat saja (kolom token kosong, memakai token tersimpan) membuat
    // pil token kembali Belum diperiksa, bukan Valid.
    setTelegramConfigPill('token', botToken ? 'valid' : 'idle');
    setTelegramConfigPill('chat', result.chatValid ? 'valid' : 'invalid');
    if (saveStatus) {
      saveStatus.textContent = result.chatValid
        ? `Tersimpan otomatis · ${new Date().toLocaleTimeString('id-ID')} — bot @${result.botUsername || 'Telegram'} siap, backup dikirim ke chat itu.`
        : `Tersimpan — ${result.chatError || 'chat belum valid.'}`;
    }
  } catch (error) {
    if (error.status === 400 && error.payload?.tokenValid === false) {
      setTelegramConfigPill('token', 'invalid');
      setTelegramConfigPill('chat', 'idle');
    } else {
      setTelegramConfigPill('token', 'idle');
      setTelegramConfigPill('chat', 'idle');
    }
    if (saveStatus) saveStatus.textContent = error.message || 'Tidak dapat menyimpan pengaturan Telegram.';
    if (error.status === 401) showAuth();
  }
}

function initAdminBackupTelegramConfig() {
  if (telegramConfigWired) return;
  const tokenInput = document.querySelector('#admin-backup-telegram-token');
  const chatInput = document.querySelector('#admin-backup-telegram-chatid');
  if (!tokenInput || !chatInput) return;
  telegramConfigWired = true;
  const fields = [
    { input: tokenInput, which: 'token' },
    { input: chatInput, which: 'chat' },
  ];
  for (const { input, which } of fields) {
    input.addEventListener('input', () => {
      // Hanya pil kolom yang sedang diketik yang kembali ke Belum diperiksa,
      // supaya pil kolom sebelahnya tetap menunjukkan hasil pemeriksaan terakhir.
      setTelegramConfigPill(which, 'idle');
      const saveStatus = document.querySelector('#admin-backup-telegram-save-status');
      if (saveStatus) saveStatus.textContent = 'Mengetik… pengaturan tersimpan otomatis setelah berhenti mengetik.';
      scheduleTelegramConfigSave();
    });
  }
}
document.querySelector('#admin-backup-direct-download')?.addEventListener('click', () => {
  if (currentUser?.role !== 'admin') return;
  setAdminBackupStatus('Mengunduh backup… Jika unduhan tidak mulai dalam beberapa detik, muat ulang halaman dan coba lagi.');
  window.location.href = '/api/admin/backup/download';
});
document.querySelector('#admin-backup-telegram-send')?.addEventListener('click', async (event) => {
  if (currentUser?.role !== 'admin') return;
  const button = event.currentTarget;
  button.disabled = true;
  setAdminBackupStatus('Menyiapkan dan mengirim backup ke Telegram…');
  try {
    const result = await api('/api/admin/backup/telegram', { method: 'POST' });
    setAdminBackupStatus(`Backup terkirim ke Telegram (${backupBytesLabel(result.bytes)}). Cek chat Telegram kamu.`);
  } catch (error) {
    setAdminBackupStatus(error.message, true);
    if (error.status === 401) showAuth();
  } finally {
    button.disabled = false;
    await loadAdminBackupTelegramStatus();
  }
});
document.querySelector('#admin-backup-export-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (currentUser?.role !== 'admin') return;
  const form = event.currentTarget;
  const input = document.querySelector('#admin-backup-export-passphrase');
  const button = form.querySelector('button[type="submit"]');
  const passphrase = input?.value || '';
  if ([...passphrase].length < 12) return setAdminBackupStatus('Gunakan kata sandi backup minimal 12 karakter.', true);
  button.disabled = true;
  setAdminBackupStatus('Menyiapkan dan mengenkripsi data…');
  try {
    const response = await fetch('/api/admin/backup/export', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passphrase }),
    });
    if (!response.ok) {
      let error = {};
      try { error = await response.json(); } catch { /* Use generic fallback. */ }
      if (response.status === 401) showAuth();
      throw new Error(error.error || 'Backup belum dapat dibuat.');
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'readsw-backup.zip';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    input.value = '';
    setAdminBackupStatus('Backup terenkripsi berhasil diunduh. Simpan passphrase terpisah dari file ZIP.');
  } catch (error) {
    setAdminBackupStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
});
document.querySelector('#admin-backup-restore-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (currentUser?.role !== 'admin') return;
  const form = event.currentTarget;
  const fileInput = document.querySelector('#admin-backup-file');
  const passInput = document.querySelector('#admin-backup-restore-passphrase');
  const confirmInput = document.querySelector('#admin-backup-confirm');
  const button = form.querySelector('button[type="submit"]');
  const file = fileInput?.files?.[0];
  const passphrase = passInput?.value || '';
  if (!file || !file.name.toLowerCase().endsWith('.zip')) return setAdminBackupStatus('Pilih file backup ZIP ReadSW.', true);
  if (file.size > 80 * 1024 * 1024) return setAdminBackupStatus('Ukuran ZIP melebihi batas 80 MiB.', true);
  if ([...passphrase].length < 12) return setAdminBackupStatus('Masukkan kata sandi backup yang benar.', true);
  if (!confirmInput?.checked) return setAdminBackupStatus('Centang konfirmasi sebelum menjalankan restore.', true);
  const approved = await showConfirm({ title: 'Restore backup?', message: 'Restore akan mengganti data akun/data sesi saat ini, menghentikan koneksi WhatsApp yang sedang aktif, lalu mencoba menyambungkan sesi dari backup. Bot auto-start dapat mulai berjalan. Lanjutkan hanya jika Anda memahami dampaknya dan memiliki izin.', confirmLabel: 'Restore', danger: true });
  if (!approved) return;
  button.disabled = true;
  setAdminBackupStatus('Memvalidasi ZIP dan membuat restore point sebelum perubahan…');
  try {
    const response = await fetch('/api/admin/backup/restore', {
      method: 'POST', credentials: 'same-origin', body: file,
      headers: {
        'Content-Type': 'application/zip',
        'X-Backup-Passphrase': encodeURIComponent(passphrase),
        'X-Confirm-Restore': 'yes',
      },
    });
    let result = {};
    try { result = await response.json(); } catch { /* Use a safe fallback. */ }
    if (!response.ok) {
      if (response.status === 401) showAuth();
      throw new Error(result.error || 'Restore belum berhasil.');
    }
    inputCleanup();
    setAdminBackupStatus(`Restore selesai untuk ${result.restoredAccounts} akun. Sesi WA tersambung ulang: ${result.resumedWhatsAppSessions}; peringatan: ${result.reconnectWarnings}. Restore point otomatis tersimpan.`);
    await loadAdminBackupSnapshots();
    window.setTimeout(() => window.location.reload(), 1200);
  } catch (error) {
    setAdminBackupStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
  function inputCleanup() {
    if (fileInput) fileInput.value = '';
    if (passInput) passInput.value = '';
    if (confirmInput) confirmInput.checked = false;
  }
});
const adminBanReasons = new Map();
const adminDeleteReasons = new Map();
adminUsersList?.addEventListener('input', (event) => {
  const field = event.target.closest('[data-admin-ban-reason], [data-admin-delete-reason]');
  const userId = field?.closest('.member-account-item')?.querySelector('[data-member-toggle]')?.dataset.userId;
  if (!field || !userId) return;
  if (field.hasAttribute('data-admin-ban-reason')) adminBanReasons.set(userId, field.value);
  else adminDeleteReasons.set(userId, field.value);
});
adminUsersList?.addEventListener('click', async (event) => {
  const actionButton = event.target.closest('[data-admin-action]');
  if (actionButton && adminUsersList.contains(actionButton)) {
    const action = actionButton.dataset.adminAction;
    const userId = actionButton.dataset.userId;
    const article = actionButton.closest('.member-account-item');
    const username = article?.querySelector('[data-member-toggle]')?.dataset.username || 'member';
    const confirmations = {
      'bot-start': { title: `Start bot @${username}?`, message: 'Bot memakai pengaturan tersimpan dan dapat membaca status serta mengirim reaksi bila mode itu aktif. Lanjut hanya jika kamu berwenang.', confirmLabel: 'Start bot' },
      'bot-restart': { title: `Restart bot @${username}?`, message: 'Bot berjalan kembali dengan pengaturan tersimpan. Lanjut hanya jika kamu berwenang.', confirmLabel: 'Restart bot' },
      'bot-stop': { title: `Matikan bot @${username}?`, message: 'Koneksi WhatsApp tetap tertaut. Lanjut hanya jika kamu berwenang.', confirmLabel: 'Matikan bot', danger: true },
      ban: { title: `Blokir @${username}?`, message: 'Sesi panel dicabut, bot/Online 24 Jam dihentikan, pairing yang belum selesai dibatalkan, dan tautan WA aktif tidak dihapus.', confirmLabel: 'Blokir', danger: true },
      unban: { title: `Buka blokir @${username}?`, message: 'Agar pemilik dapat login kembali.', confirmLabel: 'Buka blokir' },
    };
    if (action === 'member-delete') {
      if (actionButton.dataset.armed !== 'true') {
        actionButton.dataset.armed = 'true';
        actionButton.textContent = 'Klik lagi untuk menghapus permanen';
        return;
      }
      delete actionButton.dataset.armed;
      actionButton.textContent = 'Hapus akun permanen';
      if (!(await showConfirm({ title: `Hapus akun @${username} permanen?`, message: 'Semua data akun di DATA_AKUN, sesi panel, dan riwayat login ikut terhapus dan tidak dapat dikembalikan.', confirmLabel: 'Hapus permanen', danger: true }))) return;
      const actionButtons = [...(article?.querySelectorAll('[data-admin-action]') || [])];
      actionButtons.forEach((button) => { button.disabled = true; });
      try {
        const result = await api('/api/admin/users/delete', {
          method: 'POST',
          body: JSON.stringify({ userId, confirm: true, reason: article?.querySelector('[data-admin-delete-reason]')?.value || '' }),
        });
        adminDeleteReasons.delete(userId);
        if (expandedAdminUserId === userId) expandedAdminUserId = null;
        showToast(result.warning || `Akun @${username} dihapus permanen.`);
        await loadAdminUsers();
      } catch (error) {
        if (error.status === 401) showAuth();
        else showToast(error.message);
        actionButtons.forEach((button) => { button.disabled = false; });
      }
      return;
    }
    if (!(await showConfirm(confirmations[action] || { title: 'Lanjutkan tindakan admin ini?', message: 'Tindakan ini akan langsung dijalankan.', confirmLabel: 'Lanjutkan' }))) return;
    const actionButtons = [...(article?.querySelectorAll('[data-admin-action]') || [])];
    actionButtons.forEach((button) => { button.disabled = true; });
    try {
      if (action.startsWith('bot-')) {
        const botAction = action.slice('bot-'.length);
        const result = await api('/api/admin/users/bot', {
          method: 'POST',
          body: JSON.stringify({ userId, action: botAction, confirmActivity: botAction !== 'stop' }),
        });
        showToast(`Kontrol bot ${botAction} berhasil. Worker: ${result.workerStatus === 'running' ? 'berjalan' : 'berhenti'}.`);
      } else {
        const result = await api('/api/admin/users/ban', {
          method: 'POST',
          body: JSON.stringify({
            userId,
            action,
            confirm: action === 'ban',
            reason: article?.querySelector('[data-admin-ban-reason]')?.value || '',
          }),
        });
        adminBanReasons.delete(userId);
        showToast(result.warning || (result.banned ? 'Akun member diblokir dan sesi panel dicabut.' : 'Blokir akun member dibuka.'));
      }
      await loadAdminUsers();
    } catch (error) {
      if (error.status === 401) showAuth();
      else showToast(error.message);
      actionButtons.forEach((button) => { button.disabled = false; });
    }
    return;
  }
  const trigger = event.target.closest('[data-member-toggle]');
  if (!trigger || !adminUsersList.contains(trigger)) return;
  const shouldOpen = trigger.getAttribute('aria-expanded') !== 'true';
  expandedAdminUserId = shouldOpen ? trigger.dataset.userId : null;
  adminUsersList.querySelectorAll('.member-account-item').forEach((item) => {
    const button = item.querySelector('[data-member-toggle]');
    const panel = item.querySelector('.member-account-details');
    const isOpen = Boolean(shouldOpen && button === trigger);
    button?.setAttribute('aria-expanded', String(isOpen));
    button?.setAttribute('aria-label', `${isOpen ? 'Tutup' : 'Lihat'} detail akun @${button?.dataset.username || ''}`);
    const label = button?.querySelector('.member-account-toggle-label');
    if (label) label.textContent = isOpen ? 'Tutup detail' : 'Lihat detail';
    if (panel) panel.hidden = !isOpen;
    item.classList.toggle('is-open', isOpen);
  });
});

const MEMBER_ICON_PATHS = {
  crown: ['M3 8.5 6.5 12 12 6.5 17.5 12 21 8.5 19.4 18H4.6L3 8.5Z', 'M5 20.5h14'],
  user: ['M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z', 'M5 20.5c.8-3.2 3.6-5 7-5s6.2 1.8 7 5'],
  mail: ['M3.5 6h17v12h-17z', 'm4 7 8 6 8-6'],
  shield: ['M12 3.5 19 6v5.2c0 4.2-2.7 7.1-7 9.3-4.3-2.2-7-5.1-7-9.3V6z', 'm8.7 12.1 2.1 2.1 4.5-4.6'],
  activity: ['M3 12h4l2-5 4 10 2-5h6'],
  whatsapp: ['M5 19.2 6.1 16A7.6 7.6 0 1 1 9 18.6z', 'M9.1 9.1c.4 2 1.8 3.4 3.8 3.8l1.3-1 2 .9c-.2 1.2-1.2 2-2.4 1.9-3.5-.5-6.2-3.2-6.7-6.7-.1-1.2.7-2.2 1.9-2.4l.9 2z'],
  phone: ['M7 3.5h10v17H7z', 'M10 17.5h4'],
  bot: ['M8 8h8a4 4 0 0 1 4 4v4a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-4a4 4 0 0 1 4-4Z', 'M12 4v4', 'M10 13h.01', 'M14 13h.01', 'M9 16h6'],
  clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 7v5l3.5 2'],
  calendar: ['M4 5.5h16v15H4z', 'M8 3.5v4', 'M16 3.5v4', 'M4 9.5h16', 'M8 13h2', 'M14 13h2', 'M8 16.5h2'],
  eye: ['M2.8 12s3.2-5 9.2-5 9.2 5 9.2 5-3.2 5-9.2 5-9.2-5-9.2-5Z', 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z'],
  heart: ['M20.2 8.8c0 4.1-8.2 9.1-8.2 9.1s-8.2-5-8.2-9.1a4.1 4.1 0 0 1 8.2-1.1 4.1 4.1 0 0 1 8.2 1.1Z'],
  spark: ['m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z', 'm19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z'],
};

function createMemberIcon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'member-detail-icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const d of MEMBER_ICON_PATHS[name] || MEMBER_ICON_PATHS.activity) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.7');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
  }
  return svg;
}

// Urutan daftar akun mengikuti runtime bot: yang baru jalan atau baru restart (runtime tersingkat) di atas, runtime terlama di bawah, dan akun yang botnya tidak berjalan di paling bawah.
function sortAdminUsersByRuntime(users) {
  const startedAtOf = (user) => {
    const timestamp = Number(user?.workerStartedAt);
    return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null;
  };
  return [...users].sort((a, b) => {
    const aRunning = a?.workerStatus === 'running' && startedAtOf(a) !== null;
    const bRunning = b?.workerStatus === 'running' && startedAtOf(b) !== null;
    if (aRunning !== bRunning) return aRunning ? -1 : 1;
    if (aRunning && bRunning) return startedAtOf(b) - startedAtOf(a);
    return 0;
  });
}

// Label status WhatsApp dipakai kartu akun di halaman Member dan di halaman Kontrol Bot.
const pairingLabels = {
  linked: 'Tersambung', disconnected: 'Terputus', reconnecting: 'Menyambung', stopped: 'Dihentikan',
  awaiting_code: 'Menunggu pairing', connecting: 'Menyiapkan pairing', linking: 'Menyelesaikan tautan', failed: 'Gagal',
  tersimpan: 'Sesi tersimpan',
};

async function loadAdminUsers() {
  const section = document.querySelector('#admin');
  try {
    const isAdmin = currentUser?.role === 'admin';
    const result = await api(isAdmin ? '/api/admin/users' : '/api/members');
    const users = Array.isArray(result.users) ? result.users : [];
    // Badge Member ikut diperbarui realtime dari daftar yang sama (tiap
    // 15 detik), tanpa memajukan penanda: penanda hanya maju saat halaman
    // Member dibuka dengan sengaja, jadi angka badge tetap akurat selama
    // daftar ini dilihat.
    if (memberListSeenLoaded) renderMemberBadge(countNewMembers(users, memberListSeen));
    adminUsersList.replaceChildren();
    if (!users.some((user) => String(user.id || user.username) === expandedAdminUserId)) expandedAdminUserId = null;
    if (!users.length) {
      const empty = document.createElement('p');
      empty.className = 'member-list-empty';
      empty.textContent = 'Belum ada akun member.';
      adminUsersList.append(empty);
    }

    const groups = [
      { key: 'admin', title: 'Admin', users: sortAdminUsersByRuntime(users.filter((user) => user.role === 'admin')) },
      { key: 'member', title: 'Member', users: sortAdminUsersByRuntime(users.filter((user) => user.role !== 'admin')) },
    ];
    for (const group of groups) {
      if (!group.users.length) continue;
      const groupSection = document.createElement('section');
      groupSection.className = 'member-account-group';
      groupSection.setAttribute('aria-label', `${group.title}, ${group.users.length} akun`);
      const groupHeading = document.createElement('div');
      groupHeading.className = 'member-account-group-heading';
      const groupTitle = document.createElement('h3');
      groupTitle.textContent = group.title;
      const groupCount = document.createElement('span');
      groupCount.textContent = `${group.users.length} akun`;
      groupHeading.append(groupTitle, groupCount);
      groupSection.append(groupHeading);

      for (const [index, user] of group.users.entries()) {
        const userId = String(user.id || user.username || `${group.key}-${index}`);
        const username = String(user.username || 'akun');
        const displayName = String(user.displayName || username);
        const detailId = `member-account-detail-${encodeURIComponent(userId)}`;
        const isOpen = userId === expandedAdminUserId;
        const pairingStatus = pairingLabels[user.whatsappStatus] || 'Belum tertaut';
        const roleLabel = user.isMainAdmin ? 'Admin Utama' : user.role === 'admin' ? 'Admin' : 'Member';
        const article = document.createElement('article');
        article.className = `member-account-item${isOpen ? ' is-open' : ''}${user.isMainAdmin ? ' is-main-admin' : ''}${!user.isMainAdmin && user.role === 'admin' ? ' is-admin' : ''}`;
        // Data filter Member: peran, status bot, dan status WhatsApp dibaca dari field yang sama dengan chip status di atas, supaya hitungan pil selalu sama dengan yang terlihat di kartu.
        article.dataset.memberRole = user.role === 'admin' ? 'admin' : 'member';
        article.dataset.memberBot = user.workerStatus === 'running' ? 'running' : 'stopped';
        article.dataset.memberWa = user.whatsappStatus === 'linked' ? 'linked' : 'unlinked';
        article.dataset.memberSearch = [username, displayName, user.email || ''].join(' ').toLowerCase();

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'member-account-toggle';
        toggle.dataset.memberToggle = 'true';
        toggle.dataset.userId = userId;
        toggle.dataset.username = username;
        toggle.setAttribute('aria-expanded', String(isOpen));
        toggle.setAttribute('aria-controls', detailId);
        toggle.setAttribute('aria-label', `${isOpen ? 'Tutup' : 'Lihat'} detail akun @${username}`);

        const topRow = document.createElement('span');
        topRow.className = 'member-account-top-row';
        const identity = document.createElement('span');
        identity.className = 'member-account-identity';
        const avatarImage = document.createElement('img');
        avatarImage.className = 'member-account-avatar';
        avatarImage.width = 44;
        avatarImage.height = 44;
        avatarImage.loading = 'lazy';
        avatarImage.decoding = 'async';
        avatarImage.alt = `Avatar ${roleLabel} ${displayName}`;
        const selectedAvatar = String(user.avatar || 'avatar-01');
        if (selectedAvatar === 'uploaded') {
          const version = encodeURIComponent(user.avatarUpdatedAt || '');
          avatarImage.src = `/api/admin/user-avatar?userId=${encodeURIComponent(userId)}&v=${version}`;
        } else {
          avatarImage.src = avatarPresetSrc(selectedAvatar);
        }
        avatarImage.addEventListener('error', () => { avatarImage.src = '/avatars/avatar-01.webp'; }, { once: true });
        const avatarWrap = document.createElement('span');
        avatarWrap.className = 'member-account-avatar-wrap';
        avatarWrap.append(avatarImage);
        // Titik online ala Facebook di sudut avatar: hijau bila pemilik akun
        // sedang membuka panel, tidak ada bila tidak aktif.
        if (user.panelActive) {
          const onlineDot = document.createElement('span');
          onlineDot.className = 'member-account-online-dot';
          onlineDot.title = 'Online';
          avatarWrap.append(onlineDot);
        }
        const identityText = document.createElement('span');
        identityText.className = 'member-account-identity-text';
        const name = document.createElement('strong');
        name.textContent = displayName;
        const handle = document.createElement('small');
        handle.textContent = `@${username}`;
        identityText.append(name, handle);
        identity.append(avatarWrap, identityText);
        // Ketuk foto/nama: popup Chat Private (+ tombol role khusus Admin
        // Utama). "Lihat detail" dan sisa baris tetap membuka detail.
        attachUserPopup(avatarWrap, user);
        attachUserPopup(identityText, user);
        const control = document.createElement('span');
        control.className = 'member-account-control';
        const controlLabel = document.createElement('span');
        controlLabel.className = 'member-account-toggle-label';
        controlLabel.textContent = isOpen ? 'Tutup detail' : 'Lihat detail';
        const chevron = document.createElement('span');
        chevron.className = 'member-account-chevron';
        chevron.setAttribute('aria-hidden', 'true');
        chevron.textContent = '⌄';
        control.append(controlLabel, chevron);
        topRow.append(identity, control);

        const statusRow = document.createElement('span');
        statusRow.className = 'member-account-statuses';
        const chips = [
          { text: roleLabel, icon: user.isMainAdmin ? 'crown' : null, className: `member-account-chip is-role${user.role === 'admin' ? ' is-admin' : ''}${user.isMainAdmin ? ' is-main-admin' : ''}`, title: user.isMainAdmin ? 'Admin Utama — akun admin dari config.json (WILYKUN), bukan admin biasa.' : null },
          ...(user.role !== 'admin' && user.banned ? [{ text: 'Diblokir', className: 'member-account-chip is-danger' }] : []),
          { text: user.panelActive ? 'Pemilik · Online' : 'Pemilik · Tidak aktif', className: `member-account-chip ${user.panelActive ? 'is-positive' : 'is-muted'}`, title: 'Status Online memakai heartbeat sesi panel dalam 75 detik terakhir; ini bukan status presence WhatsApp.' },
          { text: `WA · ${pairingStatus}`, className: `member-account-chip ${user.whatsappStatus === 'linked' ? 'is-positive' : user.whatsappStatus === 'failed' ? 'is-warning' : 'is-muted'}` },
          { text: `Bot WhatsApp · ${user.workerStatus === 'running' ? 'Berjalan' : user.workerStatus === 'waiting' ? 'Menunggu' : 'Berhenti'}`, className: `member-account-chip ${user.workerStatus === 'running' ? 'is-positive' : user.workerStatus === 'waiting' ? 'is-warning' : 'is-muted'}` },
          { text: `Mode · ${user.featureStats?.modeLabel || 'Mode belum dipilih'}`, className: `member-account-chip ${user.featureStats?.modeLabel && user.featureStats.modeLabel !== 'Mode belum dipilih' ? 'is-positive' : 'is-muted'}` },
          { runtime: true, className: `member-account-chip ${user.workerStatus === 'running' ? 'is-positive' : 'is-muted'}` },
        ];
        chips.forEach((chipInfo) => {
          const chip = document.createElement('span');
          chip.className = chipInfo.className;
          if (chipInfo.runtime) {
            if (user.workerStatus === 'running') {
              chip.dataset.workerRuntime = String(user.workerStartedAt || '');
              chip.dataset.runtimePrefix = 'Runtime bot';
              chip.textContent = `Runtime bot · ${formatWorkerRuntime(user.workerStartedAt)}`;
            } else {
              chip.textContent = `Runtime bot · ${user.workerStatus === 'waiting' ? 'menunggu' : 'tidak aktif'}`;
            }
          } else if (chipInfo.icon) {
            chip.append(createMemberIcon(chipInfo.icon), document.createTextNode(chipInfo.text));
          } else {
            chip.textContent = chipInfo.text;
          }
          if (chipInfo.title) chip.title = chipInfo.title;
          statusRow.append(chip);
        });
        toggle.append(topRow, statusRow);

        const details = document.createElement('div');
        details.id = detailId;
        details.className = 'member-account-details';
        details.hidden = !isOpen;
        const detailGrid = document.createElement('dl');
        detailGrid.className = 'member-detail-grid';
        // Email hanya tampil untuk admin dan untuk pemilik akun itu sendiri;
        // member lain hanya melihat username, email orang lain disembunyikan.
        const canSeeEmail = currentUser?.role === 'admin' || String(user.id) === String(currentUser?.id);
        const detailsData = [
          ...(canSeeEmail ? [{ label: 'Email', value: user.email || '—', icon: 'mail' }] : []),
          { label: 'Status akun', value: user.isMainAdmin ? 'Admin Utama' : user.role === 'admin' ? 'Administrator' : user.banned ? 'Diblokir oleh admin' : user.verified ? 'Terverifikasi' : 'Belum verifikasi', icon: 'shield' },
          { label: 'Aktivitas panel', value: user.panelActive ? 'Online' : 'Tidak aktif', icon: 'activity', note: formatPanelActivityNote(user) },
          { label: 'WhatsApp', value: pairingStatus, icon: 'whatsapp' },
          { label: 'Nomor tersamarkan', value: user.whatsappNumberMasked || 'Belum aktif', icon: 'phone' },
          { label: 'Bot WhatsApp', value: user.workerStatus === 'running' ? 'Berjalan' : user.workerStatus === 'waiting' ? 'Menunggu' : 'Berhenti', icon: 'bot' },
          { label: 'Runtime bot', value: user.workerStatus === 'running' ? formatWorkerRuntime(user.workerStartedAt) : 'Belum aktif', icon: 'clock' },
          { label: user.lastSeenSource === 'login' ? 'Login terakhir' : 'Terakhir terlihat', value: prettyDateTime(user.lastSeen), icon: 'clock' },
          { label: 'Bergabung', value: prettyDate(user.createdAt), icon: 'calendar' },
        ];
        const featureStats = user.featureStats || {};
        const storyReadCount = Math.max(0, Number(featureStats.storyReadCount) || 0);
        const reactionCount = Math.max(0, Number(featureStats.reactionCount) || 0);
        detailsData.forEach((detailInfo) => {
          const item = document.createElement('div');
          item.className = 'member-detail-item';
          const term = document.createElement('dt');
          term.append(createMemberIcon(detailInfo.icon), document.createTextNode(detailInfo.label));
          const description = document.createElement('dd');
          if (detailInfo.note) {
            const value = document.createElement('span');
            value.textContent = detailInfo.value;
            const note = document.createElement('small');
            note.className = 'member-detail-note';
            note.textContent = detailInfo.note;
            description.append(value, note);
          } else {
            description.textContent = detailInfo.value;
          }
          if (detailInfo.label === 'Runtime bot') {
            description.dataset.workerRuntime = user.workerStatus === 'running' ? String(user.workerStartedAt || '') : '';
            description.classList.add('member-worker-runtime');
          }
          item.append(term, description);
          detailGrid.append(item);
        });
        details.append(detailGrid);
        const featureFlags = featureStats.features || {};
        const featureSection = document.createElement('section');
        featureSection.className = 'member-feature-section';
        const featureHeading = document.createElement('h4');
        featureHeading.className = 'member-feature-heading';
        featureHeading.textContent = 'Fitur akun';
        const featureGrid = document.createElement('div');
        featureGrid.className = 'member-feature-grid';
        const workerRunning = user.workerStatus === 'running';
        const featureItems = [
          { name: 'ReadSW', icon: 'eye', enabled: featureFlags.readSW === true, detail: 'Menandai story sebagai dilihat.' },
          { name: 'ReactionSW', icon: 'heart', enabled: featureFlags.reactionSW === true, detail: 'Mengirim reaksi sesuai preferensi tersimpan.' },
          { name: 'Online 24 Jam', icon: 'spark', enabled: featureFlags.online24 === true, detail: 'Preferensi presence; bukan jaminan uptime 24/7.' },
        ];
        featureItems.forEach((feature) => {
          const card = document.createElement('article');
          card.className = `member-feature-card${feature.enabled ? ' is-enabled' : ''}`;
          const icon = document.createElement('span');
          icon.className = 'member-feature-icon';
          icon.append(createMemberIcon(feature.icon));
          const copy = document.createElement('span');
          copy.className = 'member-feature-copy';
          const name = document.createElement('strong');
          name.textContent = feature.name;
          const state = document.createElement('small');
          state.className = 'member-feature-state';
          state.textContent = feature.enabled
            ? feature.name === 'Online 24 Jam' ? 'Preferensi aktif' : workerRunning ? 'Berjalan' : 'Tersimpan'
            : 'Nonaktif';
          const note = document.createElement('small');
          note.className = 'member-feature-note';
          note.textContent = feature.detail;
          copy.append(name, state, note);
          card.append(icon, copy);
          featureGrid.append(card);
        });
        featureSection.append(featureHeading, featureGrid);
        const statsGrid = document.createElement('div');
        statsGrid.className = 'member-story-stats';
        [
          { label: 'Story dilihat', value: storyReadCount, icon: 'eye' },
          { label: 'Reaksi tercatat', value: reactionCount, icon: 'heart' },
        ].forEach((stat) => {
          const card = document.createElement('div');
          card.className = 'member-story-stat';
          const icon = document.createElement('span');
          icon.className = 'member-stat-icon';
          icon.append(createMemberIcon(stat.icon));
          const copy = document.createElement('span');
          copy.className = 'member-stat-copy';
          const label = document.createElement('small');
          label.textContent = stat.label;
          const value = document.createElement('strong');
          value.textContent = Math.max(0, Number(stat.value) || 0).toLocaleString('id-ID');
          copy.append(label, value);
          card.append(icon, copy);
          statsGrid.append(card);
        });
        details.append(featureSection, statsGrid);
        // Admin biasa hanya bisa mengelola member; Admin Utama juga bisa
        // mengelola admin biasa (blokir/hapus/kelola bot). Admin Utama sendiri
        // tidak bisa dikelola siapa pun (dijaga server).
        const canManageTarget = currentUser?.role === 'admin'
          && (user.role !== 'admin' || (currentUser.isMainAdmin === true && user.isMainAdmin !== true));
        if (canManageTarget) {
          const adminPanel = document.createElement('section');
          adminPanel.className = 'member-admin-panel';
          const heading = document.createElement('div');
          heading.className = 'member-admin-heading';
          const title = document.createElement('strong');
          title.textContent = 'Kontrol admin · pemantauan';
          const accountState = document.createElement('span');
          accountState.className = `member-admin-status${user.banned ? ' is-banned' : ''}`;
          accountState.textContent = user.banned ? 'Akun diblokir' : 'Akun aktif';
          heading.append(title, accountState);
          const note = document.createElement('p');
          note.className = 'member-admin-note';
          note.textContent = 'Admin dapat memantau dan mengelola bot, tetapi tidak masuk sebagai member. Pemilik akun menautkan WhatsApp sendiri.';
          const botActions = document.createElement('div');
          botActions.className = 'member-admin-actions';
          const addAdminButton = (label, action, disabled = false, variant = '') => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `button member-admin-button ${variant}`.trim();
            button.dataset.adminAction = action;
            button.dataset.userId = userId;
            button.textContent = label;
            button.disabled = disabled;
            botActions.append(button);
          };
          const linked = user.whatsappStatus === 'linked';
          addAdminButton('Start bot', 'bot-start', user.banned || !linked, 'button-primary');
          addAdminButton('Restart bot', 'bot-restart', user.banned || !linked, 'button-secondary');
          const hasWorker = user.workerStatus === 'running' || user.workerStatus === 'waiting' || user.botAutoStart === true || user.hasBotProfile === true;
          addAdminButton('Matikan bot', 'bot-stop', !hasWorker, 'button-secondary');
          const controlsNote = document.createElement('small');
          controlsNote.className = 'member-admin-hint';
          controlsNote.textContent = linked ? 'Start/restart memakai konfigurasi member. Tidak ada pairing atau akses isi pesan dari halaman ini.' : 'Start/restart tersedia setelah member menautkan WhatsApp dari akunnya sendiri.';
          const stateNote = document.createElement('p');
          stateNote.className = `member-admin-account-state${user.banned ? ' is-banned' : ''}`;
          stateNote.textContent = user.banned
            ? `Diblokir${user.bannedAt ? ` sejak ${prettyDateTime(user.bannedAt)}` : ''}${user.banReason ? ` · alasan: ${user.banReason}` : ''}. Bot/Online 24 Jam dimatikan; tautan WhatsApp tidak dihapus.`
            : 'Akun aktif. Admin tidak melihat kata sandi, kode pairing, atau isi percakapan.';
          adminPanel.append(heading, note, botActions, controlsNote, stateNote);
          if (user.banned) {
            const accountActions = document.createElement('div');
            accountActions.className = 'member-admin-actions member-admin-account-actions';
            const unbanButton = document.createElement('button');
            unbanButton.type = 'button';
            unbanButton.className = 'button member-admin-button button-primary';
            unbanButton.dataset.adminAction = 'unban';
            unbanButton.dataset.userId = userId;
            unbanButton.textContent = 'Buka blokir akun';
            accountActions.append(unbanButton);
            adminPanel.append(accountActions);
          } else {
            const reasonLabel = document.createElement('label');
            reasonLabel.className = 'member-admin-reason-label';
            const reasonCaption = document.createElement('span');
            reasonCaption.textContent = 'Alasan blokir (opsional, maksimal 240 karakter)';
            const reasonInput = document.createElement('textarea');
            reasonInput.dataset.adminBanReason = 'true';
            reasonInput.maxLength = 240;
            reasonInput.rows = 2;
            reasonInput.placeholder = 'Contoh: pelanggaran aturan penggunaan';
            reasonInput.value = adminBanReasons.get(userId) || '';
            reasonLabel.append(reasonCaption, reasonInput);
            const accountActions = document.createElement('div');
            accountActions.className = 'member-admin-actions member-admin-account-actions';
            const banButton = document.createElement('button');
            banButton.type = 'button';
            banButton.className = 'button member-admin-button button-danger';
            banButton.dataset.adminAction = 'ban';
            banButton.dataset.userId = userId;
            banButton.textContent = 'Blokir akun';
            accountActions.append(banButton);
            adminPanel.append(reasonLabel, accountActions);
          }
          const deleteSection = document.createElement('div');
          deleteSection.className = 'member-admin-delete';
          const deleteReasonLabel = document.createElement('label');
          deleteReasonLabel.className = 'member-admin-reason-label';
          const deleteReasonCaption = document.createElement('span');
          deleteReasonCaption.textContent = 'Alasan hapus akun (opsional, maksimal 240 karakter)';
          const deleteReasonInput = document.createElement('textarea');
          deleteReasonInput.dataset.adminDeleteReason = 'true';
          deleteReasonInput.maxLength = 240;
          deleteReasonInput.rows = 2;
          deleteReasonInput.placeholder = 'Contoh: akun tidak aktif';
          deleteReasonInput.value = adminDeleteReasons.get(userId) || '';
          deleteReasonLabel.append(deleteReasonCaption, deleteReasonInput);
          const deleteActions = document.createElement('div');
          deleteActions.className = 'member-admin-actions';
          const deleteButton = document.createElement('button');
          deleteButton.type = 'button';
          deleteButton.className = 'button member-admin-button button-danger';
          deleteButton.dataset.adminAction = 'member-delete';
          deleteButton.dataset.userId = userId;
          deleteButton.textContent = 'Hapus akun permanen';
          deleteActions.append(deleteButton);
          deleteSection.append(deleteReasonLabel, deleteActions);
          adminPanel.append(deleteSection);
          details.append(adminPanel);
        }
        article.append(toggle, details);
        groupSection.append(article);
      }
      adminUsersList.append(groupSection);
    }
    updateMemberFilterCounts();
    applyMemberFilter();
    const visible = Boolean(currentUser);
    section.classList.toggle('hidden', !visible);
    document.querySelector('#admin-nav').classList.toggle('hidden', !visible);
    document.querySelector('#admin-title').textContent = isAdmin ? 'Pemantauan akun member' : 'Daftar member';
    document.querySelector('#admin-description').textContent = isAdmin
      ? 'Status akun diperbarui tiap 15 detik dan runtime bot tiap detik. “Panel aktif” berarti akun masih membuka web dalam 75 detik terakhir; status panel ini berbeda dari status WhatsApp dan bot.'
      : 'Daftar ini hanya untuk melihat identitas dasar akun. Member tidak dapat mengontrol, mengedit, memasangkan WhatsApp, atau membuka data akun member lain.';
    // Halaman Backup (menu + seksi) hanya untuk admin; menunya tetap terlihat tapi terkunci untuk member, isi halamannya disembunyikan total.
    const backupNav = document.querySelector('#backup-nav');
    backupNav?.classList.remove('hidden');
    backupNav?.classList.toggle('nav-item-locked', !isAdmin);
    backupNav?.setAttribute('aria-disabled', String(!isAdmin));
    document.querySelector('#backup')?.classList.toggle('hidden', !isAdmin);
    // Halaman DATA_AKUN diperlakukan sama seperti Backup: menunya tetap terlihat tapi terkunci untuk member, isi halamannya disembunyikan total.
    const dataAkunNav = document.querySelector('#data-akun-nav');
    dataAkunNav?.classList.remove('hidden');
    dataAkunNav?.classList.toggle('nav-item-locked', !isAdmin);
    dataAkunNav?.setAttribute('aria-disabled', String(!isAdmin));
    document.querySelector('#data-akun')?.classList.toggle('hidden', !isAdmin);
    // Halaman Kontrol Bot diperlakukan sama seperti Backup: menunya tetap terlihat tapi terkunci untuk member, isi halamannya disembunyikan total.
    const botControlNav = document.querySelector('#botcontrol-nav');
    botControlNav?.classList.remove('hidden');
    botControlNav?.classList.toggle('nav-item-locked', !isAdmin);
    botControlNav?.setAttribute('aria-disabled', String(!isAdmin));
    document.querySelector('#botcontrol')?.classList.toggle('hidden', !isAdmin);
    document.querySelector('#admin-updated').textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date())} WIB`;
    ensureWorkerRuntimeTicker();
  } catch (error) {
    if (error.status === 403) {
      section.classList.add('hidden');
      document.querySelector('#admin-nav').classList.add('hidden');
    }
  }
}

// Filter + pencarian Member ala Log Bot: pil kategori berangka dan kotak pencarian di atas daftar, dengan hitungan yang dihitung ulang dari akun yang sedang tampil setiap kali daftar me-refresh (15 detik) dan filter yang sedang aktif tetap dipertahankan.
let memberFilter = 'all';
let memberQuery = '';
function memberFilterCounts() {
  const counts = { all: 0, admin: 0, member: 0, running: 0, linked: 0, inactive: 0 };
  document.querySelectorAll('#admin-users .member-account-item').forEach((article) => {
    counts.all += 1;
    if (article.dataset.memberRole === 'admin') counts.admin += 1;
    if (article.dataset.memberRole === 'member') counts.member += 1;
    if (article.dataset.memberBot === 'running') counts.running += 1;
    if (article.dataset.memberWa === 'linked') counts.linked += 1;
    if (article.dataset.memberBot !== 'running' && article.dataset.memberWa !== 'linked') counts.inactive += 1;
  });
  return counts;
}
function updateMemberFilterCounts() {
  const counts = memberFilterCounts();
  document.querySelectorAll('[data-member-filters] [data-filter-count]').forEach((countEl) => {
    const key = countEl.dataset.filterCount;
    if (Object.hasOwn(counts, key)) countEl.textContent = String(counts[key]);
  });
}
function memberArticleMatches(article) {
  if (memberFilter === 'admin' && article.dataset.memberRole !== 'admin') return false;
  if (memberFilter === 'member' && article.dataset.memberRole !== 'member') return false;
  if (memberFilter === 'running' && article.dataset.memberBot !== 'running') return false;
  if (memberFilter === 'linked' && article.dataset.memberWa !== 'linked') return false;
  if (memberFilter === 'inactive' && (article.dataset.memberBot === 'running' || article.dataset.memberWa === 'linked')) return false;
  if (!memberQuery) return true;
  return (article.dataset.memberSearch || '').includes(memberQuery);
}
function applyMemberFilter() {
  const articles = [...document.querySelectorAll('#admin-users .member-account-item')];
  let visible = 0;
  articles.forEach((article) => {
    const match = memberArticleMatches(article);
    article.classList.toggle('is-filtered-out', !match);
    if (match) visible += 1;
  });
  document.querySelectorAll('#admin-users .member-account-group').forEach((group) => {
    const hasVisible = [...group.querySelectorAll('.member-account-item')].some((article) => !article.classList.contains('is-filtered-out'));
    group.toggleAttribute('hidden', !hasVisible);
  });
  document.querySelector('#member-filter-empty')?.toggleAttribute('hidden', !(articles.length > 0 && visible === 0));
}
document.querySelector('#member-search')?.addEventListener('input', (event) => {
  memberQuery = String(event.target.value || '').trim().toLowerCase();
  applyMemberFilter();
});
document.querySelector('[data-member-filters]')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-member-filter]');
  if (!button) return;
  memberFilter = button.dataset.memberFilter;
  document.querySelectorAll('[data-member-filters] .filter-pill').forEach((pill) => {
    const active = pill === button;
    pill.classList.toggle('is-active', active);
    pill.setAttribute('aria-pressed', String(active));
  });
  applyMemberFilter();
});

// Rank Bot: peringkat bot teraktif berdasarkan data tiap akun (DATA_AKUN) —
// story dibaca dan reaksi terkirim dari swstats.json masing-masing akun,
// dibaca server lewat readAccountFeatureStats dan dikirim lewat /api/members
// yang bisa dibuka semua akun yang login (member, Admin Utama, admin biasa).
// Tiga kategori terpisah: Semua (total aktivitas), Read Only (story dibaca),
// ReadSW + ReactionSW (reaksi terkirim). Urutan selalu terbanyak di atas.
let rankBotUsers = [];
let rankBotFilter = 'all';
let rankBotQuery = '';
let rankBotTimer = null;
const rankBotList = document.querySelector('#rankbot-users');
function rankCategoryOf(user) {
  const modeLabel = String(user?.featureStats?.modeLabel || '');
  if (modeLabel.startsWith('ReadSW + ReactionSW')) return 'readsw';
  if (modeLabel.startsWith('ReadSW')) return 'readonly';
  return 'none';
}
function rankScoreOf(user, category) {
  const stats = user?.featureStats || {};
  const reads = Math.max(0, Number(stats.storyReadCount) || 0);
  const reactions = Math.max(0, Number(stats.reactionCount) || 0);
  if (category === 'readonly') return reads;
  if (category === 'readsw') return reactions;
  return reads + reactions;
}
function rankLevelFor(count) {
  const value = Math.max(0, Number(count) || 0);
  if (value >= 500) return { label: 'Legenda', className: 'rank-level-legend' };
  if (value >= 200) return { label: 'Master', className: 'rank-level-master' };
  if (value >= 50) return { label: 'Rajin', className: 'rank-level-rajin' };
  if (value >= 1) return { label: 'Aktif', className: 'rank-level-aktif' };
  return { label: 'Pemula', className: 'rank-level-pemula' };
}
function rankModeShortLabel(modeLabel) {
  return String(modeLabel).replace('ReadSW + ReactionSW', 'ReadSW + Reaksi');
}
function sortRankBotUsers(users, category) {
  const inCategory = category === 'all' ? users : users.filter((user) => rankCategoryOf(user) === category);
  return [...inCategory].sort((a, b) => {
    const diff = rankScoreOf(b, category) - rankScoreOf(a, category);
    if (diff !== 0) return diff;
    return String(a.displayName || a.username || '').localeCompare(String(b.displayName || b.username || ''), 'id');
  });
}

// Notifikasi salip Rank Bot: tiap kali peringkat "Semua" dimuat ulang
// (dibuka atau polling 15 detik), urutan baru dibandingkan dengan urutan
// terakhir yang dilihat. Akun A menyalip B bila A dulu di bawah B dan kini
// di atas B — akun yang baru muncul atau hilang tidak dihitung sebagai salip,
// jadi hapus akun tidak memicu kartu palsu. Urutan terakhir disimpan juga di
// localStorage per akun yang login, supaya salip yang terjadi selagi halaman
// ditinggal tetap muncul sebagai kartu begitu Rank Bot dibuka lagi.
let rankOvertakeSnapshot = null;
let rankOvertakeSeen = false;
const rankOvertakeNotified = new Map();
function rankBotOrderUsernames(users) {
  return sortRankBotUsers(users, 'all').map((user) => String(user.username || ''));
}
function findRankBotOvertakes(previousOrder, currentOrder) {
  const previousPosition = new Map(previousOrder.map((username, index) => [username, index + 1]));
  const currentPosition = new Map(currentOrder.map((username, index) => [username, index + 1]));
  const events = [];
  for (const overtaker of currentOrder) {
    const before = previousPosition.get(overtaker);
    const now = currentPosition.get(overtaker);
    if (before === undefined || now === undefined || now >= before) continue;
    for (const overtaken of currentOrder) {
      if (overtaken === overtaker) continue;
      const overtakenBefore = previousPosition.get(overtaken);
      const overtakenNow = currentPosition.get(overtaken);
      if (overtakenBefore === undefined || overtakenNow === undefined) continue;
      if (overtakenBefore < before && overtakenNow > now) {
        events.push({ overtaker, overtaken, newPosition: now, oldPosition: before, overtakenNewPosition: overtakenNow, overtakenOldPosition: overtakenBefore });
      }
    }
  }
  // Yang paling dekat ke puncak dulu, lalu lompatan terbesar.
  events.sort((a, b) => (a.newPosition - b.newPosition) || ((b.oldPosition - b.newPosition) - (a.oldPosition - a.newPosition)));
  return events;
}
function rankBotLastSeenKey() {
  return `rankbot-last-seen:${String(currentUser?.username || 'anon')}`;
}
function readRankBotLastSeenOrder() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(rankBotLastSeenKey()) || 'null');
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : null;
  } catch { return null; }
}
function writeRankBotLastSeenOrder(order) {
  try { window.localStorage.setItem(rankBotLastSeenKey(), JSON.stringify(order)); } catch { /* Urutan terakhir hanya pengingat lokal. */ }
}
function rankOvertakeDisplayName(username) {
  const user = rankBotUsers.find((item) => String(item.username || '') === username);
  return String(user?.displayName || username);
}
// URL avatar Rank Bot: foto unggahan lewat /api/admin/user-avatar, preset
// lewat /avatars. Dipakai baris peringkat dan layar detail salip.
function rankBotAvatarSrc(user) {
  const selectedAvatar = String(user?.avatar || 'avatar-01');
  if (selectedAvatar === 'uploaded') {
    const version = encodeURIComponent(user?.avatarUpdatedAt || '');
    return `/api/admin/user-avatar?userId=${encodeURIComponent(user?.id || '')}&v=${version}`;
  }
  return avatarPresetSrc(selectedAvatar);
}
// Mengisi kedua sisi (yang menyalip + yang kesalip) untuk layar salip:
// avatar, nama, peringkat lama ke baru, dan skor total aktivitas.
// Dipakai layar detail salip dan kartu notifikasi salip, supaya keduanya
// menampilkan data yang sama dan akurat.
function fillRankOvertakeSides(modal, idPrefix, event) {
  const overtaker = rankBotUsers.find((item) => String(item.username || '') === event.overtaker);
  const overtaken = rankBotUsers.find((item) => String(item.username || '') === event.overtaken);
  const fillSide = (prefix, user, username, newPosition, oldPosition) => {
    const avatar = modal.querySelector(`#${idPrefix}-${prefix}-avatar`);
    if (avatar) { avatar.src = rankBotAvatarSrc(user); avatar.alt = `Avatar ${rankOvertakeDisplayName(username)}`; }
    modal.querySelector(`#${idPrefix}-${prefix}-name`).textContent = rankOvertakeDisplayName(username);
    modal.querySelector(`#${idPrefix}-${prefix}-handle`).textContent = `@${username}`;
    modal.querySelector(`#${idPrefix}-${prefix}-rank`).textContent = `#${newPosition}`;
    modal.querySelector(`#${idPrefix}-${prefix}-from`).textContent = `dari #${oldPosition}`;
    // Skor total aktivitas dibaca langsung dari data Rank Bot terbaru saat
    // layar dibuka, jadi angkanya realtime: totalnya skor peringkat yang
    // sama dengan yang menentukan salip, rinciannya story yang dibaca dan
    // reaksi yang diberikan.
    const reads = Math.max(0, Number(user?.featureStats?.storyReadCount) || 0);
    const reactions = Math.max(0, Number(user?.featureStats?.reactionCount) || 0);
    const fmt = (value) => value.toLocaleString('id-ID');
    modal.querySelector(`#${idPrefix}-${prefix}-score`).textContent = fmt(rankScoreOf(user, 'all'));
    modal.querySelector(`#${idPrefix}-${prefix}-reads`).textContent = fmt(reads);
    modal.querySelector(`#${idPrefix}-${prefix}-reactions`).textContent = fmt(reactions);
  };
  fillSide('overtaker', overtaker, event.overtaker, event.newPosition, event.oldPosition);
  fillSide('overtaken', overtaken, event.overtaken, event.overtakenNewPosition, event.overtakenOldPosition ?? (event.overtakenNewPosition - 1));
}
// Layar detail salip: dibuka dari tombol Lihat di kartu notifikasi salip /
// naik peringkat. Menampilkan siapa menyalip siapa, peringkat lama ke baru
// keduanya, skor total aktivitas, dan waktunya — avatar + nama tiap akun,
// rapih di HP.
let rankOvertakeDetailEvent = null;
let rankOvertakeDetailReturnToNotice = false;
function openRankOvertakeDetail(event, isClimb) {
  const modal = document.querySelector('#rank-overtake-detail');
  if (!modal || !event) return;
  rankOvertakeDetailEvent = event;
  const when = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date());
  // Judul ditentukan dari sudut pandang akun yang sedang login saat ini,
  // sama seperti kartu notifikasi (bukan dari penanda isClimb yang disimpan).
  const viewer = String(currentUser?.username || '');
  const viewerIsOvertaker = Boolean(viewer) && event.overtaker === viewer;
  const viewerIsOvertaken = Boolean(viewer) && event.overtaken === viewer;
  modal.querySelector('#rank-overtake-detail-title').textContent = viewerIsOvertaker
    ? 'Kamu menyalip!'
    : viewerIsOvertaken ? 'Kamu tersalip!' : 'Ada yang menyalip!';
  fillRankOvertakeSides(modal, 'rank-overtake-detail', event);
  modal.querySelector('#rank-overtake-detail-when').textContent = `${when} WIB`;
  modal.classList.remove('hidden');
  modal.querySelector('[data-rank-overtake-detail-close]')?.focus();
}
function closeRankOvertakeDetail() {
  document.querySelector('#rank-overtake-detail')?.classList.add('hidden');
  rankOvertakeDetailEvent = null;
  // Detail dibuka dari kartu notifikasi salip: kembali ke antrean notifikasi
  // supaya yang belum ditutup bisa dilihat lagi atau ditutup semua.
  if (rankOvertakeDetailReturnToNotice) {
    rankOvertakeDetailReturnToNotice = false;
    if (rankOvertakeQueue.length) showRankOvertakeNotice();
  }
}
document.querySelector('#rank-overtake-detail')?.addEventListener('click', (event) => {
  if (event.target === event.currentTarget) closeRankOvertakeDetail();
  if (event.target.closest('[data-rank-overtake-detail-close]')) closeRankOvertakeDetail();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !document.querySelector('#rank-overtake-detail')?.classList.contains('hidden')) closeRankOvertakeDetail();
});

// Antrean notifikasi salip: semua salip baru masuk antrean per akun yang
// disimpan di server (DATA_AKUN masing-masing), bukan cuma satu kartu.
// Kartu notifikasi salip punya layar sendiri dengan tombol Sebelumnya /
// Berikutnya / Terbaru dan Tutup semua, jadi notifikasi tidak menumpuk
// dan yang lama tetap bisa dilihat lagi walau halaman dimuat ulang.
let rankOvertakeQueue = [];
let rankOvertakeNoticeIndex = 0;

function rankOvertakeNoticeItem() {
  if (!rankOvertakeQueue.length) return null;
  const index = Math.min(Math.max(0, rankOvertakeNoticeIndex), rankOvertakeQueue.length - 1);
  rankOvertakeNoticeIndex = index;
  return rankOvertakeQueue[index];
}

function formatRankOvertakeWhen(iso) {
  try {
    const when = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(iso));
    return `${when} WIB`;
  } catch { return ''; }
}

function renderRankOvertakeNotice() {
  const modal = document.querySelector('#rank-overtake-notice');
  const item = rankOvertakeNoticeItem();
  if (!modal || !item) return false;
  const { event } = item;
  // Judul dan ikon ditentukan dari sudut pandang akun yang sedang login SAAT
  // INI, bukan dari penanda isClimb yang tersimpan: kalau yang login adalah
  // yang menyalip, judulnya "Kamu menyalip!"; kalau yang login adalah yang
  // disalip, judulnya "Ada yang menyalip di Rank Bot!". Ini mencegah judul
  // tertukar (misalnya "Kamu menyalip!" padahal akun itu yang disalip).
  const viewer = String(currentUser?.username || '');
  const viewerIsOvertaker = Boolean(viewer) && event.overtaker === viewer;
  const viewerIsOvertaken = Boolean(viewer) && event.overtaken === viewer;
  const isTop = viewerIsOvertaker && event.newPosition === 1;
  modal.querySelector('#rank-overtake-notice-icon').textContent = viewerIsOvertaker
    ? (isTop ? '👑' : '🚀')
    : viewerIsOvertaken ? '⬇️' : '🏆';
  modal.querySelector('#rank-overtake-notice-title').textContent = viewerIsOvertaker
    ? (isTop ? 'Kamu nomor 1 di Rank Bot!' : 'Kamu menyalip!')
    : viewerIsOvertaken ? 'Kamu tersalip!' : 'Ada yang menyalip di Rank Bot!';
  modal.querySelector('#rank-overtake-notice-counter').textContent = `${rankOvertakeNoticeIndex + 1} dari ${rankOvertakeQueue.length}`;
  fillRankOvertakeSides(modal, 'rank-overtake-notice', event);
  modal.querySelector('#rank-overtake-notice-when').textContent = formatRankOvertakeWhen(item.createdAt);
  const prev = modal.querySelector('[data-rank-overtake-notice-prev]');
  const next = modal.querySelector('[data-rank-overtake-notice-next]');
  const latest = modal.querySelector('[data-rank-overtake-notice-latest]');
  if (prev) prev.disabled = rankOvertakeNoticeIndex <= 0;
  if (next) next.disabled = rankOvertakeNoticeIndex >= rankOvertakeQueue.length - 1;
  if (latest) latest.disabled = rankOvertakeNoticeIndex >= rankOvertakeQueue.length - 1;
  // Baris navigasi hanya muncul bila ada salip lain yang bisa dilihat
  // (lebih dari satu di antrean); kalau cuma satu, tombolnya tidak berguna
  // dan mengetuknya tidak terjadi apa-apa.
  const nav = modal.querySelector('.rank-overtake-notice-nav');
  if (nav) nav.classList.toggle('hidden', rankOvertakeQueue.length <= 1);
  return true;
}

function showRankOvertakeNotice() {
  const modal = document.querySelector('#rank-overtake-notice');
  if (!modal || !rankOvertakeQueue.length) return;
  renderRankOvertakeNotice();
  modal.classList.remove('hidden');
  modal.querySelector('[data-rank-overtake-notice-view]')?.focus();
}

function hideRankOvertakeNotice() {
  document.querySelector('#rank-overtake-notice')?.classList.add('hidden');
}

async function refreshRankOvertakeQueue() {
  try {
    const response = await fetch('/api/rank-overtakes', { credentials: 'same-origin' });
    if (!response.ok) return;
    const data = await response.json().catch(() => ({}));
    const items = Array.isArray(data?.items) ? data.items : [];
    const wasHidden = document.querySelector('#rank-overtake-notice')?.classList.contains('hidden');
    rankOvertakeQueue = items.map((item) => ({ ...item, event: item }));
    if (!rankOvertakeQueue.length) { hideRankOvertakeNotice(); return; }
    if (wasHidden) {
      // Antrean muncul (misalnya setelah login): mulai dari yang terbaru.
      rankOvertakeNoticeIndex = rankOvertakeQueue.length - 1;
      showRankOvertakeNotice();
    } else {
      renderRankOvertakeNotice();
    }
  } catch { /* Antrean tetap dari memori bila server tidak terjangkau. */ }
}

async function saveRankOvertakesToServer(items) {
  try {
    const response = await fetch('/api/rank-overtakes', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
    if (!response.ok) return null;
    const data = await response.json().catch(() => ({}));
    return Array.isArray(data?.items) ? data.items : null;
  } catch { return null; }
}

async function dismissRankOvertakesOnServer(ids, all) {
  try {
    const response = await fetch('/api/rank-overtakes/dismiss', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(all ? { all: true } : { ids }),
    });
    if (!response.ok) return null;
    const data = await response.json().catch(() => ({}));
    return Array.isArray(data?.items) ? data.items : null;
  } catch { return null; }
}

function rankOvertakeEventId(event, createdAt) {
  return `${event.overtaker}>${event.overtaken}@${createdAt}`;
}

function enqueueRankOvertake(event, isClimb) {
  const createdAt = new Date().toISOString();
  const item = {
    id: rankOvertakeEventId(event, createdAt),
    overtaker: event.overtaker,
    overtaken: event.overtaken,
    newPosition: event.newPosition,
    oldPosition: event.oldPosition,
    overtakenNewPosition: event.overtakenNewPosition,
    overtakenOldPosition: event.overtakenOldPosition,
    isClimb: isClimb === true,
    createdAt,
    event,
  };
  if (rankOvertakeQueue.some((entry) => entry.id === item.id)) return;
  rankOvertakeQueue.push(item);
  rankOvertakeNotified.set(`${event.overtaker}>${event.overtaken}`, Date.now());
  // Simpan ke DATA_AKUN akun ini (fire-and-forget): antrean tetap tampil
  // walau server belum menjawab; antrean dimuat ulang dari server saat login.
  const { event: _event, ...stored } = item;
  void saveRankOvertakesToServer([stored]);
  // Notifikasi baru: tampilkan dari yang terbaru bila layar sedang tertutup.
  if (document.querySelector('#rank-overtake-notice')?.classList.contains('hidden')) {
    rankOvertakeNoticeIndex = rankOvertakeQueue.length - 1;
    showRankOvertakeNotice();
  } else {
    renderRankOvertakeNotice();
  }
}

function dismissRankOvertakeCurrent() {
  const item = rankOvertakeNoticeItem();
  if (!item) { hideRankOvertakeNotice(); return; }
  const id = item.id;
  rankOvertakeQueue = rankOvertakeQueue.filter((entry) => entry.id !== id);
  void dismissRankOvertakesOnServer([id], false);
  if (!rankOvertakeQueue.length) { hideRankOvertakeNotice(); return; }
  // Tetap di posisi yang sama: yang tadinya "berikutnya" kini tampil.
  rankOvertakeNoticeIndex = Math.min(rankOvertakeNoticeIndex, rankOvertakeQueue.length - 1);
  renderRankOvertakeNotice();
}

function dismissAllRankOvertakes() {
  rankOvertakeQueue = [];
  rankOvertakeNoticeIndex = 0;
  void dismissRankOvertakesOnServer([], true);
  hideRankOvertakeNotice();
}

function viewRankOvertakeNoticeCurrent() {
  const item = rankOvertakeNoticeItem();
  if (!item) return;
  // "Lihat" menandai salip ini sudah dilihat, lalu langsung membuka halaman
  // Rank Bot (peringkat dihitung ulang dari data live saat halaman dibuka),
  // bukan layar detail lagi.
  rankOvertakeQueue = rankOvertakeQueue.filter((entry) => entry.id !== item.id);
  void dismissRankOvertakesOnServer([item.id], false);
  hideRankOvertakeNotice();
  setWorkspacePage('rankbot');
}

function stepRankOvertakeNotice(delta) {
  if (!rankOvertakeQueue.length) return;
  rankOvertakeNoticeIndex = Math.min(Math.max(0, rankOvertakeNoticeIndex + delta), rankOvertakeQueue.length - 1);
  renderRankOvertakeNotice();
}

function latestRankOvertakeNotice() {
  if (!rankOvertakeQueue.length) return;
  rankOvertakeNoticeIndex = rankOvertakeQueue.length - 1;
  renderRankOvertakeNotice();
}

document.querySelector('#rank-overtake-notice')?.addEventListener('click', (event) => {
  if (event.target === event.currentTarget) { dismissRankOvertakeCurrent(); return; }
  if (event.target.closest('[data-rank-overtake-notice-close]')) { dismissRankOvertakeCurrent(); return; }
  if (event.target.closest('[data-rank-overtake-notice-close-all]')) { dismissAllRankOvertakes(); return; }
  if (event.target.closest('[data-rank-overtake-notice-prev]')) { stepRankOvertakeNotice(-1); return; }
  if (event.target.closest('[data-rank-overtake-notice-next]')) { stepRankOvertakeNotice(1); return; }
  if (event.target.closest('[data-rank-overtake-notice-latest]')) { latestRankOvertakeNotice(); return; }
  if (event.target.closest('[data-rank-overtake-notice-view]')) { viewRankOvertakeNoticeCurrent(); }
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!document.querySelector('#rank-overtake-detail')?.classList.contains('hidden')) return;
  if (!document.querySelector('#rank-overtake-notice')?.classList.contains('hidden')) dismissRankOvertakeCurrent();
});
function notifyRankBotOvertake(event) {
  enqueueRankOvertake(event, false);
}
function notifyRankBotClimb(event) {
  enqueueRankOvertake(event, true);
}
function checkRankBotOvertakes() {
  const current = rankBotOrderUsernames(rankBotUsers);
  if (!current.length) return;
  const previous = rankOvertakeSeen ? rankOvertakeSnapshot : readRankBotLastSeenOrder();
  if (previous && previous.length) {
    const events = findRankBotOvertakes(previous, current);
    // Semua salip baru masuk antrean (bukan cuma satu kartu per muat ulang),
    // supaya yang lain tidak hilang. Pasangan yang sama tidak diberitakan
    // lagi dalam 10 menit supaya salip bolak-balik tidak membanjiri layar.
    const fresh = events.filter((item) => (Date.now() - (rankOvertakeNotified.get(`${item.overtaker}>${item.overtaken}`) || 0)) > 10 * 60 * 1000);
    // Notifikasi salip hanya untuk salip yang melibatkan akun yang sedang
    // login: kita menyalip orang, atau orang menyalip kita. Salip antar dua
    // akun lain tidak diberitakan ke akun ini supaya tidak membanjiri.
    const viewer = String(currentUser?.username || '');
    const involved = viewer ? fresh.filter((item) => item.overtaker === viewer || item.overtaken === viewer) : [];
    // Naik peringkat sendiri didahulukan, lalu salip yang menimpa kita.
    const climbs = involved.filter((item) => item.overtaker === viewer);
    const others = involved.filter((item) => item.overtaker !== viewer);
    for (const item of climbs) notifyRankBotClimb(item);
    for (const item of others) notifyRankBotOvertake(item);
  }
  rankOvertakeSnapshot = current;
  rankOvertakeSeen = true;
  writeRankBotLastSeenOrder(current);
}
function renderRankBot() {
  if (!rankBotList) return;
  const sorted = sortRankBotUsers(rankBotUsers, rankBotFilter);
  rankBotList.replaceChildren();
  if (!sorted.length) {
    const empty = document.createElement('p');
    empty.className = 'member-list-empty';
    empty.textContent = 'Belum ada bot di kategori ini.';
    rankBotList.append(empty);
    document.querySelector('#rankbot-filter-empty')?.setAttribute('hidden', '');
    return;
  }
  let visible = 0;
  for (const [index, user] of sorted.entries()) {
    const username = String(user.username || 'akun');
    const displayName = String(user.displayName || username);
    const searchText = [username, displayName].join(' ').toLowerCase();
    if (rankBotQuery && !searchText.includes(rankBotQuery)) continue;
    visible += 1;
    const position = index + 1;
    const score = rankScoreOf(user, rankBotFilter);
    const level = rankLevelFor(score);
    const reads = Math.max(0, Number(user?.featureStats?.storyReadCount) || 0);
    const reactions = Math.max(0, Number(user?.featureStats?.reactionCount) || 0);
    const scoreLabel = rankBotFilter === 'readonly' ? 'story dibaca' : rankBotFilter === 'readsw' ? 'reaksi terkirim' : 'total aktivitas';
    const roleLabel = user.isMainAdmin ? 'Admin Utama' : user.role === 'admin' ? 'Admin' : 'Member';
    // Baris akun sendiri (yang sedang login) dibedakan dengan cincin avatar
    // emas dan lencana "Kamu" supaya langsung ketemu saat mencari di daftar.
    const isSelf = Boolean(currentUser && String(currentUser.username || '') === username);
    const article = document.createElement('article');
    article.className = `rankbot-item${position <= 3 ? ` rank-top-${position}` : ''}${user.isMainAdmin ? ' is-main-admin' : ''}${!user.isMainAdmin && user.role === 'admin' ? ' is-admin' : ''}${isSelf ? ' is-self' : ''}`;
    article.dataset.rankbotSearch = searchText;
    const positionBadge = document.createElement('span');
    positionBadge.className = `rankbot-position rank-${position <= 3 ? position : 'rest'}`;
    positionBadge.textContent = `#${position}`;
    const avatarImage = document.createElement('img');
    avatarImage.className = 'rankbot-avatar';
    avatarImage.width = 44;
    avatarImage.height = 44;
    avatarImage.loading = 'lazy';
    avatarImage.decoding = 'async';
    avatarImage.alt = `Avatar ${roleLabel} ${displayName}`;
    // Foto unggahan tidak boleh jatuh ke preset: tampilkan foto aslinya
    // lewat /api/admin/user-avatar (admin saja), sama seperti Daftar Member.
    avatarImage.src = rankBotAvatarSrc(user);
    avatarImage.addEventListener('error', () => { avatarImage.src = '/avatars/avatar-01.webp'; }, { once: true });
    const identity = document.createElement('div');
    identity.className = 'rankbot-identity';
    const nameRow = document.createElement('div');
    nameRow.className = 'rankbot-name-row';
    const name = document.createElement('strong');
    name.className = 'rankbot-name';
    name.textContent = displayName;
    const roleChip = document.createElement('span');
    roleChip.className = `rankbot-role${user.isMainAdmin ? ' is-main-admin' : user.role === 'admin' ? ' is-admin' : ''}`;
    roleChip.textContent = roleLabel;
    nameRow.append(name, roleChip);
    if (isSelf) {
      const selfBadge = document.createElement('span');
      selfBadge.className = 'rankbot-self-badge';
      selfBadge.textContent = 'Kamu';
      nameRow.append(selfBadge);
    }
    const handle = document.createElement('small');
    handle.className = 'rankbot-handle';
    handle.textContent = `@${username}`;
    const modeChip = document.createElement('span');
    modeChip.className = 'rankbot-mode';
    modeChip.textContent = rankModeShortLabel(String(user?.featureStats?.modeLabel || 'Mode belum dipilih'));
    const statsLine = document.createElement('p');
    statsLine.className = 'rankbot-stats';
    statsLine.textContent = `${reads} story dibaca · ${reactions} reaksi terkirim`;
    // Status realtime tiap baris: pemilik sedang aktif di web atau tidak, dan
    // bot WhatsApp akun itu sedang berjalan atau berhenti — dibaca dari
    // /api/members yang sama dengan peringkatnya.
    const statusLine = document.createElement('div');
    statusLine.className = 'rankbot-status';
    const ownerItem = document.createElement('span');
    const ownerActive = Boolean(user.panelActive);
    ownerItem.className = `rankbot-status-item${ownerActive ? ' is-active' : ' is-muted'}`;
    ownerItem.append(createMemberIcon('user'));
    ownerItem.append(document.createTextNode(`Pemilik · ${ownerActive ? 'Aktif' : 'Tidak Aktif'}`));
    const botItem = document.createElement('span');
    const botState = user.workerStatus === 'running' ? 'running' : user.workerStatus === 'waiting' ? 'waiting' : 'stopped';
    botItem.className = `rankbot-status-item${botState === 'running' ? ' is-active' : botState === 'waiting' ? ' is-waiting' : ' is-muted'}`;
    botItem.append(createMemberIcon('whatsapp'));
    botItem.append(document.createTextNode(`Bot WhatsApp · ${botState === 'running' ? 'Berjalan' : botState === 'waiting' ? 'Menunggu' : 'Berhenti'}`));
    statusLine.append(ownerItem, botItem);
    identity.append(nameRow, handle, modeChip, statsLine, statusLine);
    const side = document.createElement('div');
    side.className = 'rankbot-side';
    const scoreBlock = document.createElement('div');
    scoreBlock.className = 'rankbot-score';
    const scoreValue = document.createElement('strong');
    scoreValue.textContent = String(score);
    const scoreLabelEl = document.createElement('span');
    scoreLabelEl.textContent = scoreLabel;
    scoreBlock.append(scoreValue, scoreLabelEl);
    const levelBadge = document.createElement('span');
    levelBadge.className = `rankbot-level ${level.className}`;
    levelBadge.textContent = level.label;
    side.append(scoreBlock, levelBadge);
    // Ketuk foto/nama membuka popup user yang sama seperti Obrolan:
    // Chat Private untuk semua, tombol role khusus Admin Utama.
    attachUserPopup(avatarImage, user);
    attachUserPopup(name, user);
    article.append(positionBadge, avatarImage, identity, side);
    rankBotList.append(article);
  }
  document.querySelector('#rankbot-filter-empty')?.toggleAttribute('hidden', !(sorted.length > 0 && visible === 0));
  const counts = {
    all: rankBotUsers.length,
    readonly: rankBotUsers.filter((user) => rankCategoryOf(user) === 'readonly').length,
    readsw: rankBotUsers.filter((user) => rankCategoryOf(user) === 'readsw').length,
  };
  document.querySelectorAll('[data-rankbot-filters] [data-filter-count]').forEach((countEl) => {
    const key = countEl.dataset.filterCount;
    if (Object.hasOwn(counts, key)) countEl.textContent = String(counts[key]);
  });
}
async function refreshRankBotData() {
  // Jangan ambil data Rank Bot kalau sedang tidak masuk: timer pantau salip
  // yang bocor dari sesi sebelumnya akan memanggil showAuth() lewat 401 dan
  // melempar halaman Masuk / Lupa sandi kembali ke Pilih akun.
  if (!currentUser) return;
  try {
    const result = await api('/api/members');
    rankBotUsers = Array.isArray(result.users) ? result.users : [];
    // Render hanya bila sedang di halaman Rank Bot; cek salip selalu jalan
    // supaya notifikasi muncul realtime walau sedang di halaman lain.
    if (activeWorkspacePage === 'rankbot') {
      renderRankBot();
      document.querySelector('#rankbot-updated').textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date())} WIB`;
    }
    checkRankBotOvertakes();
  } catch (error) {
    if (error.status === 401) showAuth();
  }
}
async function loadRankBot() {
  await refreshRankBotData();
}
// Pantau salip Rank Bot sejak login, bukan hanya saat halaman Rank Bot
// dibuka: poll 15 detik tiap tab terlihat, sama seperti Obrolan yang
// poll 5 detik sejak login supaya badge-nya realtime di halaman lain.
function startRankBotOvertakeWatch() {
  if (rankBotTimer) return;
  rankBotTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') void refreshRankBotData();
  }, 15000);
}
function startRankBotPolling() {
  startRankBotOvertakeWatch();
}
document.querySelector('#rankbot-search')?.addEventListener('input', (event) => {
  rankBotQuery = String(event.target.value || '').trim().toLowerCase();
  renderRankBot();
});
document.querySelector('[data-rankbot-filters]')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-rankbot-filter]');
  if (!button) return;
  rankBotFilter = button.dataset.rankbotFilter;
  document.querySelectorAll('[data-rankbot-filters] .filter-pill').forEach((pill) => {
    const active = pill === button;
    pill.classList.toggle('is-active', active);
    pill.setAttribute('aria-pressed', String(active));
  });
  renderRankBot();
});

// Halaman Aktivitas Akun: kapan tiap pemilik terakhir login ke web panel,
// diurutkan dari yang paling baru login; diperbarui realtime tiap 15 detik.
// Waktu login diambil dari riwayat login akun (lastLoginAt di /api/members),
// dan hanya bila akun belum pernah tercatat login, dipakai aktivitas panel
// terakhir (lastSeen) sebagai pengganti.
const accountActivityList = document.querySelector('#accountactivity-users');
let accountActivityUsers = [];
let accountActivityTimer = null;
let accountActivityFilter = 'all';
let accountActivityQuery = '';

// BOT AKTIF hanya bila worker bot akun itu benar-benar berjalan di server
// (workerStatus 'running' dari pairing manager lewat /api/members).
// Menunggu WhatsApp, berhenti, atau belum tertaut semuanya BOT NONAKTIF —
// tidak ada status karangan.
function accountActivityBotActive(user) {
  return user?.workerStatus === 'running';
}

function accountActivityIsAdmin(user) {
  return Boolean(user?.isMainAdmin) || user?.role === 'admin';
}

function accountActivityMatches(user) {
  if (accountActivityFilter === 'bot-active' && !accountActivityBotActive(user)) return false;
  if (accountActivityFilter === 'bot-inactive' && accountActivityBotActive(user)) return false;
  if (accountActivityFilter === 'admin' && !accountActivityIsAdmin(user)) return false;
  if (accountActivityFilter === 'member' && accountActivityIsAdmin(user)) return false;
  if (!accountActivityQuery) return true;
  const haystack = `${user?.displayName || ''} ${user?.username || ''} @${user?.username || ''}`.toLowerCase();
  return haystack.includes(accountActivityQuery);
}

// Hitungan chip kategori dihitung ulang dari data akun terakhir yang
// dimuat server setiap render (refresh realtime 15 detik), bukan angka mati.
function updateAccountActivityFilterCounts() {
  const counts = { all: accountActivityUsers.length, 'bot-active': 0, 'bot-inactive': 0, admin: 0, member: 0 };
  for (const user of accountActivityUsers) {
    if (accountActivityBotActive(user)) counts['bot-active'] += 1;
    else counts['bot-inactive'] += 1;
    if (accountActivityIsAdmin(user)) counts.admin += 1;
    else counts.member += 1;
  }
  document.querySelectorAll('[data-accountactivity-filters] [data-filter-count]').forEach((countEl) => {
    const key = countEl.dataset.filterCount;
    if (Object.hasOwn(counts, key)) countEl.textContent = String(counts[key]);
  });
}

// Jam yang tampil adalah aktivitas web terbaru akun itu: login terakhir,
// atau terakhir terlihat di panel selagi halamannya terbuka (heartbeat
// tiap 25 detik) — jadi akun yang sedang membuka panel selalu menunjukkan
// jam saat ini, bukan jam login autentikasinya yang sudah lama.
function accountActivityLoginValue(user) {
  const loginMs = user?.lastLoginAt ? Date.parse(String(user.lastLoginAt)) : NaN;
  const seenMs = user?.lastSeen ? Number(user.lastSeen) : NaN;
  const latestMs = Math.max(Number.isNaN(loginMs) ? -Infinity : loginMs, Number.isNaN(seenMs) ? -Infinity : seenMs);
  if (latestMs === -Infinity) return null;
  return new Date(latestMs).toISOString();
}

function accountActivityTimeLabel(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(date);
}

// Pagi 04.00–10.59, Siang 11.00–14.59, Sore 15.00–17.59, Malam 18.00–03.59 WIB.
function accountActivityDaypart(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const hour = Number(new Intl.DateTimeFormat('id-ID', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Jakarta' }).format(date));
  if (hour >= 4 && hour < 11) return 'Pagi';
  if (hour >= 11 && hour < 15) return 'Siang';
  if (hour >= 15 && hour < 18) return 'Sore';
  return 'Malam';
}

function renderAccountActivity() {
  if (!accountActivityList) return;
  // Urutan baris: akun sendiri paling atas, lalu pemilik yang sedang aktif di panel, baru yang paling baru login.
  const viewer = String(currentUser?.username || '');
  const sorted = [...accountActivityUsers].sort((a, b) => {
    const aSelf = viewer && String(a.username || '') === viewer ? 0 : 1;
    const bSelf = viewer && String(b.username || '') === viewer ? 0 : 1;
    if (aSelf !== bSelf) return aSelf - bSelf;
    const aActive = a.panelActive ? 0 : 1;
    const bActive = b.panelActive ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    const aMs = Date.parse(accountActivityLoginValue(a) || '') || 0;
    const bMs = Date.parse(accountActivityLoginValue(b) || '') || 0;
    return bMs - aMs;
  });
  updateAccountActivityFilterCounts();
  const visible = sorted.filter(accountActivityMatches);
  accountActivityList.replaceChildren();
  document.querySelector('#accountactivity-filter-empty')?.toggleAttribute('hidden', !(sorted.length > 0 && visible.length === 0));
  if (!sorted.length) {
    const empty = document.createElement('p');
    empty.className = 'member-list-empty';
    empty.textContent = 'Belum ada akun.';
    accountActivityList.append(empty);
    return;
  }
  for (const user of visible) {
    const username = String(user.username || 'akun');
    const displayName = String(user.displayName || username);
    const timeLabel = accountActivityTimeLabel(accountActivityLoginValue(user));
    const isSelf = Boolean(viewer && username === viewer);
    const article = document.createElement('article');
    article.className = `accountactivity-item${isSelf ? ' is-self' : ''}${user.isMainAdmin ? ' is-main-admin' : ''}${!user.isMainAdmin && user.role === 'admin' ? ' is-admin' : ''}`;
    const avatarWrap = document.createElement('span');
    avatarWrap.className = 'accountactivity-avatar-wrap';
    const avatarImage = document.createElement('img');
    avatarImage.className = 'accountactivity-avatar';
    avatarImage.width = 40;
    avatarImage.height = 40;
    avatarImage.loading = 'lazy';
    avatarImage.decoding = 'async';
    avatarImage.alt = `Avatar ${displayName}`;
    const selectedAvatar = String(user.avatar || 'avatar-01');
    // Foto unggahan tidak boleh jatuh ke preset: tampilkan foto aslinya
    // lewat /api/admin/user-avatar (admin saja), sama seperti Daftar Member.
    if (selectedAvatar === 'uploaded') {
      const version = encodeURIComponent(user.avatarUpdatedAt || '');
      avatarImage.src = `/api/admin/user-avatar?userId=${encodeURIComponent(user.id)}&v=${version}`;
    } else {
      avatarImage.src = avatarPresetSrc(selectedAvatar);
    }
    avatarImage.addEventListener('error', () => { avatarImage.src = '/avatars/avatar-01.webp'; }, { once: true });
    avatarWrap.append(avatarImage);
    // Titik online ala Facebook di sudut avatar: hijau bila pemilik akun
    // sedang membuka panel, tidak ada bila tidak aktif.
    if (user.panelActive) {
      const onlineDot = document.createElement('span');
      onlineDot.className = 'accountactivity-online-dot';
      onlineDot.title = 'Online';
      avatarWrap.append(onlineDot);
    }
    const body = document.createElement('div');
    body.className = 'accountactivity-body';
    const nameRow = document.createElement('div');
    nameRow.className = 'accountactivity-namerow';
    const name = document.createElement('strong');
    name.className = 'accountactivity-name';
    name.textContent = displayName;
    // Ketuk foto/nama: popup Chat Private (+ tombol role khusus Admin Utama).
    attachUserPopup(avatarWrap, user);
    attachUserPopup(name, user);
    const roleLabel = user.isMainAdmin ? 'Admin Utama' : user.role === 'admin' ? 'Admin' : 'Member';
    const roleChip = document.createElement('span');
    roleChip.className = `accountactivity-role${user.isMainAdmin ? ' is-main-admin' : user.role === 'admin' ? ' is-admin' : ''}`;
    roleChip.textContent = roleLabel;
    const botActive = accountActivityBotActive(user);
    const botBadge = document.createElement('span');
    botBadge.className = `accountactivity-bot-badge ${botActive ? 'is-active' : 'is-inactive'}`;
    botBadge.title = botActive ? 'Worker bot akun ini sedang berjalan' : 'Worker bot akun ini tidak berjalan';
    botBadge.append(createMemberIcon('bot'));
    botBadge.append(document.createTextNode(botActive ? 'Bot Aktif' : 'Bot Nonaktif'));
    nameRow.append(name, roleChip, botBadge);
    if (isSelf) {
      const selfBadge = document.createElement('span');
      selfBadge.className = 'rankbot-self-badge';
      selfBadge.textContent = 'Kamu';
      nameRow.append(selfBadge);
    }
    const loginLine = document.createElement('p');
    loginLine.className = 'accountactivity-login';
    loginLine.append(createMemberIcon('clock'));
    const daypart = accountActivityDaypart(accountActivityLoginValue(user));
    loginLine.append(document.createTextNode(timeLabel ? `Pemilik Login Ke Web · ${timeLabel} WIB · ${daypart}` : 'Pemilik Login Ke Web · Belum pernah login'));
    body.append(nameRow, loginLine);
    article.append(avatarWrap, body);
    accountActivityList.append(article);
  }
}

async function loadAccountActivity() {
  try {
    const result = await api('/api/members');
    accountActivityUsers = Array.isArray(result.users) ? result.users : [];
    renderAccountActivity();
    checkAccountActivityLogins(accountActivityUsers);
    // Membuka halaman berarti semua login sudah dilihat: tandai agar titik
    // merah di menu hilang sampai ada login baru lagi.
    const maxLogin = accountActivityUsers.reduce((max, item) => (!max || String(item.lastLoginAt || '') > max ? String(item.lastLoginAt) : max), null);
    if (maxLogin) window.localStorage.setItem(accountActivityLastSeenKey(), maxLogin);
    syncAccountActivityLoginBadge(maxLogin);
    const activityUpdated = document.querySelector('#accountactivity-updated');
    if (activityUpdated) activityUpdated.textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date())} WIB`;
  } catch (error) {
    if (error.status === 401) showAuth();
  }
}

// Login yang sudah terlihat di halaman Aktivitas Akun pada sesi ini —
// muatan pertama hanya menandai, tanpa notifikasi, supaya login lama tidak
// dianggap baru tiap halaman dibuka.
let accountActivitySeenLogins = null;
function checkAccountActivityLogins(users) {
  const now = Date.now();
  if (!accountActivitySeenLogins) {
    accountActivitySeenLogins = new Map(users.map((item) => [item.id, item.lastLoginAt || null]));
    return;
  }
  const fresh = users
    .filter((item) => String(item.username || '') !== String(currentUser?.username || ''))
    .filter((item) => item.lastLoginAt && item.lastLoginAt !== accountActivitySeenLogins.get(item.id))
    .filter((item) => Date.parse(item.lastLoginAt) > now - 5 * 60 * 1000)
    .sort((a, b) => Date.parse(b.lastLoginAt) - Date.parse(a.lastLoginAt));
  for (const item of users) accountActivitySeenLogins.set(item.id, item.lastLoginAt || null);
  const newest = fresh[0];
  if (!newest) return;
  const label = accountActivityTimeLabel(newest.lastLoginAt);
  showNoticeOverlay({
    title: 'Ada yang baru login ke web panel!',
    text: `${newest.displayName || newest.username} baru saja login ke web panel${label ? ` · ${label} WIB` : ''}.`,
    context: { kind: 'accountactivitylogin', userId: newest.id, feature: newest.lastLoginAt },
    addLabel: null,
    icon: '👤',
  });
}

function accountActivityLastSeenKey() {
  return `accountactivity-last-seen:${String(currentUser?.username || 'anon')}`;
}

// Titik merah di menu Aktivitas Akun bila ada login akun lain yang belum
// dilihat — heartbeat mengabarkan login terbaru tiap 25 detik, jadi titik
// ini muncul realtime dari halaman mana pun.
function syncAccountActivityLoginBadge(latestLoginAt) {
  const nav = document.querySelector('#accountactivity-nav');
  if (!nav) return;
  const seen = window.localStorage.getItem(accountActivityLastSeenKey());
  const hasUnseen = Boolean(latestLoginAt && (!seen || String(latestLoginAt) > seen));
  let dot = nav.querySelector('.accountactivity-dot');
  if (!hasUnseen) {
    dot?.remove();
    return;
  }
  if (!dot) {
    dot = document.createElement('span');
    dot.className = 'accountactivity-dot';
    dot.setAttribute('aria-label', 'Ada login baru ke web panel');
    nav.append(dot);
  }
}

function startAccountActivityPolling() {
  if (accountActivityTimer) return;
  accountActivityTimer = window.setInterval(() => {
    if (activeWorkspacePage === 'accountactivity' && document.visibilityState === 'visible') void loadAccountActivity();
  }, 15000);
}

// Pencarian + chip kategori Aktivitas Akun ala Pembaruan: filter dan kata
// pencarian bekerja gabungan, dan keduanya dipertahankan saat daftar
// me-refresh realtime tiap 15 detik.
document.querySelector('#accountactivity-search')?.addEventListener('input', (event) => {
  accountActivityQuery = String(event.target.value || '').trim().toLowerCase();
  renderAccountActivity();
});
document.querySelector('[data-accountactivity-filters]')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-accountactivity-filter]');
  if (!button) return;
  accountActivityFilter = button.dataset.accountactivityFilter;
  document.querySelectorAll('[data-accountactivity-filters] .filter-pill').forEach((pill) => {
    const active = pill === button;
    pill.classList.toggle('is-active', active);
    pill.setAttribute('aria-pressed', String(active));
  });
  renderAccountActivity();
});

// --- Donasi: QRIS DANA Wily Kun + riwayat + peringkat donatur ---
// Payload QRIS statis (DANA, merchant "Wily Kun", NMID ID1025463009916);
// dipakai untuk merender QR statis bila pustaka QR gagal dimuat, dan sebagai
// dasar payload dinamis invoice (server yang membangun payload dinamisnya).
const DONASI_STATIC_QRIS = '00020101021126570011ID.DANA.WWW011893600915300009592302090000959230303UMI51440014ID.CO.QRIS.WWW0215ID10254630099160303UMI5204581253033605802ID5908Wily Kun6015Kabupaten Suban61054121163042F93';
let donasiTimer = null;
let donasiWatchTimer = null;
let donasiLoading = false;
// null = belum dimuat sekali; sesudahnya berisi id donasi paid yang sudah
// dilihat, supaya donasi lama tidak dianggap baru tiap halaman dibuka.
let donasiPaidIds = null;
let donasiCurrentInvoice = null; // { id, uniqueAmount, payload } invoice aktif
let donasiCurrentQrDataUrl = ''; // data URL PNG dari QR yang sedang tampil

function formatRupiah(value) {
  return `Rp${(Number(value) || 0).toLocaleString('id-ID')}`;
}

function formatDonasiWaktu(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value || '';
  return `${get('weekday')}, ${get('day')} ${get('month')} ${get('year')} · ${get('hour')}.${get('minute')} WIB`;
}

let qrcodeGeneratorLoadPromise = null;
function ensureQrcodeGenerator() {
  if (window.qrcode) return Promise.resolve();
  if (!qrcodeGeneratorLoadPromise) {
    qrcodeGeneratorLoadPromise = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = '/vendor/qrcode-generator.js?v=donasi-fix-20261205';
      script.onload = () => resolve();
      script.onerror = () => resolve();
      document.head.append(script);
    });
  }
  return qrcodeGeneratorLoadPromise;
}

async function renderDonasiQr(payload, element) {
  if (!element) return false;
  await ensureQrcodeGenerator();
  if (!window.qrcode || !payload) {
    element.innerHTML = '';
    const fallback = document.createElement('p');
    fallback.className = 'donasi-qr-empty';
    fallback.textContent = 'Kode QR tidak bisa dimuat — coba muat ulang halaman.';
    element.append(fallback);
    return false;
  }
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(String(payload));
    qr.make();
    element.innerHTML = qr.createSvgTag(6, 4);
    donasiCurrentQrDataUrl = qr.createDataURL(8, 4);
    return true;
  } catch {
    element.innerHTML = '';
    const fallback = document.createElement('p');
    fallback.className = 'donasi-qr-empty';
    fallback.textContent = 'Kode QR tidak bisa dibuat dari invoice ini — coba buat invoice baru.';
    element.append(fallback);
    return false;
  }
}

function renderDonasiStats(stats) {
  const total = document.querySelector('#donasi-stat-total');
  if (total) total.textContent = formatRupiah(stats?.totalAmount);
  const count = document.querySelector('#donasi-stat-count');
  if (count) count.textContent = String(Number(stats?.count) || 0);
  const max = document.querySelector('#donasi-stat-max');
  if (max) max.textContent = formatRupiah(stats?.maxAmount);
}

function renderDonasiList(donations) {
  const list = document.querySelector('#donasi-list');
  if (!list) return;
  list.innerHTML = '';
  const items = Array.isArray(donations) ? donations : [];
  if (!items.length) {
    const empty = document.createElement('li');
    empty.className = 'donasi-empty';
    empty.textContent = 'Belum ada donasi — jadilah yang pertama.';
    list.append(empty);
    return;
  }
  for (const item of items) {
    const row = document.createElement('li');
    row.className = 'donasi-list-item';
    const head = document.createElement('div');
    head.className = 'donasi-list-head';
    const name = document.createElement('strong');
    name.className = 'donasi-list-name';
    name.textContent = item.donorName || item.displayName || item.username || 'Donatur';
    const amount = document.createElement('span');
    amount.className = 'donasi-list-amount';
    amount.textContent = formatRupiah(item.amount);
    head.append(name, amount);
    row.append(head);
    if (item.message) {
      const message = document.createElement('p');
      message.className = 'donasi-list-message';
      message.textContent = item.message;
      row.append(message);
    }
    const time = document.createElement('p');
    time.className = 'donasi-list-time';
    time.textContent = formatDonasiWaktu(item.paidAt || item.createdAt);
    row.append(time);
    list.append(row);
  }
}

function renderDonasiRanking(ranking) {
  const list = document.querySelector('#donasi-ranking');
  if (!list) return;
  list.innerHTML = '';
  const items = Array.isArray(ranking) ? ranking : [];
  if (!items.length) {
    const empty = document.createElement('li');
    empty.className = 'donasi-empty';
    empty.textContent = 'Belum ada peringkat — donasi pertama akan memuncaki daftar.';
    list.append(empty);
    return;
  }
  items.forEach((entry, index) => {
    const position = index + 1;
    const row = document.createElement('li');
    row.className = `donasi-ranking-item${position <= 3 ? ` rank-top-${position}` : ''}`;
    const badge = document.createElement('span');
    badge.className = 'donasi-rank-position';
    badge.textContent = `#${position}`;
    const identity = document.createElement('div');
    identity.className = 'donasi-rank-identity';
    const name = document.createElement('div');
    name.className = 'donasi-rank-name';
    name.textContent = entry.displayName || entry.username || 'Donatur';
    const sub = document.createElement('div');
    sub.className = 'donasi-rank-sub';
    sub.textContent = `@${entry.username || ''} · ${Number(entry.count) || 0} donasi`;
    identity.append(name, sub);
    const total = document.createElement('div');
    total.className = 'donasi-rank-total';
    total.textContent = formatRupiah(entry.total);
    row.append(badge, identity, total);
    list.append(row);
  });
}

function renderDonasiPending(pending) {
  const card = document.querySelector('#donasi-pending-card');
  const list = document.querySelector('#donasi-pending-list');
  if (!card || !list) return;
  const items = Array.isArray(pending) ? pending : [];
  card.hidden = items.length === 0;
  list.innerHTML = '';
  for (const item of items) {
    const row = document.createElement('li');
    row.className = 'donasi-list-item';
    const head = document.createElement('div');
    head.className = 'donasi-list-head';
    const name = document.createElement('strong');
    name.className = 'donasi-list-name';
    name.textContent = item.donorName || item.displayName || item.username || 'Donatur';
    const amount = document.createElement('span');
    amount.className = 'donasi-list-amount';
    amount.textContent = formatRupiah(item.uniqueAmount);
    head.append(name, amount);
    row.append(head);
    const time = document.createElement('p');
    time.className = 'donasi-list-time';
    time.textContent = `Menunggu dibayar · ${formatDonasiWaktu(item.createdAt)} · berlaku 24 jam`;
    row.append(time);
    const actions = document.createElement('div');
    actions.className = 'donasi-pending-actions';
    if (item.payload) {
      const showButton = document.createElement('button');
      showButton.type = 'button';
      showButton.className = 'button button-secondary donasi-show-qr';
      showButton.textContent = 'Tampilkan QR';
      showButton.dataset.donasiShowQr = item.id;
      actions.append(showButton);
    }
    const cancelButton = document.createElement('button');
    cancelButton.type = 'button';
    cancelButton.className = 'button button-secondary donasi-cancel';
    cancelButton.textContent = 'Batalkan';
    cancelButton.dataset.donasiCancel = item.id;
    actions.append(cancelButton);
    row.append(actions);
    list.append(row);
  }
}

function renderDonasiWebhook(webhook) {
  const card = document.querySelector('#donasi-webhook-card');
  if (!card) return;
  // Kotak secret HANYA tampil bila server mengirim webhook — server hanya
  // mengirimnya ke Admin Utama, jadi member tidak pernah melihatnya.
  card.hidden = !webhook;
  if (!webhook) return;
  const secret = document.querySelector('#donasi-webhook-secret');
  if (secret) secret.textContent = webhook.secret || '—';
  const url = document.querySelector('#donasi-webhook-url');
  if (url) url.textContent = webhook.url || '—';
}

// Donasi paid yang belum pernah dilihat: muatan pertama hanya menandai,
// tanpa notifikasi, supaya donasi lama tidak dianggap baru tiap halaman
// dibuka. Sesudahnya, donasi paid baru memberi tahu Admin Utama saja.
function checkDonasiNewPaid(donations) {
  const list = Array.isArray(donations) ? donations : [];
  if (donasiPaidIds === null) {
    donasiPaidIds = new Set(list.map((item) => String(item.id)));
    return;
  }
  const fresh = list.filter((item) => !donasiPaidIds.has(String(item.id)));
  for (const item of list) donasiPaidIds.add(String(item.id));
  if (!fresh.length) return;
  if (currentUser?.isMainAdmin !== true) return;
  const newest = fresh[0];
  showNoticeOverlay({
    title: 'Donasi masuk!',
    text: `${formatRupiah(newest.amount)} dari ${newest.donorName || newest.displayName || newest.username || 'donatur'} — ${newest.message ? newest.message : 'tanpa pesan'}`,
    context: { kind: 'donasi', version: String(newest.id) },
    addLabel: 'Lihat Donasi',
    onAdd: () => setWorkspacePage('donasi'),
    icon: '♥',
  });
}

async function loadDonasi() {
  if (donasiLoading) return;
  donasiLoading = true;
  try {
    const result = await api('/api/donasi');
    renderDonasiStats(result.stats);
    renderDonasiList(result.donations);
    renderDonasiRanking(result.ranking);
    renderDonasiPending(result.pending);
    renderDonasiWebhook(result.webhook);
    syncDonasiQrStatus(result);
    checkDonasiNewPaid(result.donations);
    const updated = document.querySelector('#donasi-updated');
    if (updated) updated.textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date())} WIB`;
    const nameInput = document.querySelector('#donasi-name');
    if (nameInput && !nameInput.value) nameInput.value = currentUser?.displayName || currentUser?.username || '';
  } catch (error) {
    if (error.status === 401) showAuth();
  } finally {
    donasiLoading = false;
  }
}

function startDonasiPolling() {
  if (donasiTimer) return;
  donasiTimer = window.setInterval(() => {
    if (activeWorkspacePage === 'donasi' && document.visibilityState === 'visible') void loadDonasi();
  }, 15000);
}

function stopDonasiPolling() {
  if (donasiTimer) window.clearInterval(donasiTimer);
  donasiTimer = null;
}

// Pantau donasi masuk sejak login, bukan hanya saat halaman Donasi dibuka:
// poll 15 detik tiap tab terlihat, sama seperti pantau salip Rank Bot.
function startDonasiWatch() {
  if (donasiWatchTimer) return;
  donasiWatchTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') void loadDonasi();
  }, 15000);
}

// Status kartu QR mengikuti data live: invoice yang sudah dibayar berubah
// jadi LUNAS, yang tidak lagi pending dan tidak dibayar berarti kedaluwarsa
// (pending di server hanya berlaku 24 jam).
function syncDonasiQrStatus(result) {
  if (!donasiCurrentInvoice) return;
  const status = document.querySelector('#donasi-qr-status');
  if (!status) return;
  const id = String(donasiCurrentInvoice.id);
  const paid = (result.donations || []).some((item) => String(item.id) === id);
  if (paid) {
    status.textContent = 'LUNAS';
    status.classList.add('is-paid');
    status.classList.remove('is-expired');
    return;
  }
  const stillPending = (result.pending || []).some((item) => String(item.id) === id);
  if (stillPending) {
    status.textContent = 'Menunggu dibayar';
    status.classList.remove('is-paid', 'is-expired');
    return;
  }
  // Bukan paid dan tidak lagi pending: hanya tandai kedaluwarsa bila umur
  // invoice sudah lewat 24 jam — jangan tuduh kedaluwarsa hanya karena
  // daftar pending sesaat tidak memuatnya.
  const createdMs = Date.parse(donasiCurrentInvoice.createdAt || '');
  if (!Number.isNaN(createdMs) && Date.now() - createdMs > 24 * 60 * 60 * 1000) {
    status.textContent = 'Kedaluwarsa';
    status.classList.add('is-expired');
    status.classList.remove('is-paid');
    return;
  }
  status.textContent = 'Menunggu dibayar';
  status.classList.remove('is-paid', 'is-expired');
}

// QR basi: begitu nominal diubah, QR lama tidak lagi cocok dengan nominal
// baru — sembunyikan kartu QR dan buang invoice/QR yang sedang tampil,
// supaya QR lama tidak pernah tampil dengan nominal yang tidak cocok.
function clearDonasiStaleQr() {
  donasiCurrentInvoice = null;
  donasiCurrentQrDataUrl = '';
  const qrCard = document.querySelector('#donasi-qr-card');
  if (qrCard) qrCard.hidden = true;
  const qrBox = document.querySelector('#donasi-qr-box');
  if (qrBox) {
    qrBox.innerHTML = '';
    const empty = document.createElement('p');
    empty.className = 'donasi-qr-empty';
    empty.textContent = 'Kode QR akan muncul di sini setelah invoice dibuat.';
    qrBox.append(empty);
  }
  const amount = document.querySelector('#donasi-qr-amount');
  if (amount) amount.textContent = '—';
  const status = document.querySelector('#donasi-qr-status');
  if (status) {
    status.textContent = 'Menunggu dibayar';
    status.classList.remove('is-paid', 'is-expired');
  }
}

function showDonasiInvoice(invoice) {
  donasiCurrentInvoice = invoice;
  const qrCard = document.querySelector('#donasi-qr-card');
  if (qrCard) qrCard.hidden = false;
  const amount = document.querySelector('#donasi-qr-amount');
  if (amount) amount.textContent = formatRupiah(invoice.uniqueAmount);
  const status = document.querySelector('#donasi-qr-status');
  if (status) {
    status.textContent = 'Menunggu dibayar';
    status.classList.remove('is-paid', 'is-expired');
  }
  const qrBox = document.querySelector('#donasi-qr-box');
  void renderDonasiQr(invoice.payload, qrBox);
  qrCard?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function copyDonasiText(value, label) {
  if (!value) {
    showToast('Belum ada yang bisa disalin.');
    return;
  }
  try {
    await navigator.clipboard.writeText(String(value));
    showToast(`${label} disalin.`);
  } catch {
    const temp = document.createElement('textarea');
    temp.value = String(value);
    document.body.append(temp);
    temp.select();
    try {
      document.execCommand('copy');
      showToast(`${label} disalin.`);
    } catch {
      showToast(`Salin manual: ${value}`);
    }
    temp.remove();
  }
}

// Nominal diketik/diubah: QR lama langsung dibersihkan supaya tidak tampil
// dengan nominal yang tidak cocok (QR basi).
document.querySelector('#donasi-amount')?.addEventListener('input', () => {
  clearDonasiStaleQr();
});

document.querySelector('#donasi-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const amountInput = document.querySelector('#donasi-amount');
  const nameInput = document.querySelector('#donasi-name');
  const messageInput = document.querySelector('#donasi-message');
  const notice = document.querySelector('#donasi-form-notice');
  const submit = document.querySelector('#donasi-submit');
  const amount = Number(amountInput?.value);
  if (!Number.isInteger(amount) || amount < 1000) {
    if (notice) {
      notice.hidden = false;
      notice.textContent = 'Isi nominal donasi minimal Rp1.000.';
    }
    showToast('Isi nominal donasi minimal Rp1.000.');
    return;
  }
  // Donasi seikhlasnya: form tidak menetapkan batas maksimal. Batas teknis
  // jaringan QRIS (Rp10.000.000 per transaksi) hanya dijaga server secara
  // diam-diam dan tidak pernah ditampilkan sebagai batas donasi.
  if (amount > 10000000) {
    if (notice) {
      notice.hidden = false;
      notice.textContent = 'Nominal donasi tidak bisa diproses.';
    }
    return;
  }
  if (submit) submit.disabled = true;
  // Alur bertahap: buka kartu QR dengan status loading dulu (spinner +
  // teks), buang invoice/QR lama supaya tidak tampil selama invoice baru
  // dibuat, lalu render QR dari invoice yang BARU dibuat.
  clearDonasiStaleQr();
  const qrCard = document.querySelector('#donasi-qr-card');
  if (qrCard) qrCard.hidden = false;
  const qrBox = document.querySelector('#donasi-qr-box');
  if (qrBox) {
    qrBox.innerHTML = '';
    const loading = document.createElement('div');
    loading.className = 'donasi-qr-loading';
    const spinner = document.createElement('span');
    spinner.className = 'donasi-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    const loadingText = document.createElement('p');
    loadingText.textContent = 'Membuat kode QRIS…';
    loading.append(spinner, loadingText);
    qrBox.append(loading);
  }
  if (notice) {
    notice.hidden = false;
    notice.textContent = 'Membuat kode QRIS…';
  }
  try {
    const result = await api('/api/donasi/invoice', {
      method: 'POST',
      body: JSON.stringify({
        amount,
        donorName: nameInput?.value?.trim() || undefined,
        message: messageInput?.value?.trim() || undefined,
      }),
    });
    showDonasiInvoice(result.invoice);
    if (notice) notice.textContent = 'Kode QRIS dibuat — scan sebelum 24 jam.';
    void loadDonasi();
  } catch (error) {
    clearDonasiStaleQr();
    if (notice) notice.textContent = error?.message || 'Gagal membuat kode QRIS. Coba lagi.';
  } finally {
    if (submit) submit.disabled = false;
  }
});

document.querySelector('#donasi-qr-save')?.addEventListener('click', () => {
  if (!donasiCurrentQrDataUrl || !donasiCurrentInvoice) {
    showToast('Buat kode QRIS dulu lewat form donasi.');
    return;
  }
  const link = document.createElement('a');
  link.href = donasiCurrentQrDataUrl;
  link.download = `qris-donasi-${donasiCurrentInvoice.id}.png`;
  document.body.append(link);
  link.click();
  link.remove();
  showToast('Gambar QR diunduh — di HP, tekan lama gambar lalu Simpan bila unduhan tidak muncul.');
});

document.querySelector('#donasi-qr-copy')?.addEventListener('click', () => {
  if (!donasiCurrentInvoice) {
    showToast('Belum ada nominal untuk disalin.');
    return;
  }
  void copyDonasiText(donasiCurrentInvoice.uniqueAmount, `Nominal ${formatRupiah(donasiCurrentInvoice.uniqueAmount)}`);
});

document.querySelector('#donasi-pending-list')?.addEventListener('click', (event) => {
  const cancelButton = event.target.closest('[data-donasi-cancel]');
  if (cancelButton) {
    const invoiceId = cancelButton.dataset.donasiCancel;
    showNoticeOverlay({
      title: 'Batalkan invoice?',
      text: 'Invoice yang dibatalkan tidak bisa dibayar lagi. Donasi yang sudah dibayar tidak terpengaruh.',
      context: { kind: 'donasi-cancel', version: String(invoiceId) },
      addLabel: 'Batalkan invoice',
      secondaryLabel: 'Tutup',
      onAdd: () => {
        void (async () => {
          try {
            await api('/api/donasi/invoice/cancel', {
              method: 'POST',
              body: JSON.stringify({ id: invoiceId }),
            });
            showToast('Invoice dibatalkan.');
            void loadDonasi();
          } catch (error) {
            showToast(error?.message || 'Gagal membatalkan invoice. Coba lagi.');
          }
        })();
      },
    });
    return;
  }
  const button = event.target.closest('[data-donasi-show-qr]');
  if (!button) return;
  const invoiceId = button.dataset.donasiShowQr;
  // Payload pending hanya ada di data terakhir yang dimuat: baca ulang dari
  // server supaya QR yang ditampilkan selalu yang terbaru.
  void (async () => {
    try {
      const result = await api('/api/donasi');
      const found = (result.pending || []).find((item) => String(item.id) === String(invoiceId));
      if (!found?.payload) {
        showToast('Invoice ini sudah tidak bisa ditampilkan QR-nya.');
        return;
      }
      // Samakan form dengan invoice yang ditampilkan: isi input nominal
      // dengan amount dasar invoice supaya form dan QR selalu sinkron.
      const amountInput = document.querySelector('#donasi-amount');
      if (amountInput && Number.isInteger(found.amount)) amountInput.value = String(found.amount);
      showDonasiInvoice({ id: found.id, uniqueAmount: found.uniqueAmount, amount: found.amount, payload: found.payload });
    } catch (error) {
      if (error.status === 401) showAuth();
    }
  })();
});

document.querySelector('#donasi-copy-secret')?.addEventListener('click', () => {
  void copyDonasiText(document.querySelector('#donasi-webhook-secret')?.textContent, 'Secret webhook');
});

document.querySelector('#donasi-copy-url')?.addEventListener('click', () => {
  void copyDonasiText(document.querySelector('#donasi-webhook-url')?.textContent, 'URL webhook');
});

// Kontrol Bot: daftar bot akun lain untuk admin. Admin biasa hanya bisa
// mengelola member, Admin Utama juga bisa mengelola admin biasa, dan Admin
// Utama sendiri tidak bisa dikelola siapa pun — aturan yang sama dipakai
// server, jadi kartu yang tidak bisa dikontrol sudah terlihat terkunci
// sebelum tombolnya ditekan.
let botControlFilter = 'all';
let botControlQuery = '';
let expandedBotControlUserId = null;
let botControlUsersTimer = null;
// Draf pengaturan fitur per akun, supaya editan admin yang belum disimpan tidak hilang saat daftar diperbarui berkala.
const botControlSettingsDrafts = new Map();

function normalizeBotControlSettings(botSettings, emojiModeDefault = 'both') {
  const raw = botSettings?.storySettings || {};
  const values = { ...DEFAULT_STORY_SETTINGS, emojiMode: normalizeEmojiMode(emojiModeDefault), ...raw };
  const min = Math.min(20, Math.max(1, Number(values.delayMinSeconds) || 1));
  const max = Math.min(20, Math.max(min, Number(values.delayMaxSeconds) || 20));
  const mode = botSettings?.mode === 'readonly_readsw' ? 'readonly_readsw' : botSettings?.mode === 'readonly' ? 'readonly' : null;
  const options = [...new Set(Array.isArray(values.emojiOptions) ? values.emojiOptions : values.emojiPool)];
  const pool = [...new Set(Array.isArray(values.emojiPool) ? values.emojiPool : [])].filter((emoji) => options.includes(emoji));
  return { label: botSettings?.label || null, mode, online24: botSettings?.online24 === true, delayMinSeconds: min, delayMaxSeconds: max, autoReaction: mode === 'readonly_readsw' && values.autoReaction !== false, emojiMode: normalizeEmojiMode(values.emojiMode), emojiOptions: options, emojiPool: pool };
}

function renderBotControlEmojiGrid(grid, draft) {
  grid.replaceChildren();
  if (!draft.emojiOptions.length) {
    const empty = document.createElement('small');
    empty.className = 'emoji-empty';
    empty.textContent = 'Belum ada emoji. Tambahkan satu di bawah.';
    grid.append(empty);
    return;
  }
  const selected = new Set(draft.emojiPool);
  for (const emoji of draft.emojiOptions) {
    const gabung = isGabungEmoji(emoji);
    const item = document.createElement('div');
    item.className = gabung ? 'botcontrol-emoji-item botcontrol-emoji-item-gabung' : 'botcontrol-emoji-item';
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.className = gabung ? 'botcontrol-emoji-choice botcontrol-emoji-choice-gabung' : 'botcontrol-emoji-choice';
    choice.dataset.emoji = emoji;
    choice.textContent = gabung ? `[${emoji}]` : emoji;
    choice.classList.toggle('selected', selected.has(emoji));
    choice.setAttribute('aria-pressed', String(selected.has(emoji)));
    choice.setAttribute('aria-label', `${emoji} ${selected.has(emoji) ? 'aktif' : 'nonaktif'}`);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'botcontrol-emoji-remove';
    remove.dataset.removeEmoji = emoji;
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Hapus emoji ${emoji} dari akun ini`);
    item.append(choice, remove);
    grid.append(item);
  }
}

function syncBotControlSettingsCard(article, draft) {
  article.querySelectorAll('[data-botcontrol-mode]').forEach((button) => {
    const active = button.dataset.botcontrolMode === draft.mode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const onlineButton = article.querySelector('[data-botcontrol-online24]');
  if (onlineButton) {
    onlineButton.classList.toggle('is-active', draft.online24);
    onlineButton.setAttribute('aria-pressed', String(draft.online24));
    onlineButton.querySelector('.botcontrol-online-state')?.replaceChildren(document.createTextNode(draft.online24 ? 'Aktif ✓' : 'Nonaktif'));
  }
  const reaction = article.querySelector('.botcontrol-auto-reaction');
  if (reaction) {
    reaction.checked = draft.mode === 'readonly_readsw' && draft.autoReaction;
    reaction.disabled = draft.mode !== 'readonly_readsw';
  }
  article.querySelectorAll('[data-botcontrol-emoji-mode]').forEach((button) => {
    const active = button.dataset.botcontrolEmojiMode === draft.emojiMode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const grid = article.querySelector('.botcontrol-emoji-grid');
  if (grid) renderBotControlEmojiGrid(grid, draft);
  // Notifikasi reaksi di layar yang sama dengan halaman Fitur Bot, dengan nama
  // member-nya supaya admin tahu akun siapa yang dimaksud.
  const userId = article.querySelector('.botcontrol-settings')?.dataset.userId || '';
  const username = article.querySelector('[data-botcontrol-toggle]')?.dataset.username || 'member';
  const noticeActive = draft.mode === 'readonly_readsw' && !draft.autoReaction && draft.emojiPool.length === 0;
  if (!noticeActive) {
    botControlEmojiNoticeDismissed.delete(userId);
    if (noticeContext?.kind === 'botcontrol' && noticeContext.userId === userId) hideNoticeOverlay();
    return;
  }
  if (botControlEmojiNoticeDismissed.has(userId)) return;
  showNoticeOverlay({
    title: `Reaksi emoji @${username} tidak aktif`,
    text: `Akun @${username} tidak punya emoji dan reaksi otomatis mati — bot hanya menandai story sebagai dibaca, tanpa mengirim reaksi. Tambahkan emoji dan nyalakan reaksi otomatis bila mau ada reaksi.`,
    context: { kind: 'botcontrol', userId },
    addTarget: article.querySelector('.botcontrol-emoji-new'),
  });
}
const botControlUsersList = document.querySelector('#botcontrol-users');

function botControlFilterCounts() {
  const counts = { all: 0, running: 0, stopped: 0, linked: 0, inactive: 0 };
  document.querySelectorAll('#botcontrol-users .member-account-item').forEach((article) => {
    counts.all += 1;
    if (article.dataset.memberBot === 'running') counts.running += 1;
    else counts.stopped += 1;
    if (article.dataset.memberWa === 'linked') counts.linked += 1;
    if (article.dataset.memberBot !== 'running' && article.dataset.memberWa !== 'linked') counts.inactive += 1;
  });
  return counts;
}
function updateBotControlFilterCounts() {
  const counts = botControlFilterCounts();
  document.querySelectorAll('[data-botcontrol-filters] [data-filter-count]').forEach((countEl) => {
    const key = countEl.dataset.filterCount;
    if (Object.hasOwn(counts, key)) countEl.textContent = String(counts[key]);
  });
}
function botControlArticleMatches(article) {
  if (botControlFilter === 'running' && article.dataset.memberBot !== 'running') return false;
  if (botControlFilter === 'stopped' && article.dataset.memberBot === 'running') return false;
  if (botControlFilter === 'linked' && article.dataset.memberWa !== 'linked') return false;
  if (botControlFilter === 'inactive' && (article.dataset.memberBot === 'running' || article.dataset.memberWa === 'linked')) return false;
  if (!botControlQuery) return true;
  return (article.dataset.memberSearch || '').includes(botControlQuery);
}
function applyBotControlFilter() {
  const articles = [...document.querySelectorAll('#botcontrol-users .member-account-item')];
  let visible = 0;
  articles.forEach((article) => {
    const match = botControlArticleMatches(article);
    article.classList.toggle('is-filtered-out', !match);
    if (match) visible += 1;
  });
  // Pemisah kelompok ikut hilang bila semua kartunya terfilter.
  for (const groupSection of document.querySelectorAll('#botcontrol-users .member-account-group')) {
    const groupVisible = [...groupSection.querySelectorAll('.member-account-item')].some((article) => !article.classList.contains('is-filtered-out'));
    groupSection.toggleAttribute('hidden', !groupVisible);
  }
  document.querySelector('#botcontrol-filter-empty')?.toggleAttribute('hidden', !(articles.length > 0 && visible === 0));
}
document.querySelector('#botcontrol-search')?.addEventListener('input', (event) => {
  botControlQuery = String(event.target.value || '').trim().toLowerCase();
  applyBotControlFilter();
});
document.querySelector('[data-botcontrol-filters]')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-botcontrol-filter]');
  if (!button) return;
  botControlFilter = button.dataset.botcontrolFilter;
  document.querySelectorAll('[data-botcontrol-filters] .filter-pill').forEach((pill) => {
    const active = pill === button;
    pill.classList.toggle('is-active', active);
    pill.setAttribute('aria-pressed', String(active));
  });
  applyBotControlFilter();
});

function buildBotControlSettings(user, draft) {
  const userId = String(user.id || user.username || '');
  const section = document.createElement('section');
  section.className = 'botcontrol-settings';
  section.dataset.userId = userId;
  const heading = document.createElement('strong');
  heading.className = 'botcontrol-settings-title';
  heading.textContent = 'Pengaturan fitur';
  const note = document.createElement('p');
  note.className = 'botcontrol-settings-note';
  note.textContent = user.botSettings
    ? 'Mode dan preferensi story akun ini. Perubahan hanya tersimpan setelah tombol Simpan pengaturan ditekan.'
    : 'Akun ini belum punya profil bot — simpan pengaturan untuk membuatnya.';
  section.append(heading, note);

  const modeLabel = document.createElement('span');
  modeLabel.className = 'botcontrol-field-label';
  modeLabel.textContent = 'Mode bot';
  const modeRow = document.createElement('div');
  modeRow.className = 'botcontrol-mode-row';
  for (const [value, label] of [['readonly', 'Read Only'], ['readonly_readsw', 'ReadSW + ReactionSW']]) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'filter-pill botcontrol-mode-pill';
    pill.dataset.botcontrolMode = value;
    pill.dataset.userId = userId;
    pill.textContent = label;
    modeRow.append(pill);
  }
  const onlineButton = document.createElement('button');
  onlineButton.type = 'button';
  onlineButton.className = 'filter-pill botcontrol-mode-pill';
  onlineButton.dataset.botcontrolOnline24 = 'true';
  onlineButton.dataset.userId = userId;
  onlineButton.setAttribute('aria-label', 'Online 24 Jam');
  const onlineIcon = document.createElement('span');
  onlineIcon.textContent = '⏱';
  const onlineText = document.createElement('span');
  onlineText.textContent = 'Online 24 Jam';
  const onlineState = document.createElement('span');
  onlineState.className = 'botcontrol-online-state';
  onlineButton.append(onlineIcon, onlineText, onlineState);
  modeRow.append(onlineButton);
  section.append(modeLabel, modeRow);

  const storyTitle = document.createElement('strong');
  storyTitle.className = 'botcontrol-settings-title';
  storyTitle.textContent = 'Preferensi story';
  const storyNote = document.createElement('p');
  storyNote.className = 'botcontrol-settings-note';
  storyNote.textContent = 'Delay & emoji ReadSW. Pengaturan ini tersimpan terpisah untuk akun ini. Tidak mengirim apa pun sampai bot dijalankan.';
  section.append(storyTitle, storyNote);

  const delayRow = document.createElement('div');
  delayRow.className = 'botcontrol-delay-row';
  for (const [field, label] of [['delayMinSeconds', 'Delay minimum'], ['delayMaxSeconds', 'Delay maksimum']]) {
    const wrap = document.createElement('label');
    wrap.className = 'botcontrol-field';
    const caption = document.createElement('span');
    caption.className = 'botcontrol-field-label';
    caption.textContent = `${label} (detik · 1–20)`;
    const select = document.createElement('select');
    select.className = `botcontrol-delay-${field === 'delayMinSeconds' ? 'min' : 'max'}`;
    select.dataset.userId = userId;
    for (let second = 1; second <= 20; second += 1) {
      const option = document.createElement('option');
      option.value = String(second);
      option.textContent = `${second} detik`;
      select.append(option);
    }
    select.value = String(field === 'delayMinSeconds' ? draft.delayMinSeconds : draft.delayMaxSeconds);
    wrap.append(caption, select);
    delayRow.append(wrap);
  }
  section.append(delayRow);

  const reactionLabel = document.createElement('label');
  reactionLabel.className = 'botcontrol-reaction-label';
  const reaction = document.createElement('input');
  reaction.type = 'checkbox';
  reaction.className = 'botcontrol-auto-reaction';
  reaction.dataset.userId = userId;
  const reactionText = document.createElement('span');
  reactionText.textContent = 'Reaksi emoji otomatis — hanya berjalan pada mode Read Only + ReadSW. Reaksi akan terlihat oleh pemilik story.';
  reactionLabel.append(reaction, reactionText);
  section.append(reactionLabel);

  const emojiLabel = document.createElement('span');
  emojiLabel.className = 'botcontrol-field-label';
  emojiLabel.textContent = 'Emoji reaksi — klik emoji untuk mengaktifkan atau menonaktifkan';
  const emojiModeLabel = document.createElement('span');
  emojiModeLabel.className = 'botcontrol-field-label';
  emojiModeLabel.textContent = 'Mode emoji aktif';
  const emojiModeRow = document.createElement('div');
  emojiModeRow.className = 'emoji-mode-row botcontrol-emoji-mode-row';
  emojiModeRow.setAttribute('role', 'group');
  emojiModeRow.setAttribute('aria-label', 'Mode emoji aktif');
  for (const [value, label] of [['single', 'Single saja'], ['gabung', 'Gabung saja'], ['both', 'Keduanya']]) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'emoji-mode-button';
    pill.dataset.botcontrolEmojiMode = value;
    pill.dataset.userId = userId;
    pill.textContent = label;
    emojiModeRow.append(pill);
  }
  const grid = document.createElement('div');
  grid.className = 'botcontrol-emoji-grid';
  section.append(emojiLabel, emojiModeLabel, emojiModeRow, grid);

  const addRow = document.createElement('div');
  addRow.className = 'botcontrol-emoji-add-row';
  const addInput = document.createElement('input');
  addInput.type = 'text';
  addInput.className = 'botcontrol-emoji-new';
  addInput.placeholder = 'Tempel emoji baru, pisahkan dengan koma';
  addInput.setAttribute('aria-label', 'Emoji baru');
  const addButton = document.createElement('button');
  addButton.type = 'button';
  addButton.className = 'button button-secondary botcontrol-emoji-add';
  addButton.dataset.userId = userId;
  addButton.textContent = '＋ Tambah emoji';
  addRow.append(addInput, addButton);
  const addHint = document.createElement('small');
  addHint.className = 'member-admin-hint';
  addHint.textContent = 'Bisa tempel banyak emoji sekaligus: satu per baris atau pisahkan dengan koma. Emoji baru langsung dipilih dan disimpan ke akun ini.';
  section.append(addRow, addHint);

  const saveRow = document.createElement('div');
  saveRow.className = 'botcontrol-save-row';
  const saveButton = document.createElement('button');
  saveButton.type = 'button';
  saveButton.className = 'button button-primary botcontrol-settings-save';
  saveButton.dataset.botcontrolSettingsSave = 'true';
  saveButton.dataset.userId = userId;
  saveButton.textContent = 'Simpan pengaturan';
  const feedback = document.createElement('p');
  feedback.className = 'botcontrol-settings-feedback';
  feedback.setAttribute('role', 'status');
  saveRow.append(saveButton, feedback);
  section.append(saveRow);
  const saveHint = document.createElement('small');
  saveHint.className = 'member-admin-hint';
  saveHint.textContent = 'Read Only menandai story sebagai dilihat tanpa emoji. Read Only + ReadSW bisa mengirim emoji pilihan setelah delay. Bot tidak menyimpan foto/video story.';
  section.append(saveHint);
  return section;
}

function buildBotControlCard(user) {
  const userId = String(user.id || user.username || '');
  const username = String(user.username || 'akun');
  const displayName = String(user.displayName || username);
  const detailId = `botcontrol-detail-${encodeURIComponent(userId)}`;
  const isOpen = userId === expandedBotControlUserId;
  const canManageTarget = currentUser?.role === 'admin'
    && (user.isMainAdmin !== true || currentUser.isMainAdmin === true);
  const pairingStatus = pairingLabels[user.whatsappStatus] || 'Belum tertaut';
  const roleLabel = user.isMainAdmin ? 'Admin Utama' : user.role === 'admin' ? 'Admin' : 'Member';
  const article = document.createElement('article');
  article.className = `member-account-item${isOpen ? ' is-open' : ''}${user.isMainAdmin ? ' is-main-admin' : ''}${!user.isMainAdmin && user.role === 'admin' ? ' is-admin' : ''}`;
  // Data filter Kontrol Bot memakai field yang sama dengan chip status di
  // atas, supaya hitungan pil selalu sama dengan yang terlihat di kartu.
  article.dataset.memberRole = user.role === 'admin' ? 'admin' : 'member';
  article.dataset.memberBot = user.workerStatus === 'running' ? 'running' : 'stopped';
  article.dataset.memberWa = user.whatsappStatus === 'linked' ? 'linked' : 'unlinked';
  article.dataset.memberSearch = [username, displayName, user.email || ''].join(' ').toLowerCase();

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'member-account-toggle';
  toggle.dataset.botcontrolToggle = 'true';
  toggle.dataset.userId = userId;
  toggle.dataset.username = username;
  toggle.setAttribute('aria-expanded', String(isOpen));
  toggle.setAttribute('aria-controls', detailId);
  toggle.setAttribute('aria-label', `${isOpen ? 'Tutup' : 'Buka'} kontrol bot @${username}`);

  const topRow = document.createElement('span');
  topRow.className = 'member-account-top-row';
  const identity = document.createElement('span');
  identity.className = 'member-account-identity';
  const avatarImage = document.createElement('img');
  avatarImage.className = 'member-account-avatar';
  avatarImage.width = 44;
  avatarImage.height = 44;
  avatarImage.loading = 'lazy';
  avatarImage.decoding = 'async';
  avatarImage.alt = `Avatar ${roleLabel} ${displayName}`;
  const selectedAvatar = String(user.avatar || 'avatar-01');
  if (selectedAvatar === 'uploaded') {
    const version = encodeURIComponent(user.avatarUpdatedAt || '');
    avatarImage.src = `/api/admin/user-avatar?userId=${encodeURIComponent(userId)}&v=${version}`;
  } else {
    avatarImage.src = avatarPresetSrc(selectedAvatar);
  }
  avatarImage.addEventListener('error', () => { avatarImage.src = '/avatars/avatar-01.webp'; }, { once: true });
  const identityText = document.createElement('span');
  identityText.className = 'member-account-identity-text';
  const name = document.createElement('strong');
  name.textContent = displayName;
  const handle = document.createElement('small');
  handle.textContent = `@${username}`;
  identityText.append(name, handle);
  identity.append(avatarImage, identityText);
  const control = document.createElement('span');
  control.className = 'member-account-control';
  const controlLabel = document.createElement('span');
  controlLabel.className = 'member-account-toggle-label';
  controlLabel.textContent = isOpen ? 'Tutup kontrol' : 'Kontrol bot';
  const chevron = document.createElement('span');
  chevron.className = 'member-account-chevron';
  chevron.setAttribute('aria-hidden', 'true');
  chevron.textContent = '⌄';
  control.append(controlLabel, chevron);
  topRow.append(identity, control);

  const statusRow = document.createElement('span');
  statusRow.className = 'member-account-statuses';
  const chips = [
    { text: roleLabel, icon: user.isMainAdmin ? 'crown' : null, className: `member-account-chip is-role${user.role === 'admin' ? ' is-admin' : ''}${user.isMainAdmin ? ' is-main-admin' : ''}`, title: user.isMainAdmin ? 'Admin Utama — akun admin dari config.json (WILYKUN), bukan admin biasa.' : null },
    ...(user.role !== 'admin' && user.banned ? [{ text: 'Diblokir', className: 'member-account-chip is-danger' }] : []),
    { text: user.panelActive ? 'Pemilik · Online' : 'Pemilik · Tidak aktif', className: `member-account-chip ${user.panelActive ? 'is-positive' : 'is-muted'}`, title: 'Status Online memakai heartbeat sesi panel dalam 75 detik terakhir; ini bukan status presence WhatsApp.' },
    { text: `WA · ${pairingStatus}`, className: `member-account-chip ${user.whatsappStatus === 'linked' ? 'is-positive' : user.whatsappStatus === 'failed' ? 'is-warning' : 'is-muted'}` },
    { text: `Bot WhatsApp · ${user.workerStatus === 'running' ? 'Berjalan' : user.workerStatus === 'waiting' ? 'Menunggu' : 'Berhenti'}`, className: `member-account-chip ${user.workerStatus === 'running' ? 'is-positive' : user.workerStatus === 'waiting' ? 'is-warning' : 'is-muted'}` },
    { text: `Mode · ${user.featureStats?.modeLabel || 'Mode belum dipilih'}`, className: `member-account-chip ${user.featureStats?.modeLabel && user.featureStats.modeLabel !== 'Mode belum dipilih' ? 'is-positive' : 'is-muted'}` },
    { runtime: true, className: `member-account-chip ${user.workerStatus === 'running' ? 'is-positive' : 'is-muted'}` },
  ];
  chips.forEach((chipInfo) => {
    const chip = document.createElement('span');
    chip.className = chipInfo.className;
    if (chipInfo.runtime) {
      if (user.workerStatus === 'running') {
        chip.dataset.workerRuntime = String(user.workerStartedAt || '');
        chip.dataset.runtimePrefix = 'Runtime bot';
        chip.textContent = `Runtime bot · ${formatWorkerRuntime(user.workerStartedAt)}`;
      } else {
        chip.textContent = `Runtime bot · ${user.workerStatus === 'waiting' ? 'menunggu' : 'tidak aktif'}`;
      }
    } else if (chipInfo.icon) {
      chip.append(createMemberIcon(chipInfo.icon), document.createTextNode(chipInfo.text));
    } else {
      chip.textContent = chipInfo.text;
    }
    if (chipInfo.title) chip.title = chipInfo.title;
    statusRow.append(chip);
  });
  toggle.append(topRow, statusRow);

  const details = document.createElement('div');
  details.id = detailId;
  details.className = 'member-account-details';
  details.hidden = !isOpen;
  if (canManageTarget) {
    const adminPanel = document.createElement('section');
    adminPanel.className = 'member-admin-panel';
    const heading = document.createElement('div');
    heading.className = 'member-admin-heading';
    const title = document.createElement('strong');
    title.textContent = `Kontrol bot · @${username}`;
    const accountState = document.createElement('span');
    accountState.className = `member-admin-status${user.banned ? ' is-banned' : ''}`;
    accountState.textContent = user.banned ? 'Akun diblokir' : 'Akun aktif';
    heading.append(title, accountState);
    const note = document.createElement('p');
    note.className = 'member-admin-note';
    note.textContent = 'Admin dapat memantau dan mengelola bot, tetapi tidak masuk sebagai member. Pemilik akun menautkan WhatsApp sendiri.';
    const botActions = document.createElement('div');
    botActions.className = 'member-admin-actions';
    const addControlButton = (label, action, disabled = false, variant = '') => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `button member-admin-button ${variant}`.trim();
      button.dataset.botcontrolAction = action;
      button.dataset.userId = userId;
      button.textContent = label;
      button.disabled = disabled;
      botActions.append(button);
    };
    const linked = user.whatsappStatus === 'linked';
    const hasWorker = user.workerStatus === 'running' || user.workerStatus === 'waiting' || user.botAutoStart === true || user.hasBotProfile === true;
    addControlButton('Nyalakan bot', 'bot-start', user.banned || !linked || user.workerStatus === 'running', 'button-primary');
    addControlButton('Restart bot', 'bot-restart', user.banned || !linked || user.workerStatus !== 'running', 'button-secondary');
    addControlButton('Matikan bot', 'bot-stop', !hasWorker, 'button-secondary');
    addControlButton('Hapus sesi WhatsApp', 'bot-session-delete', !linked && !hasWorker, 'button-danger');
    const controlsNote = document.createElement('small');
    controlsNote.className = 'member-admin-hint';
    controlsNote.textContent = linked ? 'Nyalakan/restart memakai konfigurasi member. Hapus sesi memutus WhatsApp — pemilik akun harus menautkan ulang dari akunnya sendiri.' : 'Nyalakan/restart tersedia setelah member menautkan WhatsApp dari akunnya sendiri.';
    const stateNote = document.createElement('p');
    stateNote.className = `member-admin-account-state${user.banned ? ' is-banned' : ''}`;
    stateNote.textContent = user.banned
      ? `Diblokir${user.bannedAt ? ` sejak ${prettyDateTime(user.bannedAt)}` : ''}${user.banReason ? ` · alasan: ${user.banReason}` : ''}. Bot/Online 24 Jam dimatikan; tautan WhatsApp tidak dihapus.`
      : 'Akun aktif. Admin tidak melihat kata sandi, kode pairing, atau isi percakapan.';
    const draft = botControlSettingsDrafts.get(userId) || normalizeBotControlSettings(user.botSettings, user.emojiModeDefault);
    botControlSettingsDrafts.set(userId, draft);
    const settingsSection = buildBotControlSettings(user, draft);
    adminPanel.append(heading, note, botActions, controlsNote, stateNote, settingsSection);
    details.append(adminPanel);
    syncBotControlSettingsCard(adminPanel, draft);
  } else {
    const note = document.createElement('p');
    note.className = 'member-admin-note';
    note.textContent = user.isMainAdmin
      ? 'Akun Admin Utama hanya bisa dikontrol oleh Admin Utama.'
      : 'Akun ini tidak dapat dikontrol oleh admin biasa.';
    details.append(note);
  }
  article.append(toggle, details);
  return article;
}

async function loadBotControlUsers() {
  const list = document.querySelector('#botcontrol-users');
  if (!list || currentUser?.role !== 'admin') return;
  try {
    const data = await api('/api/admin/users');
    const users = Array.isArray(data.users) ? data.users : [];
    // Pemisah Admin dan Member seperti halaman Member, dan di tiap kelompok
    // bot yang jalan dengan runtime terbaru paling atas (realtime, ikut
    // diperbarui tiap poll 15 detik) — urutan yang sama dipakai halaman
    // Member lewat sortAdminUsersByRuntime.
    const groups = [
      { key: 'admin', title: 'Admin', users: sortAdminUsersByRuntime(users.filter((user) => user.role === 'admin')) },
      { key: 'member', title: 'Member', users: sortAdminUsersByRuntime(users.filter((user) => user.role !== 'admin')) },
    ];
    list.replaceChildren();
    for (const group of groups) {
      if (!group.users.length) continue;
      const groupSection = document.createElement('section');
      groupSection.className = 'member-account-group';
      groupSection.setAttribute('aria-label', `${group.title}, ${group.users.length} akun`);
      const groupHeading = document.createElement('div');
      groupHeading.className = 'member-account-group-heading';
      const groupTitle = document.createElement('h3');
      groupTitle.textContent = group.title;
      const groupCount = document.createElement('span');
      groupCount.textContent = `${group.users.length} akun`;
      groupHeading.append(groupTitle, groupCount);
      groupSection.append(groupHeading);
      for (const user of group.users) groupSection.append(buildBotControlCard(user));
      list.append(groupSection);
    }
    if (users.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'member-list-empty';
      empty.textContent = 'Belum ada akun terdaftar.';
      list.append(empty);
    }
    updateBotControlFilterCounts();
    applyBotControlFilter();
    document.querySelector('#botcontrol-updated').textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date())} WIB`;
  } catch (error) {
    if (error.status === 401) showAuth();
  }
}

function startBotControlUsersPolling() {
  if (botControlUsersTimer) return;
  botControlUsersTimer = window.setInterval(() => {
    if (activeWorkspacePage === 'botcontrol' && document.visibilityState === 'visible') void loadBotControlUsers();
  }, 15000);
}

// DATA_AKUN: daftar data akun (admin saja) — email, nama pengguna, sandi
// sementara + tanggal-tanggalnya, akurat realtime. Sandi utama TIDAK PERNAH
// ditampilkan (hanya hash). Member tidak bisa membuka halaman ini (terkunci).
let dataAkunTimer = null;
const DATA_AKUN_ICONS = {
  mail: '<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="m22 6-10 7L2 6"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9"/><path d="m17 4 3 3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
};
function dataAkunIcon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = DATA_AKUN_ICONS[name] || '';
  return svg;
}
function dataAkunAvatarSrc(account) {
  if (account.avatar === 'uploaded') return `/api/admin/user-avatar?userId=${encodeURIComponent(account.id)}&v=${encodeURIComponent(account.avatarUpdatedAt || '')}`;
  return avatarPresetSrc(account.avatar);
}
function dataAkunCopyButton(text, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'data-akun-copy';
  button.dataset.copyText = text;
  button.title = `Salin ${label}`;
  button.setAttribute('aria-label', `Salin ${label}`);
  button.append(dataAkunIcon('copy'), document.createTextNode('Salin'));
  return button;
}
function dataAkunRow(icon, label, valueText, copyLabel) {
  const row = document.createElement('div');
  row.className = 'data-akun-row';
  const term = document.createElement('dt');
  term.append(dataAkunIcon(icon), document.createTextNode(label));
  const value = document.createElement('dd');
  const text = document.createElement('span');
  text.className = 'data-akun-value';
  text.textContent = valueText;
  value.append(text);
  if (copyLabel && valueText && valueText !== '—' && valueText !== 'Belum ada') value.append(dataAkunCopyButton(valueText, copyLabel));
  row.append(term, value);
  return row;
}
function buildDataAkunCard(account) {
  // Tiap akun adalah spoiler (details/summary): yang tampil hanya foto,
  // nama, dan lencana peran; baris data (termasuk sandi sementara) baru
  // terlihat saat akun dibuka. Membuka satu akun menutup akun lain
  // (akordeon) supaya halaman tetap rapi dan sandi sementara tidak
  // terpampang semua sekaligus.
  const card = document.createElement('details');
  card.className = `data-akun-card${account.isMainAdmin ? ' is-main-admin' : ''}${!account.isMainAdmin && account.role === 'admin' ? ' is-admin' : ''}`;
  card.dataset.search = `${account.displayName || ''} ${account.username || ''} ${account.email || ''}`.toLowerCase();
  // Penanda isi tiap kolom — dipakai filter kategori (Email, Nama pengguna,
  // Sandi sementara, dst.): '1' kalau kolom itu ada isinya, '0' kalau kosong.
  card.dataset.hasEmail = account.email ? '1' : '0';
  card.dataset.hasUsername = account.username ? '1' : '0';
  card.dataset.hasTemp = account.tempPassword ? '1' : '0';
  card.dataset.hasTempAt = account.tempPasswordAt ? '1' : '0';
  card.dataset.hasChanged = account.passwordChangedAt ? '1' : '0';
  card.dataset.hasReset = account.resetAt ? '1' : '0';
  card.dataset.hasMain = account.mustChangePassword === true ? '0' : '1';
  const head = document.createElement('summary');
  head.className = 'data-akun-card-head';
  const avatar = document.createElement('img');
  avatar.className = 'data-akun-avatar';
  avatar.src = dataAkunAvatarSrc(account);
  avatar.alt = '';
  avatar.loading = 'lazy';
  // Foto unggahan yang gagal dimuat (mis. file rusak) jatuh ke avatar bawaan
  // supaya PP tidak pernah jadi ikon gambar rusak — sama seperti Daftar Member.
  avatar.addEventListener('error', () => { avatar.src = '/avatars/avatar-01.webp'; }, { once: true });
  const identity = document.createElement('div');
  identity.className = 'data-akun-identity';
  const name = document.createElement('strong');
  name.textContent = account.displayName || account.username;
  const handle = document.createElement('span');
  handle.textContent = `@${account.username}`;
  identity.append(name, handle);
  const role = document.createElement('span');
  role.className = `data-akun-role${account.isMainAdmin ? ' is-main' : account.role === 'admin' ? ' is-admin' : ''}`;
  role.textContent = chatRoleLabel(account);
  const chevron = document.createElement('span');
  chevron.className = 'data-akun-chevron';
  chevron.setAttribute('aria-hidden', 'true');
  chevron.textContent = '⌄';
  head.append(avatar, identity, role, chevron);
  const rows = document.createElement('dl');
  rows.className = 'data-akun-rows';
  rows.append(
    dataAkunRow('mail', 'Email', account.email || '—', 'email'),
    dataAkunRow('user', 'Nama pengguna', `@${account.username}`, 'nama pengguna'),
    dataAkunRow('key', 'Sandi sementara', account.tempPassword || 'Belum ada', 'sandi sementara'),
    dataAkunRow('clock', 'Sandi sementara diminta', account.tempPasswordAt ? formatServerDateTime(account.tempPasswordAt) : '—'),
    dataAkunRow('calendar', 'Sandi terakhir diganti', account.passwordChangedAt ? formatServerDateTime(account.passwordChangedAt) : '—'),
    dataAkunRow('check', 'Reset selesai', account.resetAt ? formatServerDateTime(account.resetAt) : '—'),
  );
  const hashRow = document.createElement('div');
  hashRow.className = 'data-akun-row';
  const hashTerm = document.createElement('dt');
  hashTerm.append(dataAkunIcon('lock'), document.createTextNode('Sandi utama'));
  const hashValue = document.createElement('dd');
  const hashNote = document.createElement('span');
  hashNote.className = 'data-akun-value data-akun-hash-note';
  hashNote.textContent = 'Tidak dapat ditampilkan (tersimpan sebagai hash keamanan)';
  hashValue.append(hashNote);
  hashRow.append(hashTerm, hashValue);
  rows.append(hashRow);
  card.append(head, rows);
  return card;
}
async function loadDataAkun() {
  const list = document.querySelector('#data-akun-list');
  if (!list || currentUser?.role !== 'admin') return;
  try {
    const data = await api('/api/admin/data-akun');
    const accounts = Array.isArray(data.accounts) ? data.accounts : [];
    const groups = [
      { key: 'admin', title: 'Admin', accounts: accounts.filter((account) => account.role === 'admin') },
      { key: 'member', title: 'Member', accounts: accounts.filter((account) => account.role !== 'admin') },
    ];
    list.replaceChildren();
    for (const group of groups) {
      if (!group.accounts.length) continue;
      const groupSection = document.createElement('section');
      groupSection.className = 'data-akun-group';
      groupSection.setAttribute('aria-label', `${group.title}, ${group.accounts.length} akun`);
      const groupHeading = document.createElement('div');
      groupHeading.className = 'data-akun-group-heading';
      const groupTitle = document.createElement('h3');
      groupTitle.textContent = group.title;
      const groupCount = document.createElement('span');
      groupCount.textContent = `${group.accounts.length} akun`;
      groupHeading.append(groupTitle, groupCount);
      groupSection.append(groupHeading);
      for (const account of group.accounts) groupSection.append(buildDataAkunCard(account));
      list.append(groupSection);
    }
    if (!accounts.length) {
      const empty = document.createElement('p');
      empty.className = 'data-akun-empty';
      empty.textContent = 'Belum ada akun terdaftar.';
      list.append(empty);
    }
    updateDataAkunFilterCounts();
    applyDataAkunFilter();
    document.querySelector('#data-akun-updated').textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date())} WIB`;
  } catch (error) {
    if (error.status === 401) showAuth();
  }
}
function startDataAkunPolling() {
  if (dataAkunTimer) return;
  dataAkunTimer = window.setInterval(() => {
    if (activeWorkspacePage === 'data-akun' && document.visibilityState === 'visible') void loadDataAkun();
  }, 15000);
}
// Filter kategori DATA_AKUN: tiap tombol menyaring akun yang punya isi di
// kolom itu (mis. "Sandi sementara" = akun yang punya sandi sementara).
// "Sandi utama" = akun yang memakai sandi utamanya (tidak wajib ganti sandi).
// Jumlah di tiap tombol = jumlah akun yang cocok (Semua = jumlah akun total).
let dataAkunFilter = 'all';
let dataAkunQuery = '';
function dataAkunFilterCounts(accounts) {
  return {
    all: accounts.length,
    email: accounts.filter((account) => account.email).length,
    username: accounts.filter((account) => account.username).length,
    temp: accounts.filter((account) => account.tempPassword).length,
    'temp-at': accounts.filter((account) => account.tempPasswordAt).length,
    changed: accounts.filter((account) => account.passwordChangedAt).length,
    reset: accounts.filter((account) => account.resetAt).length,
    main: accounts.filter((account) => account.mustChangePassword !== true).length,
  };
}
function updateDataAkunFilterCounts() {
  const cards = [...document.querySelectorAll('#data-akun-list .data-akun-card')];
  const accounts = cards.map((card) => ({
    email: card.dataset.hasEmail === '1',
    username: card.dataset.hasUsername === '1',
    tempPassword: card.dataset.hasTemp === '1',
    tempPasswordAt: card.dataset.hasTempAt === '1',
    passwordChangedAt: card.dataset.hasChanged === '1',
    resetAt: card.dataset.hasReset === '1',
    mustChangePassword: card.dataset.hasMain !== '1',
  }));
  const counts = dataAkunFilterCounts(accounts);
  document.querySelectorAll('[data-data-akun-filters] [data-filter-count]').forEach((countEl) => {
    const key = countEl.dataset.filterCount;
    if (Object.hasOwn(counts, key)) countEl.textContent = String(counts[key]);
  });
}
function dataAkunCardMatches(card) {
  if (dataAkunFilter === 'email' && card.dataset.hasEmail !== '1') return false;
  if (dataAkunFilter === 'username' && card.dataset.hasUsername !== '1') return false;
  if (dataAkunFilter === 'temp' && card.dataset.hasTemp !== '1') return false;
  if (dataAkunFilter === 'temp-at' && card.dataset.hasTempAt !== '1') return false;
  if (dataAkunFilter === 'changed' && card.dataset.hasChanged !== '1') return false;
  if (dataAkunFilter === 'reset' && card.dataset.hasReset !== '1') return false;
  if (dataAkunFilter === 'main' && card.dataset.hasMain !== '1') return false;
  if (!dataAkunQuery) return true;
  return (card.dataset.search || '').includes(dataAkunQuery);
}
function applyDataAkunFilter() {
  const cards = [...document.querySelectorAll('#data-akun-list .data-akun-card')];
  let visible = 0;
  cards.forEach((card) => {
    const match = dataAkunCardMatches(card);
    card.classList.toggle('hidden', !match);
    if (match) visible += 1;
  });
  // Pemisah kelompok ikut hilang bila semua kartunya terfilter.
  for (const groupSection of document.querySelectorAll('#data-akun-list .data-akun-group')) {
    const groupVisible = [...groupSection.querySelectorAll('.data-akun-card')].some((card) => !card.classList.contains('hidden'));
    groupSection.toggleAttribute('hidden', !groupVisible);
  }
  document.querySelector('#data-akun-filter-empty')?.toggleAttribute('hidden', !(cards.length > 0 && visible === 0));
}
document.querySelector('#data-akun-search')?.addEventListener('input', (event) => {
  dataAkunQuery = String(event.target.value || '').trim().toLowerCase();
  applyDataAkunFilter();
});
document.querySelector('[data-data-akun-filters]')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-data-akun-filter]');
  if (!button) return;
  dataAkunFilter = button.dataset.dataAkunFilter;
  document.querySelectorAll('[data-data-akun-filters] .filter-pill').forEach((pill) => {
    const active = pill === button;
    pill.classList.toggle('is-active', active);
    pill.setAttribute('aria-pressed', String(active));
  });
  applyDataAkunFilter();
});
document.querySelector('#data-akun-list')?.addEventListener('toggle', (event) => {
  // Akordeon: membuka satu akun menutup akun lain yang sedang terbuka.
  const opened = event.target;
  if (opened.tagName === 'DETAILS' && opened.open) {
    document.querySelectorAll('#data-akun-list .data-akun-card[open]').forEach((card) => {
      if (card !== opened) card.open = false;
    });
  }
}, true);
document.querySelector('#data-akun-list')?.addEventListener('click', async (event) => {
  const button = event.target.closest('.data-akun-copy');
  if (!button) return;
  try {
    await navigator.clipboard.writeText(button.dataset.copyText || '');
    showToast('Disalin.');
  } catch {
    showToast('Tidak bisa menyalin otomatis — salin manual.');
  }
});

botControlUsersList?.addEventListener('click', async (event) => {
  const actionButton = event.target.closest('[data-botcontrol-action]');
  if (actionButton && botControlUsersList.contains(actionButton)) {
    const action = actionButton.dataset.botcontrolAction;
    const userId = actionButton.dataset.userId;
    const article = actionButton.closest('.member-account-item');
    const username = article?.querySelector('[data-botcontrol-toggle]')?.dataset.username || 'member';
    const confirmations = {
      'bot-start': { title: `Start bot @${username}?`, message: 'Bot memakai pengaturan tersimpan dan dapat membaca status serta mengirim reaksi bila mode itu aktif. Lanjut hanya jika kamu berwenang.', confirmLabel: 'Start bot' },
      'bot-restart': { title: `Restart bot @${username}?`, message: 'Bot berjalan kembali dengan pengaturan tersimpan. Lanjut hanya jika kamu berwenang.', confirmLabel: 'Restart bot' },
      'bot-stop': { title: `Matikan bot @${username}?`, message: 'Koneksi WhatsApp tetap tertaut. Lanjut hanya jika kamu berwenang.', confirmLabel: 'Matikan bot', danger: true },
      'bot-session-delete': { title: `Hapus sesi WhatsApp @${username}?`, message: 'Koneksi WhatsApp terputus dan sesi di server dihapus. Pemilik akun harus menautkan WhatsApp lagi dari akunnya sendiri. Lanjut hanya jika kamu berwenang.', confirmLabel: 'Hapus sesi', danger: true },
    };
    if (!(await showConfirm(confirmations[action] || { title: 'Lanjutkan tindakan admin ini?', message: 'Tindakan ini akan langsung dijalankan.', confirmLabel: 'Lanjutkan' }))) return;
    const actionButtons = [...(article?.querySelectorAll('[data-botcontrol-action]') || [])];
    actionButtons.forEach((button) => { button.disabled = true; });
    try {
      if (action === 'bot-session-delete') {
        await api('/api/admin/users/session/delete', {
          method: 'POST',
          body: JSON.stringify({ userId, confirm: true }),
        });
        showToast(`Sesi WhatsApp @${username} dihapus. Pemilik akun harus menautkan ulang.`);
      } else {
        const botAction = action.slice('bot-'.length);
        const result = await api('/api/admin/users/bot', {
          method: 'POST',
          body: JSON.stringify({ userId, action: botAction, confirmActivity: botAction !== 'stop' }),
        });
        showToast(`Kontrol bot ${botAction} berhasil. Worker: ${result.workerStatus === 'running' ? 'berjalan' : 'berhenti'}.`);
      }
      await loadBotControlUsers();
    } catch (error) {
      if (error.status === 401) showAuth();
      else showToast(error.message);
      actionButtons.forEach((button) => { button.disabled = false; });
    }
    return;
  }
  // Editor pengaturan fitur: mode, Online 24 Jam, delay, emoji — draf per akun dijaga supaya tidak hilang saat daftar diperbarui.
  const settingsSection = event.target.closest('.botcontrol-settings');
  if (settingsSection && botControlUsersList.contains(settingsSection)) {
    const article = settingsSection.closest('.member-account-item');
    const userId = settingsSection.dataset.userId || '';
    const draft = botControlSettingsDrafts.get(userId);
    const feedback = settingsSection.querySelector('.botcontrol-settings-feedback');
    const setFeedback = (type, text) => { if (feedback) { feedback.textContent = text; feedback.className = `botcontrol-settings-feedback${type ? ` is-${type}` : ''}`; } };
    if (article && draft) {
      const modeButton = event.target.closest('[data-botcontrol-mode]');
      if (modeButton) {
        draft.mode = modeButton.dataset.botcontrolMode;
        if (draft.mode !== 'readonly_readsw') draft.autoReaction = false;
        syncBotControlSettingsCard(article, draft);
        return;
      }
      const onlineButton = event.target.closest('[data-botcontrol-online24]');
      if (onlineButton) {
        draft.online24 = !draft.online24;
        syncBotControlSettingsCard(article, draft);
        return;
      }
      const emojiModeButton = event.target.closest('[data-botcontrol-emoji-mode]');
      if (emojiModeButton) {
        draft.emojiMode = normalizeEmojiMode(emojiModeButton.dataset.botcontrolEmojiMode);
        syncBotControlSettingsCard(article, draft);
        return;
      }
      const emojiChoice = event.target.closest('.botcontrol-emoji-choice');
      if (emojiChoice) {
        const emoji = emojiChoice.dataset.emoji;
        if (draft.emojiPool.includes(emoji)) draft.emojiPool = draft.emojiPool.filter((item) => item !== emoji);
        else draft.emojiPool.push(emoji);
        syncBotControlSettingsCard(article, draft);
        return;
      }
      const emojiRemove = event.target.closest('.botcontrol-emoji-remove');
      if (emojiRemove) {
        const emoji = emojiRemove.dataset.removeEmoji;
        draft.emojiOptions = draft.emojiOptions.filter((item) => item !== emoji);
        draft.emojiPool = draft.emojiPool.filter((item) => item !== emoji);
        // Hapus emoji bisa memicu peringatan (emoji habis), jadi sinkronkan
        // seluruh kartu — bukan hanya grid-nya.
        syncBotControlSettingsCard(article, draft);
        return;
      }
      const emojiAdd = event.target.closest('.botcontrol-emoji-add');
      if (emojiAdd) {
        const input = article.querySelector('.botcontrol-emoji-new');
        if (!input) return;
        const { entries, invalid, duplicateEntries } = parseEmojiInput(input.value);
        if (invalid.length) { setFeedback('error', `Entri tidak valid: ${invalid.join(' ')}`); return; }
        if (!entries.length) { setFeedback('error', 'Tempel minimal satu emoji atau teks reaksi dulu.'); return; }
        const newEntries = entries.filter((entry) => !draft.emojiOptions.includes(entry));
        const duplicateNames = [...new Set([...entries.filter((entry) => draft.emojiOptions.includes(entry)), ...duplicateEntries])];
        if (!newEntries.length) { setFeedback('error', `“${duplicateNames.join(', ')}” sudah ada, tidak ditambahkan lagi.`); return; }
        const singleNow = draft.emojiOptions.filter((entry) => !isGabungEmoji(entry)).length;
        const gabungNow = draft.emojiOptions.length - singleNow;
        const newSingles = newEntries.filter((entry) => !isGabungEmoji(entry)).length;
        if (singleNow + newSingles > 30) { setFeedback('error', 'Maksimal 30 emoji single per akun.'); return; }
        if (gabungNow + (newEntries.length - newSingles) > 30) { setFeedback('error', 'Maksimal 30 emoji gabung per akun.'); return; }
        for (const entry of entries) {
          if (!draft.emojiOptions.includes(entry)) draft.emojiOptions.push(entry);
          if (!draft.emojiPool.includes(entry)) draft.emojiPool.push(entry);
        }
        input.value = '';
        // Tambah emoji bisa mematikan peringatan, jadi sinkronkan seluruh kartu.
        syncBotControlSettingsCard(article, draft);
        setFeedback('success', `${newEntries.length} entri ditambahkan${duplicateNames.length ? `; duplikat “${duplicateNames.join(', ')}” ditolak` : ''} — tekan Simpan pengaturan.`);
        return;
      }
      const saveButton = event.target.closest('[data-botcontrol-settings-save]');
      if (saveButton) {
        const username = article.querySelector('[data-botcontrol-toggle]')?.dataset.username || 'member';
        const displayName = article.querySelector('.member-account-identity-text strong')?.textContent || username;
        draft.delayMinSeconds = Number(article.querySelector('.botcontrol-delay-min')?.value || draft.delayMinSeconds);
        draft.delayMaxSeconds = Number(article.querySelector('.botcontrol-delay-max')?.value || draft.delayMaxSeconds);
        if (!draft.mode) { setFeedback('error', 'Pilih mode dulu: Read Only atau Read Only + ReadSW.'); return; }
        if (draft.delayMinSeconds > draft.delayMaxSeconds) { setFeedback('error', 'Delay minimum harus kurang dari atau sama dengan delay maksimum.'); return; }
        const autoReaction = draft.mode === 'readonly_readsw' && draft.autoReaction;
        if (autoReaction && draft.emojiPool.length === 0) { setFeedback('error', 'Aktifkan minimal satu emoji atau matikan reaksi otomatis.'); return; }
        saveButton.disabled = true;
        setFeedback('info', 'Menyimpan pengaturan…');
        void (async () => {
          try {
            await api('/api/admin/users/bot-settings', {
              method: 'PUT',
              body: JSON.stringify({ userId, label: draft.label || `${displayName} bot`, mode: draft.mode, online24: draft.online24, storySettings: { autoReaction, delayMinSeconds: draft.delayMinSeconds, delayMaxSeconds: draft.delayMaxSeconds, randomDelay: true, emojiPoolVersion: 3, emojiMode: normalizeEmojiMode(draft.emojiMode), emojiOptions: draft.emojiOptions, emojiPool: draft.emojiPool } }),
            });
            botControlSettingsDrafts.delete(userId);
            showToast(`Pengaturan bot @${username} tersimpan.`);
            await loadBotControlUsers();
          } catch (error) {
            if (error.status === 401) showAuth();
            else setFeedback('error', error.message);
            saveButton.disabled = false;
          }
        })();
        return;
      }
    }
  }
  // Spoiler kontrol bot: membuka satu kartu menutup kartu lain secara otomatis.
  const trigger = event.target.closest('[data-botcontrol-toggle]');
  if (!trigger || !botControlUsersList.contains(trigger)) return;
  const shouldOpen = trigger.getAttribute('aria-expanded') !== 'true';
  expandedBotControlUserId = shouldOpen ? trigger.dataset.userId : null;
  botControlUsersList.querySelectorAll('.member-account-item').forEach((item) => {
    const button = item.querySelector('[data-botcontrol-toggle]');
    const panel = item.querySelector('.member-account-details');
    const isOpen = Boolean(shouldOpen && button === trigger);
    button?.setAttribute('aria-expanded', String(isOpen));
    button?.setAttribute('aria-label', `${isOpen ? 'Tutup' : 'Buka'} kontrol bot @${button?.dataset.username || ''}`);
    const label = button?.querySelector('.member-account-toggle-label');
    if (label) label.textContent = isOpen ? 'Tutup kontrol' : 'Kontrol bot';
    if (panel) panel.hidden = !isOpen;
    item.classList.toggle('is-open', isOpen);
  });
});

botControlUsersList?.addEventListener('change', (event) => {
  const select = event.target.closest('.botcontrol-delay-min, .botcontrol-delay-max');
  if (select && botControlUsersList.contains(select)) {
    const draft = botControlSettingsDrafts.get(select.dataset.userId || '');
    if (!draft) return;
    if (select.classList.contains('botcontrol-delay-min')) draft.delayMinSeconds = Number(select.value);
    else draft.delayMaxSeconds = Number(select.value);
    return;
  }
  const reaction = event.target.closest('.botcontrol-auto-reaction');
  if (reaction && botControlUsersList.contains(reaction)) {
    const draft = botControlSettingsDrafts.get(reaction.dataset.userId || '');
    if (draft) {
      draft.autoReaction = reaction.checked;
      // Ceklis reaksi ikut menentukan peringatan emoji, jadi kartu harus
      // disinkronkan lagi — tanpa ini peringatan tidak muncul saat ceklis dimatikan.
      const article = reaction.closest('.member-account-item');
      if (article) syncBotControlSettingsCard(article, draft);
    }
  }
});

let loginHistoryTimer = null;
let adminUsersTimer = null;
let presenceHeartbeatTimer = null;

// Notifikasi perubahan role di layar akun target: kartu modal rapi dengan
// ikon SVG, tampil realtime lewat heartbeat atau saat berikutnya membuka
// panel, sekali saja — ditutup berarti tercatat dibaca di server.
let roleNoticeShownAt = null;
function showRoleNotice(notice) {
  if (!notice?.at || roleNoticeShownAt === notice.at) return;
  if (document.querySelector('.role-notice-overlay')) return;
  roleNoticeShownAt = notice.at;
  const promote = notice.role === 'admin';
  const overlay = document.createElement('div');
  overlay.className = 'role-notice-overlay';
  const card = document.createElement('div');
  card.className = `role-notice-card ${promote ? 'is-promote' : 'is-demote'}`;
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-modal', 'true');
  const icon = document.createElement('span');
  icon.className = 'role-notice-icon';
  icon.innerHTML = promote
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 11.5 2 2 4-4.5"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></svg>';
  const eyebrow = document.createElement('span');
  eyebrow.className = 'role-notice-eyebrow';
  eyebrow.textContent = promote ? 'PERAN BARU' : 'PERUBAHAN PERAN';
  const title = document.createElement('h3');
  title.className = 'role-notice-title';
  title.textContent = promote ? 'Kamu sekarang Admin' : 'Kamu sekarang Member biasa';
  const text = document.createElement('p');
  text.className = 'role-notice-text';
  text.textContent = promote
    ? `${notice.byName || 'Admin Utama'} menjadikanmu Admin. Menu dan ruang admin langsung bisa kamu buka, tanpa perlu login ulang.`
    : `${notice.byName || 'Admin Utama'} menurunkan peranmu jadi Member biasa. Hak adminmu sudah tidak berlaku, akun dan botmu tetap jalan seperti biasa.`;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'role-notice-button';
  button.textContent = promote ? 'Siap' : 'Mengerti';
  const close = () => {
    document.removeEventListener('keydown', onKeyDown, true);
    overlay.remove();
    void api('/api/me/role-notice/ack', { method: 'POST', body: JSON.stringify({ at: notice.at }) }).catch(() => {});
  };
  const onKeyDown = (event) => { if (event.key === 'Escape') close(); };
  button.addEventListener('click', close);
  overlay.addEventListener('click', (event) => { if (event.target === overlay) close(); });
  document.addEventListener('keydown', onKeyDown, true);
  card.append(icon, eyebrow, title, text, button);
  overlay.append(card);
  document.body.append(overlay);
  button.focus();
}

// Role akun ini berubah oleh Admin Utama (Jadikan Admin / Turunkan jadi
// Member): terapkan langsung tanpa login ulang — label peran, warna nama,
// kunci menu admin, dan halaman admin yang sedang terbuka.
function applyOwnRoleChange(role, isMainAdmin) {
  if (!currentUser || !role || currentUser.role === role) return;
  currentUser = { ...currentUser, role, isMainAdmin: Boolean(isMainAdmin) };
  const isAdmin = role === 'admin';
  for (const [navSelector, pageSelector] of [['#backup-nav', '#backup'], ['#data-akun-nav', '#data-akun'], ['#botcontrol-nav', '#botcontrol']]) {
    const nav = document.querySelector(navSelector);
    nav?.classList.toggle('nav-item-locked', !isAdmin);
    nav?.setAttribute('aria-disabled', String(!isAdmin));
    document.querySelector(pageSelector)?.classList.toggle('hidden', !isAdmin);
  }
  const sidebarRole = document.querySelector('#sidebar-account-role');
  if (sidebarRole) sidebarRole.textContent = isAdmin ? 'ADMIN' : 'MEMBER';
  const accountRole = document.querySelector('#account-role');
  if (accountRole) accountRole.textContent = isAdmin ? 'Administrator' : 'Pengguna';
  const ownNameColor = chatRoleNameColor(currentUser);
  for (const selector of ['#welcome-name', '#top-user-name', '#profile-display-title', '#sidebar-account-username', '#profile-name']) {
    const el = document.querySelector(selector);
    if (el) el.style.color = ownNameColor;
  }
  chatLastRenderedSignature = '';
  void loadChatMessages();
  void loadAdminUsers();
  if (!isAdmin && ['backup', 'data-akun', 'botcontrol'].includes(activeWorkspacePage)) {
    setWorkspacePage('profile');
  }
}

async function sendPresenceHeartbeat() {
  if (!currentUser || document.visibilityState !== 'visible' || appView.classList.contains('hidden')) return;
  try {
    const result = await api('/api/me/heartbeat', { method: 'POST', body: '{}' });
    syncAccountActivityLoginBadge(result?.latestLoginAt);
    applyOwnRoleChange(result?.role, result?.isMainAdmin);
    showRoleNotice(result?.roleNotice);
    // Daftar member langsung dimuat ulang begitu heartbeat berhasil, jadi
    // status Pemilik milik sendiri mengikuti heartbeat tanpa menunggu
    // giliran polling 15 detik berikutnya.
    void loadAdminUsers();
  } catch (error) {
    if (error.status === 401) showAuth();
  }
}

function startPresenceHeartbeat() {
  if (presenceHeartbeatTimer) return;
  void sendPresenceHeartbeat();
  presenceHeartbeatTimer = setInterval(() => { void sendPresenceHeartbeat(); }, 25000);
}

// Saat tab kembali dibuka atau jendela kembali fokus, status kehadiran
// langsung disinkronkan ulang tanpa menunggu giliran interval berikutnya —
// tanpa ini, pengguna yang kembali dari tab lain bisa terlihat "Tidak aktif"
// sampai 40 detik walau tab panelnya tidak pernah ditutup.
function resyncPresenceOnReturn() {
  if (!currentUser || appView.classList.contains('hidden')) return;
  void sendPresenceHeartbeat();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') resyncPresenceOnReturn();
});
window.addEventListener('focus', resyncPresenceOnReturn);

const LOGIN_HISTORY_PAGE_SIZE = 5;
const LOGIN_HISTORY_PAGE_WINDOW = 3;
let loginHistoryPage = 1;
let loginHistoryEntries = [];

function renderLoginHistory() {
  const list = document.querySelector('#login-history-list');
  const pagination = document.querySelector('#login-history-pagination');
  if (!list || !pagination) return;

  const totalPages = Math.max(1, Math.ceil(loginHistoryEntries.length / LOGIN_HISTORY_PAGE_SIZE));
  loginHistoryPage = Math.min(Math.max(1, loginHistoryPage), totalPages);
  list.replaceChildren();
  pagination.replaceChildren();

  if (!loginHistoryEntries.length) {
    const item = document.createElement('li');
    item.textContent = 'Belum ada riwayat login.';
    list.append(item);
    pagination.classList.add('hidden');
    return;
  }

  const start = (loginHistoryPage - 1) * LOGIN_HISTORY_PAGE_SIZE;
  for (const entry of loginHistoryEntries.slice(start, start + LOGIN_HISTORY_PAGE_SIZE)) {
    const item = document.createElement('li');
    item.className = 'login-history-item';
    // Baris 'sesi ini' menampilkan aktivitas terakhir (lastSeenAt dari
    // heartbeat), bukan jam login — daftar di-refresh tiap 15 detik tapi
    // createdAt tidak pernah bergerak selama sesi berjalan.
    const shownAt = entry.current && entry.lastSeenAt ? entry.lastSeenAt : entry.createdAt;
    const time = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
    }).format(new Date(shownAt));
    const main = document.createElement('div');
    main.className = 'login-history-main';
    const title = document.createElement('strong');
    title.textContent = entry.deviceLabel;
    const meta = document.createElement('small');
    meta.textContent = `${time} WIB · ${entry.ip}`;
    main.append(title, meta);
    item.append(main);
    if (entry.current) {
      const badge = document.createElement('span');
      badge.className = 'login-current-badge';
      badge.textContent = 'sesi ini';
      item.append(badge);
    }
    list.append(item);
  }

  if (totalPages <= 1) {
    pagination.classList.add('hidden');
    return;
  }
  pagination.classList.remove('hidden');

  const addControl = (label, page, { disabled = false, current = false, ariaLabel = '' } = {}) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'login-history-page-button';
    button.textContent = label;
    button.disabled = disabled;
    if (current) button.setAttribute('aria-current', 'page');
    if (ariaLabel) button.setAttribute('aria-label', ariaLabel);
    button.addEventListener('click', () => {
      loginHistoryPage = page;
      renderLoginHistory();
    });
    pagination.append(button);
  };
  const addEllipsis = () => {
    const ellipsis = document.createElement('span');
    ellipsis.className = 'login-history-page-ellipsis';
    ellipsis.textContent = '…';
    ellipsis.setAttribute('aria-hidden', 'true');
    pagination.append(ellipsis);
  };

  addControl('‹', Math.max(1, loginHistoryPage - 1), {
    disabled: loginHistoryPage === 1,
    ariaLabel: 'Halaman sebelumnya',
  });
  const firstPage = Math.max(1, Math.min(loginHistoryPage - 1, totalPages - LOGIN_HISTORY_PAGE_WINDOW + 1));
  const lastPage = Math.min(totalPages, firstPage + LOGIN_HISTORY_PAGE_WINDOW - 1);
  if (firstPage > 1) addEllipsis();
  for (let page = firstPage; page <= lastPage; page += 1) {
    addControl(String(page), page, { current: page === loginHistoryPage, ariaLabel: `Halaman ${page}` });
  }
  if (lastPage < totalPages) addEllipsis();
  addControl('›', Math.min(totalPages, loginHistoryPage + 1), {
    disabled: loginHistoryPage === totalPages,
    ariaLabel: 'Halaman berikutnya',
  });
}

async function loadLoginHistory() {
  if (!document.querySelector('#login-history-list') || !currentUser) return;
  try {
    const result = await api('/api/me/logins');
    loginHistoryEntries = Array.isArray(result.logins) ? result.logins : [];
    const totalPages = Math.max(1, Math.ceil(loginHistoryEntries.length / LOGIN_HISTORY_PAGE_SIZE));
    if (loginHistoryPage > totalPages) loginHistoryPage = totalPages;
    renderLoginHistory();
  } catch {
    // Riwayat login tidak tersedia; dashboard tetap jalan.
  }
}
function startLoginHistoryPolling() {
  if (loginHistoryTimer) return;
  loginHistoryTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && currentUser && !appView.classList.contains('hidden')) void loadLoginHistory();
  }, 15000);
}

function startAdminUsersPolling() {
  if (adminUsersTimer) return;
  adminUsersTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && currentUser && !appView.classList.contains('hidden')) void loadAdminUsers();
  }, 15000);
}


function setPairingNotice(text, success = false, info = false) {
  const notice = document.querySelector('#pairing-notice');
  if (!notice) return;
  notice.textContent = text;
  notice.classList.toggle('hidden', !text);
  notice.classList.toggle('success', success);
  notice.classList.toggle('info', info);
}

function stopPairingCooldown() {
  clearInterval(pairingCooldownTimer);
  pairingCooldownTimer = null;
  pairingCooldownUntil = 0;
  const submit = document.querySelector('#pairing-submit');
  const retry = document.querySelector('#pairing-retry');
  if (submit && !submit.classList.contains('is-loading')) submit.disabled = false;
  if (retry) retry.disabled = false;
  document.querySelector('#pairing-notice')?.classList.remove('cooldown');
}

function startPairingCooldown(seconds) {
  const duration = Math.max(0, Math.ceil(Number(seconds) || 0));
  if (!duration) return stopPairingCooldown();
  clearInterval(pairingCooldownTimer);
  pairingCooldownUntil = Date.now() + duration * 1000;
  const submit = document.querySelector('#pairing-submit');
  const retry = document.querySelector('#pairing-retry');
  const notice = document.querySelector('#pairing-notice');
  if (submit) submit.disabled = true;
  if (retry) {
    retry.disabled = true;
    retry.classList.remove('hidden');
  }
  notice?.classList.add('cooldown');
  const tick = () => {
    const remaining = Math.max(0, Math.ceil((pairingCooldownUntil - Date.now()) / 1000));
    if (!remaining) {
      stopPairingCooldown();
      if (retry) retry.classList.add('hidden');
      setPairingNotice('Jeda keamanan selesai. Kamu bisa meminta pairing code lagi.', false, true);
      return;
    }
    const minutes = Math.floor(remaining / 60);
    const secondsPart = String(remaining % 60).padStart(2, '0');
    setPairingNotice(`Tunggu ${minutes}:${secondsPart} sebelum meminta pairing code lagi.`, false, true);
  };
  tick();
  pairingCooldownTimer = setInterval(tick, 250);
}

function setControlFeedback(id, kind, title, message) {
  const target = document.querySelector(`#${id}`);
  target.replaceChildren();
  if (!title && !message) {
    target.className = 'control-feedback hidden';
    return;
  }
  target.className = `control-feedback ${kind || 'info'}`;
  if (title) {
    const heading = document.createElement('strong');
    heading.textContent = title;
    target.append(heading);
  }
  if (message) {
    const detail = document.createElement('p');
    detail.textContent = message;
    target.append(detail);
  }
}

function renderBotWorkerUi(workerStatus, connectionStatus, workerStartedAt = null) {
  const row = document.querySelector('#bot-worker-state');
  const label = document.querySelector('#bot-worker-status');
  const detail = document.querySelector('#bot-worker-detail');
  const dot = document.querySelector('#bot-worker-dot');
  const start = document.querySelector('#bot-start');
  const restart = document.querySelector('#bot-restart');
  const stop = document.querySelector('#bot-stop');
  const summary = document.querySelector('.activity-summary');
  const summaryTitle = document.querySelector('#activity-summary-title');
  const summaryDescription = document.querySelector('#activity-summary-description');
  const summaryDot = document.querySelector('#activity-summary-dot');
  const online = connectionStatus === 'linked';
  const running = workerStatus === 'running';
  const runtime = document.querySelector('#bot-worker-runtime');
  if (runtime) runtime.dataset.workerRuntime = running ? String(workerStartedAt || '') : '';
  ensureWorkerRuntimeTicker();
  const supportedMode = selectedMode === 'readonly' || selectedMode === 'readonly_readsw';
  if (!row || !label || !detail || !dot || !start || !restart || !stop) return;
  row.classList.toggle('is-running', running);
  label.textContent = running ? 'BOT BERJALAN' : workerStatus === 'waiting' ? 'MENUNGGU WHATSAPP' : online && !supportedMode ? 'MODE BELUM SIAP' : 'BOT BERHENTI';
  detail.textContent = running
    ? workerAutoStart ? 'Mendengarkan story/status real-time; auto-start aktif saat sesi pulih.' : 'Mendengarkan event story/status real-time.'
    : workerStatus === 'waiting' ? 'Akan aktif lagi setelah WhatsApp tersambung.'
      : online && !supportedMode ? 'Pilih mode Read Only atau Read Only + ReadSW untuk mengaktifkan bot.'
        : online ? workerAutoStart ? 'Auto-start aktif; bot akan dijalankan otomatis.' : 'WhatsApp online; tekan Start bot untuk mulai.' : 'Tautkan WhatsApp terlebih dahulu.';
  dot.className = running ? 'green-dot' : 'muted-dot';
  start.disabled = !online || running || !supportedMode;
  restart.disabled = !online || !supportedMode;
  stop.disabled = !running;
  if (!summary || !summaryTitle || !summaryDescription || !summaryDot) {
    clearInterval(logPollTimer);
    if (running) logPollTimer = setInterval(() => { void loadPairingLogs(); }, 4000);
    return;
  }
  summary.classList.toggle('is-running', running);
  summaryDot.className = running || online ? 'green-dot' : 'muted-dot';
  if (running) {
    summaryTitle.textContent = 'BOT AKTIF · WHATSAPP ONLINE';
    summaryDescription.textContent = 'Listener event story/status sedang berjalan; menunggu event baru.';
  } else if (online) {
    summaryTitle.textContent = supportedMode ? 'WHATSAPP ONLINE · BOT BERHENTI' : 'WHATSAPP ONLINE · MODE BELUM SIAP';
    summaryDescription.textContent = supportedMode
      ? workerAutoStart ? 'Sesi tersambung; bot otomatis siap berjalan.' : 'Sesi tersambung. Tekan Start bot untuk memantau event story/status.'
      : 'Sesi tersambung, tetapi pilih mode Read Only atau Read Only + ReadSW terlebih dahulu.';
  } else if (connectionStatus === 'disconnected' || connectionStatus === 'stopped') {
    summaryTitle.textContent = connectionStatus === 'stopped' ? 'WHATSAPP DIHENTIKAN' : 'WHATSAPP TERPUTUS';
    summaryDescription.textContent = 'Sesi tersimpan. Gunakan Sambungkan ulang untuk kembali online.';
  } else if (connectionStatus === 'reconnecting') {
    summaryTitle.textContent = 'WHATSAPP MENYAMBUNG ULANG';
    summaryDescription.textContent = 'Status dan tombol akan diperbarui saat koneksi siap.';
  } else if (workerStatus === 'waiting') {
    summaryTitle.textContent = 'BOT MENUNGGU KONEKSI WHATSAPP';
    summaryDescription.textContent = 'Bot akan menyambung lagi setelah sesi WhatsApp pulih.';
  } else {
    summaryTitle.textContent = 'BELUM TERTAUT';
    summaryDescription.textContent = 'Tautkan perangkat WhatsApp untuk mengaktifkan kontrol bot.';
  }
  clearInterval(logPollTimer);
  if (running) logPollTimer = setInterval(() => { void loadPairingLogs(); }, 4000);
}

const workspacePageTitles = { dashboard: 'Panel', mode: 'Fitur Bot', activity: 'Panel Bot', profile: 'Profil akun', pairing: 'Pairing WhatsApp', developer: 'Developer', infoupdate: 'Pembaruan', server: 'Server', bots: 'List Bot', admin: 'List Pengguna', backup: 'Backup & pemulihan', 'data-akun': 'Data Akun', botcontrol: 'Kontrol Bot', rankbot: 'Rank Bot', accountactivity: 'Aktivitas Akun', chat: 'Obrolan', donasi: 'Donasi', 'penjelasan-fitur': 'Penjelasan Fitur', dmca: 'DMCA', ketentuan: 'Ketentuan', 'download-apk': 'Download Versi APK' };
let activeWorkspacePage = null;
let privateLogAutoRefreshTimer = null;
let privateLogScrollOnNextRender = false;
let privateLogLoading = false;
let privateLogSnapshotReady = false;
let lastPrivateLogIdentity = null;
let lastPrivateLogCount = 0;
// Badge notifikasi Log Bot: jumlah story baru yang masuk selagi pengguna
// tidak sedang di halaman Log Bot. Penanda "sudah dilihat" disimpan per
// akun di perangkat, supaya tiap akun punya hitungannya sendiri.
let privateLogUnreadStoryCount = 0;
let privateLogCountedIdentity = null;
let privateLogBadgeRestoredFor = undefined;
let privateLogFirstLoadAfterRestore = false;
// True saat halaman Log Bot dipulihkan otomatis setelah refresh (bukan
// karena pengguna pindah ke sana): badge harus bertahan selama sesi ini,
// baru hilang saat pengguna keluar lalu masuk lagi ke Log Bot.
let privateLogRestoredActivitySession = false;

// --- Obrolan: chat realtime semua akun (Admin Utama, admin, member) ---
// Badge notifikasi di menu Obrolan memakai pola yang sama seperti Log Bot:
// angka belum dibaca + penanda terakhir yang sudah dilihat disimpan per akun
// di perangkat, supaya refresh tidak menghilangkan angka.
let chatMessages = [];
let chatPollTimer = null;
let chatLoading = false;
let chatLoadingRoom = null; // ruang yang sedang di-fetch (penjaga fetch basi)
let chatUnreadCount = 0;
let chatSeenAt = null;
let chatBadgeRestoredFor = undefined;
let chatMentionIds = [];
let chatMentionsSeenIds = [];
let chatMentionsRestoredFor = null;
let chatRestoredSession = false;
let chatReplyTo = null;
let chatLastTypingSentAt = 0;
let chatLastRenderedSignature = '';
// Id pesan yang sedang diedit (null bila tidak ada): selama mengedit, poll
// tidak merender ulang daftar supaya textarea tidak hilang saat diketik.
let chatEditingId = null;
// Ruang Obrolan: 'public' | 'admin' | 'private:<userId>' (null = pemilih ruang).
let chatActiveRoom = null;
let chatRooms = []; // ringkasan ruang grup dari GET /api/chat/rooms
let chatPrivates = []; // ringkasan chat private dari server
let chatRoomsOtherUnread = 0; // belum dibaca (server) di semua ruang selain ruang aktif
let chatRoomsTimer = null;
let chatAvatarMenuFor = null; // userId yang popover avatarnya sedang terbuka
let chatReactionPickerFor = null; // id pesan yang picker reaksinya sedang terbuka
let chatReactionWhoFor = null; // kunci "idPesan:emoji" yang popover namanya sedang terbuka
let chatReactionPickerOpenedAt = 0; // kapan picker reaksi dibuka (klik yang mengikuti long-press tidak boleh langsung menutupnya)
let chatHeroGroupAvatarHtml = null; // ikon grup hero, disimpan sekali untuk dipulihkan
let chatPrivatePresence = null; // { userId, panelActive, lastSeen } lawan bicara di ruang private aktif
// True bila Enter terakhir ditekan bersama Shift (baris baru sengaja, bukan kirim).
let chatEnterWasShifted = false;

function stopPrivateLogAutoRefresh() {
  if (privateLogAutoRefreshTimer) window.clearInterval(privateLogAutoRefreshTimer);
  privateLogAutoRefreshTimer = null;
}

function startPrivateLogAutoRefresh() {
  if (privateLogAutoRefreshTimer) return;
  privateLogAutoRefreshTimer = window.setInterval(() => {
    if (activeWorkspacePage === 'activity' && document.visibilityState === 'visible') void loadPairingLogs();
  }, 15000);
}

function scrollPrivateLogToNewest(list, behavior = 'smooth') {
  if (!list) return;
  requestAnimationFrame(() => {
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : behavior;
    if (list.id === 'pairing-log-list') {
      list.scrollTo({ top: 0, behavior: motion });
      return;
    }
    const newest = list.querySelector('.activity-log-entry:not([hidden])');
    const fallback = newest || list.firstElementChild;
    if (fallback && !fallback.hidden) fallback.scrollIntoView({ behavior: motion, block: 'start' });
    else document.querySelector('.private-log-stream-heading')?.scrollIntoView({ behavior: motion, block: 'start' });
  });
}


// --- Download Versi APK: versi terbaru realtime lewat panel sendiri ---
// Kartu versi diisi dari endpoint panel; unduhan juga lewat panel
// (/api/apk/download) supaya URL asal tidak terekspos ke member.
// HTML awal sudah memuat versi terakhir diketahui sebagai fallback jujur,
// jadi halaman tetap berguna walau pemeriksaan lambat/gagal.
const APK_RELEASES_API = '/api/apk/latest';
const APK_DOWNLOAD_URL = '/api/apk/download';
let apkReleaseLoading = false;

function formatApkSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

async function loadApkLatestRelease() {
  if (apkReleaseLoading) return;
  const nameEl = document.querySelector('#apk-version-name');
  const metaEl = document.querySelector('#apk-version-meta');
  const badgeEl = document.querySelector('#apk-version-badge');
  const buttonEl = document.querySelector('#apk-download-button');
  const labelEl = document.querySelector('#apk-download-label');
  const noteEl = document.querySelector('#apk-version-note');
  if (!nameEl || !metaEl || !buttonEl || !labelEl) return;
  apkReleaseLoading = true;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timeout = controller ? window.setTimeout(() => controller.abort(), 8000) : null;
  try {
    const response = await fetch(APK_RELEASES_API, { signal: controller?.signal });
    if (!response.ok) throw new Error(`API panel ${response.status}`);
    const release = await response.json();
    if (!release?.downloadUrl || !release?.version) throw new Error('Rilis APK tidak ditemukan');
    const version = release.version;
    nameEl.textContent = release.name || `ReactionSw ${version}`;
    if (badgeEl) badgeEl.textContent = version;
    const published = release.publishedAt ? new Date(release.publishedAt) : null;
    const dateLabel = published && !Number.isNaN(published.getTime())
      ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(published).replace(' pukul ', ' · ') + ' WIB'
      : '';
    const sizeLabel = formatApkSize(release.size);
    metaEl.textContent = [dateLabel && `Rilis ${dateLabel}`, sizeLabel && `Ukuran ${sizeLabel}`].filter(Boolean).join(' · ') || 'Versi terbaru';
    buttonEl.href = APK_DOWNLOAD_URL;
    labelEl.textContent = `Download APK ${version}`;
    if (noteEl) noteEl.textContent = release.source === 'realtime'
      ? 'Versi terbaru terverifikasi realtime. Tombol mengunduh file APK-nya langsung.'
      : 'Menampilkan versi terakhir diketahui. Tombol mengunduh file APK-nya langsung.';
  } catch {
    // Fallback jujur: tetap tampilkan versi terakhir diketahui dari HTML
    // awal; tombol tetap mengunduh lewat panel, tanpa mengarang data baru.
    buttonEl.href = APK_DOWNLOAD_URL;
    metaEl.textContent = 'Versi terakhir diketahui.';
    if (noteEl) noteEl.textContent = 'Pemeriksaan versi terbaru sedang tidak terjangkau. Tombol tetap mengunduh file APK-nya langsung.';
  } finally {
    if (timeout) window.clearTimeout(timeout);
    apkReleaseLoading = false;
  }
}

function setWorkspacePage(page, smoothScroll = true, options = {}) {
  // Member biasa yang WhatsApp-nya belum tertaut TIDAK BISA masuk Fitur Bot:
  // harus tertaut dulu baru bisa masuk. Upaya masuk menampilkan notifikasi di
  // layar dan member diarahkan ke halaman Pairing. Admin (Admin Utama dan
  // admin biasa) tidak kena aturan ini dan tetap bisa masuk walau belum tertaut.
  if (page === 'mode' && isBotLockedForMember()) {
    showBotLinkNotice();
    page = 'pairing';
  }
  const navItem = document.querySelector(`.side-nav .nav-item[href="#${page}"]`);
  // Halaman Backup dijaga juga lewat peran (bukan hanya lewat menu yang tersembunyi), karena menunya kini terlihat tapi terkunci untuk member. Halaman Kontrol Bot dan DATA_AKUN dijaga dengan cara yang sama.
  if (!workspacePageTitles[page] || (page === 'admin' && !currentUser) || (page === 'backup' && currentUser?.role !== 'admin') || (page === 'data-akun' && currentUser?.role !== 'admin') || (page === 'botcontrol' && currentUser?.role !== 'admin') || navItem?.classList.contains('hidden')) {
    // Upaya masuk langsung (misalnya lewat tautan #backup) juga menampilkan notifikasi yang sama.
    if ((page === 'backup' || page === 'data-akun' || page === 'botcontrol') && currentUser?.role !== 'admin') {
      showLockedNotice(page === 'backup' ? 'Backup' : page === 'data-akun' ? 'Data Akun' : 'Kontrol Bot');
    }
    page = document.body.dataset.whatsappLinked === 'true' ? 'dashboard' : 'pairing';
  }
  // Penanda Member hanya maju saat halaman Member dibuka dengan sengaja
  // (klik menu), bukan saat aplikasi mendarat di sana otomatis setelah
  // login — kalau tidak, badge akun baru tidak pernah sempat terlihat.
  const previousPage = activeWorkspacePage;
  activeWorkspacePage = page;
  try { window.sessionStorage.setItem(LAST_PAGE_STORAGE_KEY, page); } catch { /* Halaman terakhir tetap berjalan tanpa storage. */ }
  document.querySelectorAll('[data-page-view]').forEach((view) => {
    view.classList.toggle('view-hidden', view.dataset.pageView !== page);
  });
  // Halaman yang dibuka harus benar-benar terlihat: section berawal `hidden`
  // di HTML (pra-gate) dan hanya dibuka renderLinkGate — bila guard di atas
  // sudah mengizinkan halaman ini, hapus `hidden` dari section utamanya
  // supaya tidak blank. Sub-elemen (mis. data-linked-only) tetap diatur
  // renderLinkGate, bukan di sini.
  document.getElementById(page)?.classList.remove('hidden');
  document.querySelectorAll('.side-nav .nav-item[href^="#"]').forEach((item) => {
    item.classList.toggle('active', item.getAttribute('href') === `#${page}`);
  });
  document.querySelector('#page-breadcrumb').textContent = workspacePageTitles[page];
  // URL panel selalu tampil bersih tanpa #halaman. Tautan dalam dengan #halaman tetap dibaca sekali saat halaman dimuat (renderLinkGate / showDashboard), lalu dibersihkan di sini.
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  window.scrollTo({ top: 0, behavior: smoothScroll ? 'smooth' : 'auto' });
  fitChatPageToVisibleViewport();
  if (page === 'activity') {
    privateLogScrollOnNextRender = true;
    // Refresh bukan "masuk" ke Log Bot: pemulihan halaman awal setelah
    // reload (options.markLogSeen === false, dari renderLinkGate) tidak
    // boleh menghapus badge — badge hanya hilang saat pengguna pindah ke
    // Log Bot dari halaman lain.
    if (options.markLogSeen === false) {
      privateLogRestoredActivitySession = true;
    } else {
      privateLogRestoredActivitySession = false;
      markPrivateLogSeen();
    }
    startPrivateLogAutoRefresh();
    void loadPairingLogs();
  } else {
    privateLogRestoredActivitySession = false;
    privateLogScrollOnNextRender = false;
    stopPrivateLogAutoRefresh();
  }
  // Halaman Obrolan: badge hanya hilang saat pengguna pindah ke Obrolan dari
  // halaman lain; pemulihan halaman awal setelah reload tidak menghapusnya.
  if (page === 'chat') {
    if (options.markChatSeen === false) {
      chatRestoredSession = true;
    } else {
      chatRestoredSession = false;
    }
    startChatPolling();
    // Masuk halaman Obrolan selalu menampilkan pemilih ruang dulu (Public,
    // Admin, chat private) — ruang terakhir tidak dibuka otomatis, dan badge
    // tiap ruang tidak boleh hilang sebelum ruangnya dibuka.
    showChatRooms();
    markChatSeen();
    void loadChatMessages();
  } else {
    chatRestoredSession = false;
  }
  if (page === 'infoupdate') {
    // Pemulihan halaman awal setelah reload (options.markInfoUpdateSeen ===
    // false, dari showDashboard/renderLinkGate) bukan "masuk" ke Pembaruan:
    // badge hanya hilang saat pengguna pindah ke Pembaruan dari halaman lain
    // (sama seperti Log Bot dan Obrolan) — kalau tidak, entri baru langsung
    // tertandai dibaca begitu halaman dimuat ulang, padahal pengguna belum
    // benar-benar masuk untuk membacanya.
    void loadInfoUpdates({ markSeenOnView: options.markInfoUpdateSeen !== false });
    stopInfoUpdateAutoRefresh();
    infoUpdateRefreshTimer = window.setInterval(() => { void loadInfoUpdates(); }, 60000);
  } else {
    stopInfoUpdateAutoRefresh();
    void refreshInfoUpdateBadge();
  }
  if (page === 'admin') {
    if (previousPage !== null) void markMemberListSeen();
  } else {
    void refreshMemberBadge();
  }
  if (page === 'server') {
    void refreshWorkspaceServerStatus();
    stopWorkspaceServerAutoRefresh();
    workspaceServerRefreshTimer = window.setInterval(() => { void refreshWorkspaceServerStatus(); }, 5000);
  } else {
    stopWorkspaceServerAutoRefresh();
  }
  // Halaman Backup memuat ulang status Telegram dan restore point setiap kali dibuka agar angkanya selalu dari data live, bukan sisa login.
  if (page === 'backup') {
    initAdminBackupTelegramConfig();
    void loadAdminBackupTelegramStatus();
    void loadAdminBackupSnapshots();
  }
  // Halaman Kontrol Bot memuat ulang daftar bot setiap kali dibuka agar statusnya selalu dari data live, bukan sisa login.
  if (page === 'botcontrol') {
    void loadBotControlUsers();
    startBotControlUsersPolling();
  }
  // Halaman DATA_AKUN memuat ulang data akun setiap kali dibuka agar angkanya selalu dari data live, bukan sisa login.
  if (page === 'data-akun') {
    void loadDataAkun();
    startDataAkunPolling();
  }
  // Halaman Rank Bot memuat ulang peringkat setiap kali dibuka agar angkanya selalu dari data live, bukan sisa login.
  if (page === 'rankbot') {
    void loadRankBot();
    startRankBotPolling();
  }
  // Halaman Aktivitas Akun memuat ulang waktu login tiap pemilik setiap kali dibuka agar angkanya selalu dari data live, bukan sisa login.
  if (page === 'accountactivity') {
    void loadAccountActivity();
    startAccountActivityPolling();
  }
  // Halaman Donasi memuat ulang statistik, riwayat, dan peringkat setiap kali
  // dibuka agar angkanya selalu dari data live, bukan sisa login.
  if (page === 'donasi') {
    void loadDonasi();
    startDonasiPolling();
  } else {
    stopDonasiPolling();
  }
  // Halaman Pairing memuat pustaka nomor telepon hanya saat dibuka, supaya
  // halaman login tidak ikut mengunduh file 252 KB itu di awal.
  if (page === 'pairing') {
    void ensureLibphonenumber();
  }
  // Halaman Download Versi APK: cek versi rilis terbaru tiap
  // dibuka, supaya kartu versi dan tombol unduh selalu realtime.
  if (page === 'download-apk') {
    void loadApkLatestRelease();
  }
  // Halaman Fitur Bot dibuka: segarkan penanda kunci sesi (bila ada).
  if (page === 'mode') {
    syncBotLinkNotice();
  }
  syncChatRoomFullscreen();
  setMenu(false);
}

// Pulihkan halaman terakhir SEBELUM fetch pairing: renderLinkGate baru
// memulihkan halaman setelah /api/pairing/status kembali, jadi tiap refresh
// sempat menampilkan halaman Profil — satu-satunya halaman yang terlihat
// secara default di HTML (bagian #profile dan kartu pratinjau Log Bot tidak
// punya class hidden) — padahal pengguna sedang di Rank Bot.
// Halaman yang menunya masih tersembunyi (Panel/Log Bot saat WhatsApp belum
// tertaut) tidak dipulihkan di sini: status tautannya baru ketahuan setelah
// fetch pairing, jadi serahkan ke renderLinkGate.
function restoreWorkspacePageBeforePairing() {
  if (activeWorkspacePage) return;
  const requestedPage = location.hash.slice(1);
  const requestedNav = requestedPage ? document.querySelector(`.side-nav .nav-item[href="#${requestedPage}"]`) : null;
  let rememberedPage = null;
  try { rememberedPage = window.sessionStorage.getItem(LAST_PAGE_STORAGE_KEY); } catch { /* Halaman awal tetap berjalan tanpa storage. */ }
  const rememberedNav = rememberedPage ? document.querySelector(`.side-nav .nav-item[href="#${rememberedPage}"]`) : null;
  const initialPage = requestedNav && !requestedNav.classList.contains('hidden')
    ? requestedPage
    : rememberedNav && !rememberedNav.classList.contains('hidden')
      ? rememberedPage
      : !requestedPage && !rememberedPage && currentUser ? 'profile' : null;
  if (!initialPage) return;
  setWorkspacePage(initialPage, false, { markLogSeen: false, markChatSeen: false, markInfoUpdateSeen: false });
}

function renderLinkGate(pairing) {
  const linkedSessionStates = new Set(['linked', 'disconnected', 'reconnecting', 'stopped']);
  const hasLinkedSession = linkedSessionStates.has(pairing?.status);
  document.body.dataset.whatsappLinked = String(hasLinkedSession);
  // Menu Fitur Bot selalu tampil walau WhatsApp belum tertaut: member yang
  // mengetuknya mendapat notifikasi di layar dan diarahkan ke Pairing — masuk
  // ke halamannya sendiri diblokir sampai WhatsApp tertaut (lihat
  // setWorkspacePage). Admin tidak kena aturan ini.
  document.querySelectorAll('[data-linked-only]:not([data-page-view="mode"])').forEach((element) => {
    element.classList.toggle('hidden', !hasLinkedSession);
  });
  document.querySelector('.side-nav .nav-item[href="#mode"]')?.classList.remove('hidden');
  document.querySelectorAll('[data-page-view="mode"]').forEach((element) => {
    element.classList.remove('hidden');
  });
  document.querySelectorAll('[data-setup-only]').forEach((element) => {
    element.classList.toggle('hidden', hasLinkedSession);
  });
  const adminVisible = Boolean(currentUser);
  document.querySelector('#admin')?.classList.toggle('hidden', !adminVisible);
  document.querySelector('#rankbot')?.classList.remove('hidden');
  document.querySelector('#accountactivity')?.classList.remove('hidden');
  document.querySelector('#donasi')?.classList.remove('hidden');
  document.querySelector('#admin-nav')?.classList.toggle('hidden', !adminVisible);
  document.querySelector('.side-nav .nav-item[href="#activity"]')?.classList.toggle('hidden', !hasLinkedSession);
  document.querySelector('#pairing-nav')?.classList.toggle('hidden', hasLinkedSession);
  // Lencana koneksi punya dua label: label panjang untuk layar lebar dan label
  // ringkas untuk HP sempit, keduanya selalu diisi dari status yang sama agar
  // tampilannya akurat di semua ukuran layar.
  // Lencana harus jujur soal status realtime: sesi yang sedang
  // menyambung ulang bukan "TERTAUT" — sebelumnya badge itu yang membuat
  // sesi mati terlihat masih konek di HP member.
  const badgeByStatus = {
    linked: ['WHATSAPP ONLINE', 'WA ONLINE'],
    reconnecting: ['MENYAMBUNG…', 'MENYAMBUNG'],
    disconnected: ['WA TERPUTUS', 'TERPUTUS'],
    stopped: ['WA DIHENTIKAN', 'BERHENTI'],
    invalid: ['SESI DITOLAK', 'DITOLAK'],
    tersimpan: ['SESI TERSIMPAN', 'TERSIMPAN'],
    awaiting_code: ['MENUNGGU KODE', 'KODE'],
    awaiting_qr: ['MENUNGGU QR', 'QR'],
    connecting: ['MENGHUBUNGKAN', 'HUBUNGKAN'],
    checking_number: ['MENGHUBUNGKAN', 'HUBUNGKAN'],
    linking: ['MENAUTKAN', 'TAUTKAN'],
  };
  const badgePair = badgeByStatus[pairing?.status]
    || (hasLinkedSession ? ['SESI TERSIMPAN', 'TERSIMPAN'] : ['TAUTKAN WHATSAPP', 'TAUTKAN']);
  const badgeText = badgePair[0];
  const badgeShortText = badgePair[1];
  document.querySelector('#connection-badge').textContent = badgeText;
  document.querySelector('#connection-badge-short').textContent = badgeShortText;
  syncBotLinkNotice();
  if (!activeWorkspacePage) {
    const requestedPage = location.hash.slice(1);
    const requestedNav = document.querySelector(`.side-nav .nav-item[href="#${requestedPage}"]`);
    let rememberedPage = null;
    try { rememberedPage = window.sessionStorage.getItem(LAST_PAGE_STORAGE_KEY); } catch { /* Halaman awal tetap berjalan tanpa storage. */ }
    const rememberedNav = rememberedPage ? document.querySelector(`.side-nav .nav-item[href="#${rememberedPage}"]`) : null;
    const initialPage = requestedNav && !requestedNav.classList.contains('hidden')
      ? requestedPage
      : rememberedNav && !rememberedNav.classList.contains('hidden')
        ? rememberedPage
        : adminVisible
          ? 'profile'
          : hasLinkedSession ? 'dashboard' : 'pairing';
    setWorkspacePage(initialPage, false, { markLogSeen: false, markChatSeen: false, markInfoUpdateSeen: false });
  } else if (hasLinkedSession && activeWorkspacePage === 'pairing') {
    setWorkspacePage('dashboard');
  } else if (!hasLinkedSession && ['dashboard', 'mode'].includes(activeWorkspacePage)) {
    setWorkspacePage('pairing');
  }
  return hasLinkedSession;
}

function renderPairingState(pairing) {
  const previousPairingStatus = lastPairingStatus;
  lastPairingStatus = pairing?.status || null;
  lastPairing = pairing || null;
  renderLinkGate(pairing);
  const codeCard = document.querySelector('#pairing-code-card');
  const codeElement = document.querySelector('#pairing-code');
  const expiryElement = document.querySelector('#pairing-expiry');
  const qrCard = document.querySelector('#pairing-qr-card');
  const qrElement = document.querySelector('#pairing-qr');
  const qrExpiryElement = document.querySelector('#pairing-qr-expiry');
  const retryButton = document.querySelector('#pairing-retry');
  const controls = document.querySelector('#pairing-controls');
  const recoveryCard = document.querySelector('#pairing-recovery-card');
  const recoveryCopy = document.querySelector('#pairing-recovery-copy');
  const recoverButton = document.querySelector('#pairing-recover');
  const linkedCard = document.querySelector('#pairing-linked-card');
  const sessionActions = document.querySelector('#session-actions');
  const resumeButton = document.querySelector('#session-resume');
  const stopButton = document.querySelector('#session-stop');
  const statusValue = document.querySelector('#whatsapp-status-value');
  const statusDescription = document.querySelector('#whatsapp-status-description');
  const statusFoot = document.querySelector('#whatsapp-status-foot');
  const statusDot = document.querySelector('#whatsapp-status-dot');
  const runnerTitle = document.querySelector('#runner-title');
  const runnerDescription = document.querySelector('#runner-description');
  const runnerStatus = document.querySelector('#runner-status');
  const pairingInstructions = document.querySelector('#pairing-instructions');
  const requiredElements = [
    codeCard, codeElement, expiryElement, retryButton, controls, recoveryCard,
    recoverButton, linkedCard,
    sessionActions, resumeButton, stopButton, statusValue, statusDescription,
    statusFoot, statusDot, runnerTitle, runnerDescription, runnerStatus,
  ];
  if (requiredElements.some((element) => !element)) return;
  const instructionsWereOpen = pairingInstructions?.open === true;
  clearInterval(pairingPollTimer);
  clearInterval(pairingCountdownTimer);
  stopPairingCooldown();
  codeCard.classList.add('hidden');
  qrCard?.classList.add('hidden');
  retryButton.classList.add('hidden');
  controls.classList.remove('hidden');
  recoveryCard.classList.add('hidden');
  recoverButton.disabled = false;
  recoverButton.textContent = 'Coba pulihkan sesi';
  linkedCard.classList.add('hidden');
  sessionActions.classList.add('hidden');
  resumeButton.classList.add('hidden');
  stopButton.classList.add('hidden');
  codeElement.textContent = '';
  if (qrElement) qrElement.removeAttribute('src');

	  if (!pairing) {
	    // Jangan mewarisi centang dari pemulihan form browser saat membuka pairing baru.
	    document.querySelector('#pairing-confirm').checked = false;
	    document.querySelector('#pairing-auto-confirm').checked = false;
	    document.querySelectorAll('.pairing-consent').forEach((label) => label.classList.remove('is-required-error'));
	    statusValue.textContent = 'Belum tertaut';
    statusDescription.textContent = 'Belum ada sesi WhatsApp aktif.';
    statusFoot.textContent = 'Menunggu pairing';
    statusDot.className = 'muted-dot';
    runnerTitle.textContent = 'Belum ada perangkat WhatsApp tertaut';
    runnerDescription.textContent = 'Minta pairing code untuk menautkan perangkat. Bot dan pembacaan story belum aktif.';
    runnerStatus.textContent = 'BELUM TERTAUT';
    renderBotWorkerUi('stopped', null, null);
    setPairingNotice('');
    return;
  }
	  renderBotWorkerUi(pairing.workerStatus || 'stopped', pairing.status, pairing.workerStartedAt);
	  if (pairing.status === 'awaiting_qr' && pairing.qrDataUrl && pairing.expiresAt) {
	    // Setelah QR siap, tampilkan kartu QR sebagai hasil utama tanpa mengulang
	    // blok consent/peringatan pairing di bawahnya.
	    controls.classList.add('hidden');
	    qrCard?.classList.remove('hidden');
    if (qrElement) qrElement.src = pairing.qrDataUrl;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((pairing.expiresAt - Date.now()) / 1000));
      if (qrExpiryElement) qrExpiryElement.textContent = seconds
        ? `Buka WhatsApp → Perangkat Tertaut → Tautkan Perangkat → scan QR ini · tersisa ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
        : 'QR Code kedaluwarsa. Minta QR baru setelah jeda keamanan.';
      if (!seconds) {
        qrCard?.classList.add('hidden');
        setPairingNotice('QR Code kedaluwarsa. Tunggu jeda keamanan sebelum meminta QR baru.', false, true);
      }
    };
    tick();
    pairingCountdownTimer = setInterval(tick, 1000);
    setPairingNotice('QR Code siap. Scan hanya dari aplikasi WhatsApp milikmu.', true);
    pairingPollTimer = setInterval(() => { void refreshPairing(); }, 5000);
    return;
	  }
	  if (pairing.status === 'awaiting_code' && pairing.code && pairing.expiresAt) {
	    // Kartu pairing code menjadi satu-satunya hasil utama saat kode siap.
	    controls.classList.add('hidden');
	    codeCard.classList.remove('hidden');
    codeElement.textContent = pairing.code;
    if (pairingInstructions) pairingInstructions.open = instructionsWereOpen;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((pairing.expiresAt - Date.now()) / 1000));
      const displayPhone = pairing.phoneNumber ? `+${pairing.phoneNumber}` : pairing.maskedPhone;
      expiryElement.textContent = seconds
        ? `Masukkan di WhatsApp · ${displayPhone} · tersisa ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
        : 'Kode kedaluwarsa. Minta kode baru setelah jeda keamanan.';
      if (!seconds) {
        codeElement.textContent = '';
        codeCard.classList.add('hidden');
        setPairingNotice('Pairing code kedaluwarsa. Tunggu jeda keamanan sebelum meminta kode lain.', false, true);
      }
    };
    tick();
    pairingCountdownTimer = setInterval(tick, 1000);
    setPairingNotice('Pairing code siap. Masukkan sendiri di WhatsApp pada Perangkat Tertaut.', true);
    if (previousPairingStatus !== 'awaiting_code') {
      // Kode baru muncul realtime: gulir jendela kode ke tengah layar HP
      // supaya member langsung melihatnya tanpa mencari ke bawah.
      codeCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast('Pairing code baru tersedia — masukkan di WhatsApp.');
    }
    pairingPollTimer = setInterval(() => { void refreshPairing(); }, 5000);
    return;
  }
  if (pairing.status === 'connecting') {
    statusValue.textContent = 'Menghubungkan';
    statusDescription.textContent = 'Menyiapkan sesi pairing WhatsApp.';
    statusFoot.textContent = 'Membuat pairing code';
    statusDot.className = 'muted-dot';
    setPairingNotice('Menghubungkan ke WhatsApp untuk meminta kode…', false, true);
    pairingPollTimer = setInterval(() => { void refreshPairing(); }, 5000);
    return;
  }
  if (pairing.status === 'checking_number') {
    statusValue.textContent = 'Memproses nomor';
    statusDescription.textContent = 'Mengirim permintaan pairing ke WhatsApp.';
    statusFoot.textContent = 'Respons WhatsApp realtime';
    statusDot.className = 'muted-dot';
    setPairingNotice('WhatsApp sedang memproses nomor dan menyiapkan pairing code…', false, true);
    pairingPollTimer = setInterval(() => { void refreshPairing(); }, 3000);
    return;
  }
  if (pairing.status === 'linking') {
    statusValue.textContent = 'Menyelesaikan tautan';
    statusDescription.textContent = 'WhatsApp menerima kode; koneksi sedang dimulai ulang.';
    statusFoot.textContent = 'Menunggu konfirmasi WhatsApp';
    statusDot.className = 'muted-dot';
    setPairingNotice('Kode diterima. WhatsApp sedang menyelesaikan tautan perangkat…', false, true);
    pairingPollTimer = setInterval(() => { void refreshPairing(); }, 5000);
    return;
  }
  if (pairing.status === 'linked') {
    controls.classList.add('hidden');
    linkedCard.classList.remove('hidden');
    linkedCard.classList.remove('is-warning');
    linkedCard.querySelector('.linked-mark').textContent = '✓';
    sessionActions.classList.remove('hidden');
    stopButton.classList.remove('hidden');
    statusValue.textContent = 'WhatsApp Online';
    statusDescription.textContent = 'Koneksi WhatsApp terbuka dan aktif real-time.';
    statusFoot.textContent = 'Terhubung sekarang';
    statusDot.className = 'green-dot';
    const workerRunning = pairing.workerStatus === 'running';
    runnerTitle.textContent = workerRunning ? 'Bot memantau event story/status' : 'WhatsApp terhubung real-time';
    runnerDescription.textContent = workerRunning
      ? 'Bot aktif dan mencatat event status yang diterima Baileys; tanda baca otomatis tidak dikirim.'
      : 'Koneksi WhatsApp aktif. Tekan Start bot untuk memantau event status/story.';
    runnerStatus.textContent = workerRunning ? 'BOT ONLINE' : 'WHATSAPP ONLINE';
    linkedCard.querySelector('strong').textContent = workerRunning
      ? 'WhatsApp Online · Bot berjalan'
      : 'WhatsApp Online · terhubung real-time';
    linkedCard.querySelector('p').textContent = workerRunning
      ? 'Koneksi aktif; bot mencatat event story/status yang diterima tanpa read receipt otomatis.'
      : 'Koneksi aktif. Bot bisa dinyalakan dari halaman Panel Bot.';
    document.querySelector('#pairing-phone').value = '';
    document.querySelector('#pairing-confirm').checked = false;
    setPairingNotice('');
    void loadPairingLogs();
    if (['awaiting_code', 'linking', 'connecting', 'checking_number', 'awaiting_qr'].includes(previousPairingStatus)) {
      // Baru saja tertaut dari alur pairing: beri tahu di layar dan arahkan
      // ke Fitur Bot supaya pengguna langsung mengatur mode botnya; tombol
      // kedua membuka Profil. Tombol × tetap menutup modal.
      showNoticeOverlay({
        title: workerRunning ? 'WhatsApp tertaut — bot jalan otomatis' : 'WhatsApp tertaut',
        text: workerRunning
          ? 'Bot langsung jalan (npm start otomatis) dan memantau story/status realtime. Atur mode botmu di Fitur Bot — Read Only, Read Only + ReadSW, atau Online 24 Jam — atau lihat akunmu di Profil.'
          : 'WhatsApp sudah tertaut, tetapi bot belum jalan. Pilih mode botmu di Fitur Bot untuk menyalakannya, atau lihat akunmu di Profil.',
        context: { kind: 'linked' },
        addLabel: 'Lihat Fitur Bot',
        onAdd: () => {
          setWorkspacePage('mode');
        },
        secondaryLabel: 'Lihat Profil',
        onSecondary: () => {
          setWorkspacePage('profile');
        },
        icon: '✓',
      });
    }
    pairingPollTimer = setInterval(() => { void refreshPairing(); }, 5000);
    return;
  }
  if (pairing.status === 'expired') {
    statusValue.textContent = 'Kode kedaluwarsa';
    statusDescription.textContent = 'Sesi tidak tertaut. Minta kode baru setelah jeda.';
    statusFoot.textContent = 'Pairing belum selesai';
    statusDot.className = 'muted-dot';
    retryButton.classList.remove('hidden');
    setPairingNotice('Pairing code sudah kedaluwarsa. Untuk keamanan, tunggu jeda sebelum meminta kode lain.', false, true);
    void loadPairingLogs();
    return;
  }
  if (pairing.status === 'disconnected') {
    controls.classList.add('hidden');
    linkedCard.classList.remove('hidden');
    linkedCard.classList.add('is-warning');
    linkedCard.querySelector('.linked-mark').textContent = '!';
    linkedCard.querySelector('strong').textContent = 'WhatsApp mencoba tersambung ulang';
    linkedCard.querySelector('p').textContent = 'Sesi masih tersimpan dan sambung ulang otomatis dijadwalkan. Kamu juga bisa mencoba Sambungkan ulang.';
    sessionActions.classList.remove('hidden');
    resumeButton.classList.remove('hidden');
    statusValue.textContent = 'Mencoba ulang';
    statusDescription.textContent = 'Sesi tersimpan; koneksi akan dicoba ulang otomatis.';
    statusFoot.textContent = 'Retry otomatis aktif';
    statusDot.className = 'muted-dot';
    setPairingNotice('');
    void loadPairingLogs();
    return;
  }
  if (pairing.status === 'invalid') {
    if (pairing.maskedPhone) {
      // Sesi mati dan tidak bisa dipulihkan: jangan sembunyikan form di
      // balik kartu pemulihan — member langsung bisa masukkan nomor dan
      // minta pairing code baru. Kartu pemulihan tidak lagi dipakai di
      // state ini, jadi poll 5 detik tidak akan memunculkannya lagi.
      sessionActions.classList.remove('hidden');
      statusValue.textContent = 'Sesi ditolak WhatsApp';
      statusDescription.textContent = `Sesi ${pairing.maskedPhone} ditolak WhatsApp dan tidak bisa dipulihkan. Masukkan nomor untuk pairing ulang.`;
      statusFoot.textContent = 'Perlu pairing ulang';
      statusDot.className = 'muted-dot';
      setPairingNotice(`Sesi ${pairing.maskedPhone} ditolak WhatsApp dan tidak bisa dipulihkan. Masukkan nomor untuk pairing ulang — sesi lama dibersihkan saat pairing baru dimulai.`, false, true);
      void loadPairingLogs();
      pairingPollTimer = setInterval(() => { void refreshPairing(); }, 5000);
      return;
    }
    statusValue.textContent = 'Sesi tidak valid';
    statusDescription.textContent = 'WhatsApp menolak kredensial sesi tersimpan. Pairing ulang diperlukan.';
    statusFoot.textContent = 'Perlu tautkan ulang';
    statusDot.className = 'muted-dot';
    // Sesi ditolak tapi nomornya tidak tersimpan: Hapus sesi tetap harus
    // tampil di kartu Kontrol Bot, karena hapus memakai akun (username),
    // bukan nomor — tanpa ini pemilik akun terjebak di Panel tanpa jalan keluar.
    sessionActions.classList.remove('hidden');
    setPairingNotice('Sesi lama tidak diterima oleh WhatsApp. Masukkan nomor yang ingin ditautkan lalu minta pairing code baru.', false, true);
    void loadPairingLogs();
    pairingPollTimer = setInterval(() => { void refreshPairing(); }, 5000);
    return;
  }
  if (pairing.status === 'recovering') {
    controls.classList.add('hidden');
    linkedCard.classList.remove('hidden');
    linkedCard.classList.add('is-warning');
    linkedCard.querySelector('.linked-mark').textContent = '…';
    sessionActions.classList.remove('hidden');
    linkedCard.querySelector('strong').textContent = 'Memulihkan sesi…';
    linkedCard.querySelector('p').textContent = 'Sesi ditolak WhatsApp; panel mencoba sambung ulang dari sesi tersimpan dan cadangan terakhir yang sehat.';
    statusValue.textContent = 'Memulihkan sesi';
    statusDescription.textContent = 'Mencoba sambung ulang dari sesi tersimpan dan cadangan terakhir yang sehat.';
    statusFoot.textContent = 'Pemulihan otomatis';
    statusDot.className = 'muted-dot';
    setPairingNotice('Mencoba memulihkan sesi…', false, true);
    pairingPollTimer = setInterval(() => { void refreshPairing(); }, 3000);
    return;
  }
  if (pairing.status === 'reconnecting') {
    controls.classList.add('hidden');
    linkedCard.classList.remove('hidden');
    linkedCard.classList.add('is-warning');
    linkedCard.querySelector('.linked-mark').textContent = '…';
    // Sebelumnya tombol aksi sesi disembunyikan di state ini, jadi member
    // yang sesinya macet tidak bisa Sambungkan ulang maupun Hapus sesi.
    sessionActions.classList.remove('hidden');
    resumeButton.classList.remove('hidden');
    linkedCard.querySelector('strong').textContent = 'Menyambungkan WhatsApp…';
    linkedCard.querySelector('p').textContent = 'Sedang membuka kembali sesi yang tersimpan.';
    statusValue.textContent = 'Menyambungkan';
    statusDescription.textContent = pairing.reconnectFailures
      ? `Mencoba menyambungkan ulang sesi WhatsApp. Gagal ${pairing.reconnectFailures} dari 5 kali percobaan — kalau gagal terus, sesi ditandai tidak valid dan kamu bisa minta pairing code baru.`
      : 'Mencoba menyambungkan ulang sesi WhatsApp.';
    statusFoot.textContent = 'Menghubungkan';
    statusDot.className = 'muted-dot';
    setPairingNotice('');
    pairingPollTimer = setInterval(() => { void refreshPairing(); }, 3000);
    return;
  }
  if (pairing.status === 'stopped') {
    controls.classList.add('hidden');
    linkedCard.classList.remove('hidden');
    linkedCard.classList.add('is-warning');
    linkedCard.querySelector('.linked-mark').textContent = '!';
    linkedCard.querySelector('strong').textContent = 'Sesi WhatsApp dihentikan';
    linkedCard.querySelector('p').textContent = 'Kredensial tetap tersimpan. Sambungkan ulang untuk kembali online.';
    sessionActions.classList.remove('hidden');
    resumeButton.classList.remove('hidden');
    statusValue.textContent = 'Dihentikan';
    statusDescription.textContent = 'Koneksi dihentikan; sesi lokal masih tersimpan.';
    statusFoot.textContent = 'Bisa disambungkan ulang';
    statusDot.className = 'muted-dot';
    setPairingNotice('');
    return;
  }
  if (pairing.status === 'tersimpan') {
    controls.classList.add('hidden');
    linkedCard.classList.remove('hidden');
    linkedCard.classList.add('is-warning');
    linkedCard.querySelector('.linked-mark').textContent = '…';
    linkedCard.querySelector('strong').textContent = 'Sesi tersimpan, belum disambung';
    linkedCard.querySelector('p').textContent = 'File session.json dan cadangannya masih bagus — tidak perlu pairing code baru. Tekan Sambungkan ulang untuk kembali online.';
    sessionActions.classList.remove('hidden');
    resumeButton.classList.remove('hidden');
    statusValue.textContent = 'Sesi tersimpan';
    statusDescription.textContent = 'Sesi WhatsApp tersimpan di panel tapi belum tersambung. Tekan Sambungkan ulang.';
    statusFoot.textContent = 'Tekan Sambungkan ulang';
    statusDot.className = 'muted-dot';
    setPairingNotice('Sesi kamu masih tersimpan — jangan minta pairing code baru, tekan Sambungkan ulang saja.', false, true);
    return;
  }
  if (pairing.status === 'failed') {
    statusValue.textContent = 'Belum tertaut';
    statusDescription.textContent = 'Belum ada sesi WhatsApp aktif. Masukkan nomor untuk memulai pairing.';
    statusFoot.textContent = 'Siap untuk dicoba lagi';
    statusDot.className = 'muted-dot';
    retryButton.classList.add('hidden');
    setPairingNotice('');
  }
}

async function refreshPairing() {
  try {
    const result = await api('/api/pairing/status');
    renderPairingState(result.pairing);
    // Pairing sukses membuat profil default di backend. Muat ulang profil bot
    // agar kartu mode langsung menampilkan mode terbaru, bukan state sebelum tertaut.
    if (result.pairing?.status === 'linked') {
      const botResult = await api('/api/bot');
      applyBot(botResult.bot, botResult.defaultStorySettings);
    }
  } catch (error) {
    if (error.status === 401) showAuth();
  }
}

const PRIVATE_LOG_ICON_PATHS = {
  story: ['M2.8 12s3.2-5 9.2-5 9.2 5 9.2 5-3.2 5-9.2 5-9.2-5-9.2-5Z', 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z'],
  alert: ['M12 3.2 22 20.5H2z', 'M12 9v4', 'M12 16.5h.01'],
  bot: ['M8 8h8a4 4 0 0 1 4 4v4a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-4a4 4 0 0 1 4-4Z', 'M12 4v4', 'M10 13h.01', 'M14 13h.01', 'M9 16h6'],
  whatsapp: ['M5 19.2 6.1 16A7.6 7.6 0 1 1 9 18.6z', 'M9 9c.4 2 1.8 3.4 3.8 3.8l1.4-1 2 .9c-.2 1.2-1.2 2-2.4 1.9-3.5-.5-6.2-3.2-6.7-6.7-.1-1.2.7-2.2 1.9-2.4l.9 2z'],
  system: ['M3 12h4l2-5 4 10 2-5h6'],
};

function createPrivateLogIcon(category) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'private-log-event-icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const d of PRIVATE_LOG_ICON_PATHS[category] || PRIVATE_LOG_ICON_PATHS.system) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
  }
  return svg;
}

function buildPrivateLogEntry(entry) {
  const item = document.createElement('li');
  item.className = 'activity-log-entry';
  const meta = document.createElement('div');
  meta.className = 'activity-log-meta';
  const time = document.createElement('time');
  time.dateTime = entry.createdAt;
  time.textContent = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(entry.createdAt));
  const text = String(entry.event || 'Aktivitas akun.');
  const lower = text.toLowerCase();
  const kind = document.createElement('span');
  let category = 'SISTEM';
  let className = '';
  if (entry.details?.kind === 'story') { category = 'STORY'; className = 'story'; }
  else if (/gagal|terputus|kedaluwarsa|dihapus/.test(lower)) { category = 'PERHATIAN'; className = 'alert'; }
  else if (/menerima.*(story|status)|pembaruan story|pembaruan status/.test(lower)) { category = 'STORY'; className = 'story'; }
  else if (/bot|worker/.test(lower)) { category = 'BOT'; className = 'bot'; }
  else if (/story|status/.test(lower)) { category = 'STORY'; className = 'story'; }
  else if (/whatsapp|pairing|perangkat|koneksi|tautan|sesi/.test(lower)) { category = 'WHATSAPP'; className = 'whatsapp'; }
  const categoryKey = className || 'system';
  item.dataset.logCategory = categoryKey;
  kind.className = `activity-kind ${className}`;
  kind.append(createPrivateLogIcon(categoryKey), document.createTextNode(category));
  meta.append(kind, time);
  if (entry.details?.kind === 'story') {
    item.classList.add('activity-log-story');
    const details = entry.details;
    const card = document.createElement('article');
    card.className = 'story-log-card';
    const heading = document.createElement('div');
    heading.className = 'story-log-heading';
    const title = document.createElement('strong');
    title.textContent = 'Auto Read Story';
    const outcome = document.createElement('span');
    const outcomeText = String(details.success || 'Status tidak diketahui');
    outcome.className = `story-log-outcome ${/gagal|❌/i.test(outcomeText) ? 'is-error' : 'is-success'}`;
    outcome.textContent = outcomeText;
    heading.append(title, outcome);
    const grid = document.createElement('dl');
    grid.className = 'story-log-grid';
    const fields = [
      ['Mode', details.mode], ['TipeStory', details.mediaType], ['IdStory', details.storyId],
      ['Selamat', details.greeting], ['Hari', details.dayName], ['Tanggal', details.date],
      ['Waktu', details.time], ['Nama', details.name], ['Nomor', details.number],
      ['TotalStory', details.storyCount], ['EmojiMode', details.emojiMode],
      ['Berhasil', details.success], ['Reaksi', details.reaction], ['Resolve', details.resolve],
      ['Delay', `${Number(details.delaySeconds || 0).toFixed(1)} detik`],
    ];
    for (const [label, value] of fields) {
      const cell = document.createElement('div');
      cell.className = 'story-log-field';
      const term = document.createElement('dt');
      term.textContent = label;
      const description = document.createElement('dd');
      description.textContent = String(value ?? '—');
      cell.append(term, description);
      grid.append(cell);
    }
    card.append(heading, grid);
    item.append(meta, card);
  } else {
    const message = document.createElement('span');
    message.className = 'activity-log-message';
    message.textContent = text;
    item.append(meta, message);
  }
  return item;
}

let activePrivateLogFilter = 'all';

function applyPrivateLogFilters() {
  const list = document.querySelector('#private-log-list');
  const filterSummary = document.querySelector('#private-log-filter-summary');
  const emptyState = document.querySelector('#private-log-empty');
  if (!list) return;
  const items = [...list.querySelectorAll('.activity-log-entry')];
  const categoryCounts = { all: items.length, story: 0, bot: 0, whatsapp: 0, alert: 0, system: 0 };
  items.forEach((item) => {
    const category = categoryCounts[item.dataset.logCategory] === undefined ? 'system' : item.dataset.logCategory;
    categoryCounts[category] += 1;
  });
  if (activePrivateLogFilter !== 'all' && !categoryCounts[activePrivateLogFilter]) activePrivateLogFilter = 'all';
  const query = String(document.querySelector('#private-log-search')?.value || '').trim().toLocaleLowerCase('id-ID');
  let visibleCount = 0;
  items.forEach((item) => {
    const categoryMatches = activePrivateLogFilter === 'all' || item.dataset.logCategory === activePrivateLogFilter;
    const searchMatches = !query || item.textContent.toLocaleLowerCase('id-ID').includes(query);
    const visible = categoryMatches && searchMatches;
    item.hidden = !visible;
    if (visible) visibleCount += 1;
  });
  document.querySelectorAll('[data-log-filter]').forEach((button) => {
    const filter = button.dataset.logFilter;
    const active = filter === activePrivateLogFilter;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
    const count = button.querySelector('[data-filter-count]');
    if (count) count.textContent = String(categoryCounts[filter] ?? 0);
  });
  if (filterSummary) {
    filterSummary.textContent = items.length
      ? `${visibleCount.toLocaleString('id-ID')} dari ${items.length.toLocaleString('id-ID')} event ditampilkan`
      : 'Belum ada event untuk ditampilkan';
  }
  if (emptyState) emptyState.hidden = !items.length || visibleCount > 0;
}

// --- Badge notifikasi Log Bot (story baru, realtime, per akun) ---
// Angkanya tersimpan di perangkat per akun, jadi refresh tidak
// menghilangkannya — hanya masuk ke halaman Log Bot yang mereset. Dua nilai
// disimpan: angka belum dibaca + penanda terakhir yang sudah dihitung,
// supaya hitungan tidak ganda setelah refresh.
function privateLogUnreadStorageKey() {
  return `readsw-log-bot-unread-${currentUser?.id || 'anon'}`;
}
function privateLogCountedStorageKey() {
  return `readsw-log-bot-counted-${currentUser?.id || 'anon'}`;
}
function loadPrivateLogUnreadCount() {
  try {
    const value = Number(window.localStorage.getItem(privateLogUnreadStorageKey()));
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch { return 0; }
}
function savePrivateLogUnreadCount(count) {
  try { window.localStorage.setItem(privateLogUnreadStorageKey(), String(Math.max(0, count))); } catch { /* Badge tetap jalan tanpa storage. */ }
}
function loadPrivateLogCountedIdentity() {
  try { return window.localStorage.getItem(privateLogCountedStorageKey()); } catch { return null; }
}
function savePrivateLogCountedIdentity(identity) {
  try { if (identity) window.localStorage.setItem(privateLogCountedStorageKey(), identity); } catch { /* Badge tetap jalan tanpa storage. */ }
}
function privateLogEntryIdentity(entry) {
  return entry ? String(entry.id || `${entry.createdAt}:${entry.event}`) : null;
}
// Klasifikasi story mengikuti buildPrivateLogEntry: entri story (details.kind
// 'story' atau teks story/status) dihitung, entri perhatian/bot/WhatsApp tidak.
function isStoryLogEntry(entry) {
  if (entry?.details?.kind === 'story') return true;
  const lower = String(entry?.event || '').toLowerCase();
  if (/gagal|terputus|kedaluwarsa|dihapus/.test(lower)) return false;
  if (/menerima.*(story|status)|pembaruan story|pembaruan status/.test(lower)) return true;
  if (/bot|worker/.test(lower)) return false;
  return /story|status/.test(lower);
}
// Log terurut lama -> baru: hitung story yang datang setelah penanda yang
// sudah dihitung. Penanda tidak ditemukan (log bergeser melewati 100 entri)
// berarti tidak ada yang dihitung — jangan menebak, supaya angka tidak
// melonjak tiba-tiba.
function countNewStoryEntries(logs, seenIdentity) {
  if (!seenIdentity) return 0;
  const index = logs.findIndex((entry) => privateLogEntryIdentity(entry) === seenIdentity);
  if (index < 0) return 0;
  return logs.slice(index + 1).filter(isStoryLogEntry).length;
}
function renderPrivateLogBadge(count) {
  privateLogUnreadStoryCount = count > 0 ? count : 0;
  updateMenuToggleAlert();
  const item = document.querySelector('#private-log-nav');
  if (!item) return;
  let badge = item.querySelector('.nav-badge');
  if (!privateLogUnreadStoryCount) {
    badge?.remove();
    return;
  }
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'nav-badge';
    item.append(badge);
  }
  // Angka notif tampil apa adanya, tanpa batas 99+: berapa pun story yang
  // belum dibaca, itulah yang ditampilkan secara realtime.
  badge.textContent = String(privateLogUnreadStoryCount);
}
function markPrivateLogSeen() {
  // Dipanggil saat halaman Log Bot dibuka: semua yang sudah ada dianggap dibaca.
  privateLogUnreadStoryCount = 0;
  privateLogRestoredActivitySession = false;
  savePrivateLogUnreadCount(0);
  if (lastPrivateLogIdentity) savePrivateLogCountedIdentity(lastPrivateLogIdentity);
  renderPrivateLogBadge(0);
}

// --- Obrolan: chat realtime semua akun (Admin Utama, admin, member) ---
const CHAT_EMOJIS = ['😀', '😂', '😍', '🥰', '😎', '🤔', '😢', '😡', '👍', '👎', '🙏', '👏', '💚', '❤️', '🔥', '🎉', '✨', '😅', '😭', '🤣', '😴', '🤝', '👋', '🙌'];
// Reaksi cepat ala WhatsApp di picker reaksi (tombol + membuka semua emoji).
const CHAT_REACTION_QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
function chatRoleLabel(user) {
  return user?.isMainAdmin ? 'Admin Utama' : user?.role === 'admin' ? 'Admin' : 'Member';
}
function chatRoleIconName(user) {
  return user?.isMainAdmin ? 'crown' : user?.role === 'admin' ? 'shield' : 'user';
}
// Warna nama pengirim ala grup WhatsApp: member biasa putih, admin hijau,
// Admin Utama BIRU — beda jelas dari orang lain di semua halaman.
// Lencana peran tetap emas (itu penanda peran, bukan nama).
const CHAT_ROLE_NAME_COLORS = { mainAdmin: '#53bdeb', admin: '#3ee69a' };
function chatRoleNameColor(user) {
  if (user?.isMainAdmin) return CHAT_ROLE_NAME_COLORS.mainAdmin;
  if (user?.role === 'admin') return CHAT_ROLE_NAME_COLORS.admin;
  return '#e9edef';
}
function chatNameColor(name, message) {
  return chatRoleNameColor(message);
}
let chatLastTyping = [];
function chatWaSubtitleNames() {
  const names = [];
  const seen = new Set();
  const me = currentUser?.displayName || currentUser?.username;
  if (me) { names.push('Kamu'); seen.add(currentUser.id); }
  for (const message of chatMessages) {
    const label = message.displayName || message.username;
    if (!label || seen.has(message.userId)) continue;
    seen.add(message.userId);
    names.push(label);
  }
  return names;
}
function renderChatWaSubtitle() {
  const el = document.querySelector('#chat-wa-subtitle');
  if (!el) return;
  const entries = (chatLastTyping || []).filter((entry) => entry.displayName || entry.username);
  if (entries.length) {
    const names = entries.map((entry) => entry.displayName || entry.username);
    const label = names.length === 1
      ? `${names[0]} sedang mengetik`
      : names.length === 2
        ? `${names[0]} dan ${names[1]} sedang mengetik`
        : `${names[0]}, ${names[1]} dan ${names.length - 2} lainnya sedang mengetik`;
    el.textContent = `${label}…`;
    el.classList.add('is-typing');
    renderChatHeroOnlineDot();
    return;
  }
  el.classList.remove('is-typing');
  // Chat private (1 lawan 1) memakai subtitle ala WhatsApp: sedang mengetik
  // sudah ditangani di atas; kalau tidak, tampilkan Online atau terakhir
  // dilihat lawan bicara — jangan pernah 'Kamu', itu nama diri sendiri.
  if (chatRoomIsPrivate(chatActiveRoom)) {
    const other = chatPrivateWith(chatActiveRoom);
    if (other) {
      const presence = chatPrivatePresence?.userId === other.id ? chatPrivatePresence : null;
      if (presence?.panelActive) {
        el.textContent = 'Online';
        renderChatHeroOnlineDot();
        return;
      }
      if (presence?.lastSeen) {
        el.textContent = `terakhir dilihat ${chatLastSeenLabel(presence.lastSeen)}`;
        renderChatHeroOnlineDot();
        return;
      }
      el.textContent = chatRoleLabel(other);
      renderChatHeroOnlineDot();
      return;
    }
  }
  const names = chatWaSubtitleNames();
  el.textContent = names.length
    ? names.slice(0, 4).join(', ') + (names.length > 4 ? ` dan ${names.length - 4} lainnya` : '')
    : 'Semua akun';
  renderChatHeroOnlineDot();
}
// Titik hijau online di avatar hero (chat private), ala WhatsApp: hanya
// tampil kalau lawan bicara sedang online di panel.
function renderChatHeroOnlineDot() {
  const dot = document.querySelector('.chat-hero-online-dot');
  if (!dot) return;
  const other = chatRoomIsPrivate(chatActiveRoom) ? chatPrivateWith(chatActiveRoom) : null;
  dot.hidden = !(other && chatPrivatePresence?.userId === other.id && chatPrivatePresence.panelActive);
}
// Label 'terakhir dilihat' ala WhatsApp, dihitung dalam WIB: hari ini jamnya
// saja, kemarin pakai kata kemarin, selebihnya tanggal lengkap.
// Label waktu Indonesia untuk jam WIB: tengah malam 00–04, pagi 05–10,
// siang 11–14, sore 15–18, malam 19–23 — dipakai di "terakhir dilihat"
// sebagai pengganti AM/PM.
function chatTimeOfDayLabel(hour) {
  if (hour < 5) return 'tengah malam';
  if (hour < 11) return 'pagi';
  if (hour < 15) return 'siang';
  if (hour < 19) return 'sore';
  return 'malam';
}
function chatLastSeenLabel(lastSeen) {
  try {
    const date = new Date(lastSeen);
    if (Number.isNaN(date.getTime())) return '';
    const fmt = (options) => new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', ...options }).format(date);
    const dayKey = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' });
    const nowParts = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const yesterdayKey = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(yesterday);
    const hour24 = Number(fmt({ hour: '2-digit', hourCycle: 'h23' })) % 24;
    const period = chatTimeOfDayLabel(hour24);
    const time = fmt({ hour: '2-digit', minute: '2-digit', hour12: true }).replace(/\s*[A-Za-z]+$/, '');
    if (dayKey === nowParts) return `hari ini ${time} ${period}`;
    if (dayKey === yesterdayKey) return `kemarin ${time} ${period}`;
    return `${fmt({ day: 'numeric', month: 'short', year: 'numeric' })} ${time} ${period}`;
  } catch { return ''; }
}
// Penanda baca lokal disimpan per ruang: badge Public tidak boleh tercampur
// dengan badge Admin atau chat private. Tanpa ruang aktif, pakai 'public'.
function chatRoomStorageSuffix() {
  if (!chatActiveRoom) return 'public';
  return chatActiveRoom.startsWith('private:') ? `private-${chatActiveRoom.slice('private:'.length)}` : chatActiveRoom;
}
function chatUnreadStorageKey() {
  return `readsw-chat-unread-${currentUser?.id || 'anon'}-${chatRoomStorageSuffix()}`;
}
function chatSeenStorageKey() {
  return `readsw-chat-seen-${currentUser?.id || 'anon'}-${chatRoomStorageSuffix()}`;
}
function loadChatUnreadCount() {
  try {
    const value = Number(window.localStorage.getItem(chatUnreadStorageKey()));
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch { return 0; }
}
function saveChatUnreadCount(count) {
  try { window.localStorage.setItem(chatUnreadStorageKey(), String(Math.max(0, count))); } catch { /* Badge tetap jalan tanpa storage. */ }
}
function loadChatSeenAt() {
  try { return window.localStorage.getItem(chatSeenStorageKey()); } catch { return null; }
}
function saveChatSeenAt(value) {
  try { if (value) window.localStorage.setItem(chatSeenStorageKey(), value); } catch { /* Badge tetap jalan tanpa storage. */ }
}
function renderChatBadge(count) {
  chatUnreadCount = count > 0 ? count : 0;
  updateMenuToggleAlert();
  const item = document.querySelector('#chat-nav');
  if (!item) return;
  const wrap = chatNavBadgesWrap(item);
  let badge = wrap.querySelector('.nav-badge');
  if (!chatUnreadCount) {
    badge?.remove();
    return;
  }
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'nav-badge';
    wrap.append(badge);
  }
  // Angka notif tampil apa adanya, tanpa batas 99+: berapa pun pesan yang
  // belum dibaca, itulah yang ditampilkan secara realtime.
  badge.textContent = String(chatUnreadCount);
}
// Badge menu Obrolan = total semua ruang (ruang aktif + ruang lain): angka di
// menu tidak boleh hanya menghitung ruang yang sedang dibuka — pesan private
// yang masuk saat Public dibuka harus tetap terlihat di menu.
// chatUnreadCount sengaja tidak disentuh di sini: ia tetap hitungan ruang
// aktif (dipakai updateMenuToggleAlert + penyimpanan per akun).
function renderChatRoomsBadge(total) {
  updateMenuToggleAlert();
  const item = document.querySelector('#chat-nav');
  if (!item) return;
  const wrap = chatNavBadgesWrap(item);
  let badge = wrap.querySelector('.nav-badge');
  if (!total) {
    badge?.remove();
    return;
  }
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'nav-badge';
    wrap.append(badge);
  }
  badge.textContent = String(total);
}
// Wadah lencana di menu Obrolan: semua lencana (jumlah belum dibaca + @)
// duduk di dalam satu wadah yang menempel di ujung kanan menu — tanpa wadah,
// dua lencana yang sama-sama punya margin-left:auto membagi ruang kosong
// sehingga @1 jatuh di tengah menu, bukan di kanan.
function chatNavBadgesWrap(item) {
  let wrap = item.querySelector('.nav-badges');
  if (!wrap) {
    wrap = document.createElement('span');
    wrap.className = 'nav-badges';
    item.append(wrap);
  }
  return wrap;
}
function markChatSeen() {
  // Dipanggil saat ruang Obrolan dibuka: semua pesan yang sudah ada dianggap dibaca.
  // Kalau pemilih ruang yang tampil (belum ada ruang aktif), badge tiap ruang
  // dibiarkan apa adanya — badge baru hilang saat ruangnya dibuka.
  if (!chatActiveRoom) return;
  chatUnreadCount = 0;
  saveChatUnreadCount(0);
  const latest = chatMessages.at(-1);
  if (latest?.createdAt) {
    chatSeenAt = latest.createdAt;
    saveChatSeenAt(chatSeenAt);
  }
  renderChatBadge(0);
  // Penanda server ikut maju supaya badge ruang lain dihitung dari angka yang
  // benar; begitu server menjawab, pemilih ruang memuat ulang totalnya.
  void markChatRoomSeen(chatActiveRoom).then(() => { void loadChatRooms(); });
}
function chatMentionsStorageKey() {
  return `readsw-chat-mentions-${currentUser?.id || 'anon'}`;
}
function loadChatMentionIds() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(chatMentionsStorageKey()) || '[]');
    if (!Array.isArray(parsed)) return [];
    // Entri lama berupa id string (tanpa ruang): ruangnya tidak diketahui,
    // tetap disimpan supaya tombol @ lama masih bisa dipakai.
    return parsed
      .map((entry) => (typeof entry === 'string' ? { id: entry, room: null } : entry))
      .filter((entry) => entry && typeof entry.id === 'string');
  } catch { return []; }
}
function saveChatMentionIds(ids) {
  try { window.localStorage.setItem(chatMentionsStorageKey(), JSON.stringify(ids)); } catch { /* @ tetap jalan tanpa storage. */ }
}
// Balasan yang sudah diklik tombol @-nya tidak boleh muncul lagi: poll
// berikutnya tetap melihat pesan yang sama, jadi id-nya dicatat terpisah.
function chatMentionsSeenStorageKey() {
  return `readsw-chat-mentions-seen-${currentUser?.id || 'anon'}`;
}
function loadChatMentionSeenIds() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(chatMentionsSeenStorageKey()) || '[]');
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch { return []; }
}
function saveChatMentionSeenIds(ids) {
  try { window.localStorage.setItem(chatMentionsSeenStorageKey(), JSON.stringify(ids)); } catch { /* @ tetap jalan tanpa storage. */ }
}
// Balasan ke pesan sendiri: replyTo menyimpan userId si pengirim pesan asli.
function isChatMentionFor(message, userId) {
  return Boolean(message?.replyTo?.userId) && message.replyTo.userId === userId && message.userId !== userId;
}
// Balasan ke pesan sendiri dicatat beserta ruangnya: tanpa ruang, tombol @
// tidak tahu harus membuka ruang mana, dan entri balasan yang sudah dihapus
// tidak bisa dibersihkan saat ruangnya dimuat.
function collectChatMentions(messages, room) {
  if (!currentUser) return;
  const known = new Set(chatMentionIds.map((entry) => entry.id));
  const seen = new Set(chatMentionsSeenIds);
  let changed = false;
  for (const message of messages) {
    if (isChatMentionFor(message, currentUser.id) && !known.has(message.id) && !seen.has(message.id)) {
      known.add(message.id);
      chatMentionIds.push({ id: message.id, room: room || null });
      changed = true;
    }
  }
  if (changed) saveChatMentionIds(chatMentionIds);
}
// @ untuk balasan yang sudah dihapus tidak boleh nempel selamanya: saat
// ruangnya dimuat, entri yang pesannya sudah tidak ada di ruang itu
// dihapus. Daftar terpotong (100 pesan) tidak diprune — balasannya bisa
// jadi lebih lama dari jendela itu.
function pruneChatMentionsForRoom(room, messages) {
  if (!room || !Array.isArray(messages) || messages.length >= 100) return;
  const ids = new Set(messages.map((message) => message.id));
  const before = chatMentionIds.length;
  chatMentionIds = chatMentionIds.filter((entry) => entry.room !== room || ids.has(entry.id));
  if (chatMentionIds.length !== before) {
    saveChatMentionIds(chatMentionIds);
    renderChatMentionBadge();
  }
}
// @ tag/reply dibedakan warnanya menurut jenis ruang: balasan di Obrolan
// Public/Admin (grup) kuning, balasan di chat private biru — supaya dari
// menu saja sudah ketahuan @-nya dari grup atau dari private.
function chatMentionIsPrivate(entry) {
  return Boolean(entry?.room && String(entry.room).startsWith('private:'));
}
function renderChatMentionBadge() {
  const groupCount = chatMentionIds.filter((entry) => !chatMentionIsPrivate(entry)).length;
  const privateCount = chatMentionIds.filter((entry) => chatMentionIsPrivate(entry)).length;
  const count = chatMentionIds.length;
  const item = document.querySelector('#chat-nav');
  if (item) {
    const wrap = chatNavBadgesWrap(item);
    const unreadBadge = wrap.querySelector('.nav-badge');
    const syncBadge = (className, value) => {
      let badge = wrap.querySelector(`.${className}`);
      if (!value) {
        badge?.remove();
        return;
      }
      if (!badge) {
        badge = document.createElement('span');
        badge.className = className;
      }
      badge.textContent = `@${value}`;
      // @ duduk sebelum lencana jumlah belum dibaca, di dalam wadah kanan.
      if (unreadBadge && badge.nextSibling !== unreadBadge) wrap.insertBefore(badge, unreadBadge);
      else if (!unreadBadge && !wrap.contains(badge)) wrap.append(badge);
    };
    syncBadge('nav-mention-badge', groupCount);
    syncBadge('nav-mention-badge-private', privateCount);
  }
  const jump = document.querySelector('#chat-mention-jump');
  if (jump) {
    jump.hidden = !count;
    const countEl = jump.querySelector('#chat-mention-count');
    if (countEl) countEl.textContent = String(count);
    // Warna tombol @ mengikuti @ berikutnya: biru kalau dari private.
    jump.classList.toggle('is-private', chatMentionIsPrivate(chatMentionIds[0]));
  }
}
function flashChatMessageRow(row) {
  if (!row) return;
  row.classList.remove('chat-row-flash');
  void row.offsetWidth;
  row.classList.add('chat-row-flash');
  window.setTimeout(() => row.classList.remove('chat-row-flash'), 1700);
}
function jumpToChatMessage(messageId) {
  const list = document.querySelector('#chat-messages');
  if (!list) return false;
  const row = list.querySelector(`[data-message-id="${messageId}"]`);
  if (!row) return false;
  row.scrollIntoView({ behavior: 'smooth', block: 'center' });
  flashChatMessageRow(row);
  return true;
}
async function jumpToNextChatMention() {
  const entry = chatMentionIds[0];
  if (!entry) return;
  const id = entry.id;
  // Balasan di ruang lain: buka ruangnya dulu, baru lompat ke pesannya.
  if (entry.room && entry.room !== chatActiveRoom) {
    openChatRoom(entry.room);
    for (let attempt = 0; attempt < 16; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 250));
      if (jumpToChatMessage(id)) break;
      if (chatActiveRoom !== entry.room) break;
    }
  }
  const found = jumpToChatMessage(id);
  // Satu klik menandai satu balasan sudah dilihat: angka berkurang satu,
  // dan id-nya dicatat supaya poll berikutnya tidak menambahkannya lagi.
  chatMentionIds = chatMentionIds.slice(1);
  saveChatMentionIds(chatMentionIds);
  if (!chatMentionsSeenIds.includes(id)) {
    chatMentionsSeenIds = [...chatMentionsSeenIds, id];
    saveChatMentionSeenIds(chatMentionsSeenIds);
  }
  renderChatMentionBadge();
  if (!found) showToast('Pesan yang membalasmu sudah tidak ada di daftar ini.');
}
// Bar atas Obrolan bisa diciutkan supaya ruang daftar pesan lebih luas;
// pilihannya tersimpan per akun, seperti @ balasan.
function chatHeroCollapsedStorageKey() {
  return `readsw-chat-hero-collapsed-${currentUser?.id || 'anon'}`;
}
function loadChatHeroCollapsed() {
  try { return window.localStorage.getItem(chatHeroCollapsedStorageKey()) === '1'; } catch { return false; }
}
function saveChatHeroCollapsed(value) {
  try { window.localStorage.setItem(chatHeroCollapsedStorageKey(), value ? '1' : '0'); } catch { /* bar atas tetap jalan tanpa storage. */ }
}
function applyChatHeroCollapsed(collapsed) {
  document.querySelector('#chat')?.classList.toggle('is-hero-collapsed', collapsed);
  const toggle = document.querySelector('#chat-hero-toggle');
  toggle?.setAttribute('aria-expanded', String(!collapsed));
  toggle?.setAttribute('aria-label', collapsed ? 'Buka bar atas Obrolan' : 'Ciutkan bar atas Obrolan');
}
function toggleChatHeroCollapsed() {
  const collapsed = !document.querySelector('#chat')?.classList.contains('is-hero-collapsed');
  applyChatHeroCollapsed(collapsed);
  saveChatHeroCollapsed(collapsed);
}
function countNewChatMessages(messages, seenAt) {
  // Belum pernah membuka Obrolan: semua pesan orang lain belum dibaca —
  // pesan pertama pun harus memunculkan notif, bukan dianggap sudah dilihat.
  if (!seenAt) return messages.filter((message) => message.userId !== currentUser?.id).length;
  return messages.filter((message) => message.userId !== currentUser?.id && String(message.createdAt || '') > seenAt).length;
}
function formatChatTime(createdAt) {
  try {
    return new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Jakarta' }).format(new Date(createdAt));
  } catch { return ''; }
}
function formatChatDay(createdAt) {
  try {
    const date = new Date(createdAt);
    const now = new Date();
    const yesterday = new Date();
    yesterday.setDate(now.getDate() - 1);
    const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (sameDay(date, now)) return 'Hari ini';
    if (sameDay(date, yesterday)) return 'Kemarin';
    return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
  } catch { return ''; }
}
function chatAvatarSrc(message) {
  if (message.avatar === 'uploaded') {
    return `/api/admin/user-avatar?userId=${encodeURIComponent(message.userId)}`;
  }
  return avatarPresetSrc(message.avatar);
}
function startChatPolling() {
  if (chatPollTimer) return;
  chatPollTimer = window.setInterval(() => {
    if (currentUser && document.visibilityState === 'visible') void loadChatMessages();
  }, 5000);
  // Timer pemilih ruang (15 detik): badge tiap ruang + badge menu harus
  // naik realtime walau pesannya masuk ke ruang yang sedang tidak dibuka.
  startChatRoomsPolling();
  void loadChatRooms();
}
function stopChatPolling() {
  if (chatPollTimer) window.clearInterval(chatPollTimer);
  chatPollTimer = null;
  stopChatRoomsPolling();
}
function chatMessagesSignature(messages) {
  const last = messages.at(-1);
  const tail = last ? `${last.id}@${last.createdAt}` : 'none';
  // Identitas pengirim ikut dihitung: ganti avatar/nama harus merender ulang
  // daftarnya — kalau tidak, pesan lama tetap memakai avatar lama di layar
  // walau server sudah mengembalikan foto baru.
  // Isi pesan dan penanda edit ikut dihitung: edit pesan harus merender ulang
  // daftar di semua layar (pengirim dan penerima) tanpa menunggu pesan baru —
  // kalau tidak, teks baru tidak tampil sampai ada yang mengirim lagi.
  const identities = messages.map((message) => `${message.userId || ''}:${message.avatar || ''}:${message.displayName || ''}:${message.text || ''}:${message.editedAt || ''}:${message.status || ''}:${(message.reactions || []).map((reaction) => `${reaction.userId || ''}:${reaction.emoji || ''}`).join('|')}`).join(',');
  // Penonton ikut dihitung: pesan sendiri tampil di kanan, pesan orang lain
  // di kiri — ganti akun tanpa ini membuat baris lama tetap memakai
  // kiri/kanan akun sebelumnya sampai ada pesan baru.
  const viewer = currentUser?.id || '';
  return `${viewer}:${messages.length}:${tail}${identities ? `:${identities}` : ''}`;
}
async function loadChatMessages() {
  if (!currentUser) return;
  // Fetch ruang lama yang masih jalan tidak boleh memblokir fetch ruang
  // baru; hasilnya dibuang setelah await (lihat bawah).
  if (chatLoading && chatLoadingRoom === chatActiveRoom) return;
  chatLoading = true;
  const room = chatActiveRoom;
  chatLoadingRoom = room;
  // Pulihkan badge dari storage (per akun, per ruang) sebelum fetch: refresh
  // tidak boleh menghilangkan angka yang belum dibaca. Ganti ruang memulihkan
  // ulang badge ruang itu (kuncinya beda tiap ruang).
  if (chatBadgeRestoredFor !== `${currentUser.id}:${chatRoomStorageSuffix()}`) {
    chatBadgeRestoredFor = `${currentUser.id}:${chatRoomStorageSuffix()}`;
    chatUnreadCount = loadChatUnreadCount();
    chatSeenAt = loadChatSeenAt();
  }
  // Pulihkan @ balasan dari storage (per akun): refresh tidak boleh
  // menghilangkan angka — hanya klik tombol @ yang mengurangi satu.
  if (chatMentionsRestoredFor !== currentUser.id) {
    chatMentionsRestoredFor = currentUser.id;
    chatMentionIds = loadChatMentionIds();
    chatMentionsSeenIds = loadChatMentionSeenIds();
    applyChatHeroCollapsed(loadChatHeroCollapsed());
    renderChatMentionBadge();
  }
  // Pemilih ruang tampil (belum ada ruang aktif): tidak ada pesan yang
  // di-fetch — badge tiap ruang dijaga timer pemilih ruang.
  if (!chatActiveRoom) {
    chatLoading = false;
    return;
  }
  try {
    const result = await api(`/api/chat/messages?room=${encodeURIComponent(chatActiveRoom)}`);
    // Ruang sudah diganti saat fetch jalan: hasil ruang lama dibuang —
    // jangan render pesan, presence, atau typing ruang lama ke ruang baru.
    if (chatActiveRoom !== room) return;
    const messages = Array.isArray(result.messages) ? result.messages : [];
    const latest = messages.at(-1);
    collectChatMentions(messages, chatActiveRoom);
    pruneChatMentionsForRoom(chatActiveRoom, messages);
    renderChatMentionBadge();
    if (activeWorkspacePage === 'chat') {
      const signature = chatMessagesSignature(messages);
      chatMessages = messages;
      // Kehadiran lawan bicara (Online / terakhir dilihat) ikut segar tiap
      // poll 5 detik, bukan cuma tiap poll daftar ruang 15 detik.
      if (chatRoomIsPrivate(chatActiveRoom) && result.presence?.userId) {
        chatPrivatePresence = result.presence;
        renderChatWaSubtitle();
      }
      // Daftar hanya dirender ulang bila pesannya berubah: poll tiap 5 detik
      // yang membangun ulang seluruh daftar mematikan scroll yang sedang jalan.
      if (signature !== chatLastRenderedSignature) {
        // Saat sedang mengedit, daftar tidak dirender ulang: poll yang
        // membangun ulang daftar akan menghapus textarea yang sedang diketik.
        // Datanya tetap diperbarui (chatMessages); render menyusul setelah
        // Simpan/Batal, dan tanda terakhir sengaja tidak diperbarui supaya
        // poll berikutnya langsung merender ulang.
        if (!chatEditingId) {
          renderChatMessages();
          chatLastRenderedSignature = signature;
          // Pesan baru yang tampil di layar langsung ditandai dibaca di
          // server — kalau tidak, centang biru pengirim baru berubah saat
          // penerima keluar-masuk ruang, bukan saat pesannya dibaca.
          if (!chatRestoredSession) markChatSeen();
        }
      }
      renderChatTyping(Array.isArray(result.typing) ? result.typing : []);
      // Pesan yang tampil di layar dianggap dibaca — kecuali sesi yang
      // dipulihkan setelah refresh, yang badge-nya bertahan sampai pengguna
      // keluar lalu masuk lagi ke Obrolan.
      if (!chatRestoredSession && latest?.createdAt) {
        chatSeenAt = latest.createdAt;
        saveChatSeenAt(chatSeenAt);
      }
    } else {
      chatUnreadCount += countNewChatMessages(messages, chatSeenAt);
      if (latest?.createdAt) {
        chatSeenAt = latest.createdAt;
        saveChatSeenAt(chatSeenAt);
      }
      // Badge menu = total semua ruang, bukan cuma ruang aktif: pesan private
      // yang masuk saat Public dibuka harus tetap terlihat di menu.
      renderChatRoomsBadge(chatUnreadCount + chatRoomsOtherUnread);
      saveChatUnreadCount(chatUnreadCount);
      chatMessages = messages;
      renderChatTyping([]);
    }
  } catch {
    // Poll gagal (misalnya sesi habis): badge dan pesan lama tetap tampil.
  } finally {
    if (chatLoadingRoom === room) chatLoading = false;
  }
}
// --- Ruang Obrolan: Public, Admin, dan chat private ---
// Pemilih ruang menampilkan Public (semua akun), Admin (khusus Admin Utama +
// admin biasa), dan daftar chat private. Badge angka tiap ruang dihitung
// server dari penanda sudah dibaca (POST /api/chat/seen); badge menu Obrolan
// adalah total semua ruang, bukan cuma ruang yang sedang dibuka.
function chatPrivateWith(room) {
  if (!chatRoomIsPrivate(room)) return null;
  const fromServer = chatPrivates.find((item) => item.id === room);
  if (fromServer?.with) return fromServer.with;
  // Percakapan yang baru dibuka dari avatar belum ada di server: namanya
  // diambil dari daftar private yang diingat di perangkat ini.
  const otherId = room.slice('private:'.length);
  return loadChatPrivateRecents().find((item) => item.id === otherId) || null;
}
function chatRoomDisplayName(room) {
  if (room === 'public') return 'Obrolan Public';
  if (room === 'admin') return 'Obrolan Admin';
  if (typeof room === 'string' && room.startsWith('private:')) {
    const other = chatPrivateWith(room);
    return other?.displayName || other?.username || 'Chat Private';
  }
  return 'Obrolan';
}
function chatRoomIsPrivate(room) {
  return typeof room === 'string' && room.startsWith('private:');
}
function chatRoomsOtherUnreadCount() {
  return [...chatRooms, ...chatPrivates]
    .filter((item) => item.id !== chatActiveRoom)
    .reduce((sum, item) => sum + (Number(item.unread) || 0), 0);
}
async function loadChatRooms() {
  if (!currentUser) return;
  try {
    const result = await api('/api/chat/rooms');
    chatRooms = Array.isArray(result.rooms) ? result.rooms : [];
    chatPrivates = Array.isArray(result.private) ? result.private : [];
    chatRoomsOtherUnread = chatRoomsOtherUnreadCount();
    // @ realtime: balasan ke pesanku di ruang mana pun ikut terhitung dari
    // pesan terakhir tiap ruang — tidak perlu membuka ruangnya dulu.
    for (const entry of [...chatRooms, ...chatPrivates]) {
      if (entry.lastMessage) collectChatMentions([entry.lastMessage], entry.id);
    }
    renderChatMentionBadge();
    renderChatRooms();
    renderChatRoomsBadge(chatUnreadCount + chatRoomsOtherUnread);
    // Kehadiran lawan bicara di ruang private aktif ikut segar dari daftar
    // ruang (cadangan bila poll pesan sedang tidak jalan).
    if (chatRoomIsPrivate(chatActiveRoom)) {
      const otherId = chatActiveRoom.slice('private:'.length);
      const entry = chatPrivates.find((item) => item.with?.id === otherId);
      if (entry?.with) {
        chatPrivatePresence = { userId: entry.with.id, panelActive: Boolean(entry.with.panelActive), lastSeen: entry.with.lastSeen || null };
        renderChatWaSubtitle();
      }
    }
  } catch {
    // Badge dan pemilih ruang tetap memakai data terakhir bila fetch gagal.
  }
}
function startChatRoomsPolling() {
  if (chatRoomsTimer) return;
  chatRoomsTimer = window.setInterval(() => {
    if (currentUser && document.visibilityState === 'visible') void loadChatRooms();
  }, 15000);
}
function stopChatRoomsPolling() {
  if (chatRoomsTimer) window.clearInterval(chatRoomsTimer);
  chatRoomsTimer = null;
}
async function markChatRoomSeen(room) {
  try {
    await api('/api/chat/seen', { method: 'POST', body: JSON.stringify({ room }) });
  } catch {
    // Badge diperbarui timer pemilih ruang berikutnya.
  }
}
// Chat private yang pernah dibuka dari avatar (belum tentu ada pesannya):
// namanya tetap muncul di pemilih ruang walau belum ada pesan terkirim.
function chatPrivateRecentsKey() {
  return `readsw-chat-private-recent-${currentUser?.id || 'anon'}`;
}
function loadChatPrivateRecents() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(chatPrivateRecentsKey()) || '[]');
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === 'string') : [];
  } catch { return []; }
}
function saveChatPrivateRecents(items) {
  try {
    window.localStorage.setItem(chatPrivateRecentsKey(), JSON.stringify(items.slice(0, 20)));
  } catch {
    // Daftar private tetap jalan tanpa storage.
  }
}
function rememberChatPrivate(withUser) {
  if (!withUser?.id || withUser.id === currentUser?.id) return;
  const recents = loadChatPrivateRecents().filter((item) => item.id !== withUser.id);
  recents.unshift({
    id: withUser.id,
    username: withUser.username,
    displayName: withUser.displayName || withUser.username,
    avatar: withUser.avatar,
    role: withUser.role,
    isMainAdmin: Boolean(withUser.isMainAdmin),
  });
  saveChatPrivateRecents(recents);
}
// Di dalam ruang Obrolan di HP, chat tampil layar penuh ala WhatsApp:
// topbar aplikasi disembunyikan (yang tersisa hanya header ruang) dan
// padding content-wrap dihapus. Kelas ini disinkronkan di setiap perubahan
// ruang/halaman supaya tidak pernah nyangkut di halaman lain.
function syncChatRoomFullscreen() {
  document.body.classList.toggle('chat-room-open', Boolean(chatActiveRoom) && activeWorkspacePage === 'chat');
}
function openChatRoom(room) {
  if (!currentUser) return;
  // Obrolan Admin khusus Admin Utama dan admin biasa: member yang mengetuk
  // mendapat notifikasi di layar, ruangnya tidak terbuka.
  if (room === 'admin' && currentUser.role !== 'admin') {
    showToast('Obrolan Admin hanya untuk Admin Utama dan admin.');
    return;
  }
  chatActiveRoom = room;
  chatLastRenderedSignature = '';
  chatMessages = [];
  setChatReply(null);
  chatEditingId = null;
  closeChatAvatarMenu();
  closeChatReactionPicker();
  closeChatReactionWho();
  // Di dalam ruang, halaman chat jadi luas ala WhatsApp (lebar penuh,
  // setinggi layar); di pemilih ruang kembali ke kartu biasa.
  document.querySelector('#chat')?.classList.add('is-in-room');
  renderChatHero();
  // Ganti ruang: daftar dan subtitle langsung dibersihkan — kalau tidak,
  // pesan dan subtitle ruang lama tetap tampil sampai fetch ruang baru
  // selesai (itu glitch-nya).
  chatPrivatePresence = null;
  renderChatTyping([]);
  renderChatMessages();
  showChatRoomView();
  markChatSeen();
  void loadChatMessages();
  syncChatRoomFullscreen();
  fitChatPageToVisibleViewport();
}
function showChatRooms() {
  chatActiveRoom = null;
  chatLastRenderedSignature = '';
  chatMessages = [];
  setChatReply(null);
  chatEditingId = null;
  closeChatAvatarMenu();
  closeChatReactionPicker();
  closeChatReactionWho();
  document.querySelector('#chat')?.classList.remove('is-in-room');
  renderChatHero();
  showChatPickerView();
  void loadChatRooms();
  syncChatRoomFullscreen();
  fitChatPageToVisibleViewport();
}
function showChatPickerView() {
  document.querySelector('#chat-rooms')?.removeAttribute('hidden');
  document.querySelector('#chat-room-view')?.setAttribute('hidden', '');
}
function showChatRoomView() {
  document.querySelector('#chat-rooms')?.setAttribute('hidden', '');
  document.querySelector('#chat-room-view')?.removeAttribute('hidden');
}
// Lencana peran di chat private — tampil untuk semua peran, seperti di
// Obrolan Public: Admin Utama emas beranimasi, admin hijau beranimasi,
// member polos — supaya langsung kelihatan siapa lawan bicaranya.
function chatRoleChipFor(user) {
  const chip = document.createElement('span');
  chip.className = `chat-role-chip${user?.isMainAdmin ? ' is-main-admin' : user?.role === 'admin' ? ' is-admin' : ''}`;
  chip.append(createMemberIcon(chatRoleIconName(user)), document.createTextNode(chatRoleLabel(user)));
  return chip;
}
function renderChatHero() {
  const title = document.querySelector('#chat-page-title');
  const chip = document.querySelector('.chat-hero-chip');
  const avatarWrap = document.querySelector('.chat-wa-group-avatar');
  const subtitle = document.querySelector('#chat-wa-subtitle');
  if (avatarWrap && chatHeroGroupAvatarHtml === null) chatHeroGroupAvatarHtml = avatarWrap.innerHTML;
  const back = document.querySelector('#chat-wa-back');
  if (!chatActiveRoom) {
    if (title) title.textContent = 'Obrolan';
    if (chip) chip.textContent = 'PILIH RUANG';
    // Pemilih ruang tidak punya tombol kembali — kembali hanya ada di
    // dalam ruang (Public/Admin/private). Dashboard tetap bisa dibuka
    // lewat menu Workspace.
    if (back) back.hidden = true;
    if (avatarWrap && chatHeroGroupAvatarHtml !== null) avatarWrap.innerHTML = chatHeroGroupAvatarHtml;
    if (title) title.style.color = '';
    if (subtitle) {
      subtitle.textContent = 'Pilih ruang obrolan';
      subtitle.classList.remove('is-typing');
    }
    renderChatHeroOnlineDot();
    return;
  }
  if (title) title.textContent = chatRoomDisplayName(chatActiveRoom);
  if (title) title.style.color = '';
  if (chip) chip.textContent = chatActiveRoom === 'public' ? 'PUBLIC' : chatActiveRoom === 'admin' ? 'ADMIN' : 'PRIVATE';
  if (back) { back.hidden = false; back.setAttribute('aria-label', 'Kembali ke daftar ruang'); }
  if (chatRoomIsPrivate(chatActiveRoom)) {
    const other = chatPrivateWith(chatActiveRoom);
    if (avatarWrap && other) {
      avatarWrap.replaceChildren();
      const img = document.createElement('img');
      img.className = 'chat-hero-avatar';
      img.src = chatAvatarSrc({ avatar: other.avatar, userId: other.id });
      img.alt = `Avatar ${other.displayName || other.username}`;
      img.loading = 'lazy';
      img.addEventListener('error', () => { img.src = '/avatars/avatar-01.webp'; }, { once: true });
      avatarWrap.append(img);
      // Titik hijau online di sudut avatar, ala WhatsApp.
      const dot = document.createElement('span');
      dot.className = 'chat-hero-online-dot';
      dot.setAttribute('aria-hidden', 'true');
      avatarWrap.append(dot);
    }
    // Lencana peran di samping nama lawan bicara (semua peran).
    if (title && other) title.replaceChildren(document.createTextNode(title.textContent), chatRoleChipFor(other));
    // Nama lawan bicara di hero mengikuti warna peran: Admin Utama biru.
    if (title && other) title.style.color = chatRoleNameColor(other);
  } else if (avatarWrap && chatHeroGroupAvatarHtml !== null) {
    avatarWrap.innerHTML = chatHeroGroupAvatarHtml;
  }
  renderChatHeroOnlineDot();
}
// Ikon ruang Obrolan memakai SVG (bukan emoji) supaya tampil rapi di HP dan PC.
const CHAT_ROOM_PUBLIC_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>';
const CHAT_ROOM_ADMIN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>';
const CHAT_ROOM_LOCK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
const CHAT_PRIVATE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';
const CHAT_ROLE_PROMOTE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M12 8v6"/><path d="M9 11h6"/></svg>';
const CHAT_ROLE_DEMOTE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 11h6"/></svg>';
function renderChatRooms() {
  const list = document.querySelector('#chat-rooms-list');
  if (!list) return;
  list.replaceChildren();
  const makeBadge = (unread) => {
    if (!unread) return null;
    const badge = document.createElement('span');
    badge.className = 'chat-room-badge';
    // Angka tampil apa adanya, tanpa batas 99+.
    badge.textContent = String(unread);
    return badge;
  };
  const makePreview = (lastMessage) => {
    if (!lastMessage) return 'Belum ada pesan';
    const who = lastMessage.userId === currentUser?.id ? 'Kamu' : (lastMessage.displayName || '');
    return who ? `${who}: ${lastMessage.text}` : lastMessage.text;
  };
  // Pratinjau pesan dengan nama pengirim berwarna menurut peran (Admin Utama
  // biru, admin hijau, member putih) — bukan satu warna untuk semua nama.
  const fillPreview = (preview, lastMessage) => {
    preview.replaceChildren();
    if (!lastMessage) { preview.textContent = 'Belum ada pesan'; return; }
    if (lastMessage.userId === currentUser?.id) { preview.textContent = `Kamu: ${lastMessage.text}`; return; }
    const who = lastMessage.displayName || '';
    if (!who) { preview.textContent = lastMessage.text; return; }
    const nameEl = document.createElement('span');
    nameEl.textContent = who;
    nameEl.style.color = chatRoleNameColor(lastMessage);
    preview.append(nameEl, document.createTextNode(`: ${lastMessage.text}`));
  };
  for (const room of chatRooms) {
    const isAdminRoom = room.id === 'admin';
    const locked = room.locked === true || (isAdminRoom && currentUser?.role !== 'admin');
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `chat-room-card${locked ? ' is-locked' : ''}`;
    card.setAttribute('aria-label', room.id === 'public' ? 'Buka Obrolan Public' : 'Buka Obrolan Admin');
    const icon = document.createElement('span');
    icon.className = 'chat-room-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = isAdminRoom ? CHAT_ROOM_ADMIN_ICON : CHAT_ROOM_PUBLIC_ICON;
    const copy = document.createElement('span');
    copy.className = 'chat-room-copy';
    const name = document.createElement('strong');
    name.className = 'chat-room-name';
    name.textContent = room.id === 'public' ? 'Obrolan Public' : 'Obrolan Admin';
    const desc = document.createElement('small');
    desc.className = 'chat-room-desc';
    desc.textContent = isAdminRoom ? 'Khusus Admin Utama & admin' : 'Semua akun bisa masuk';
    const preview = document.createElement('span');
    preview.className = 'chat-room-preview';
    fillPreview(preview, room.lastMessage);
    copy.append(name, desc, preview);
    card.append(icon, copy);
    if (locked) {
      const lock = document.createElement('span');
      lock.className = 'chat-room-lock';
      lock.innerHTML = CHAT_ROOM_LOCK_ICON;
      lock.setAttribute('aria-label', 'Terkunci untuk member');
      card.append(lock);
    }
    const badge = makeBadge(room.unread);
    if (badge) card.append(badge);
    // @ per ruang di kartu pemilih: kuning untuk grup, rapi di kanan atas
    // di samping lencana jumlah belum dibaca.
    const roomMentions = chatMentionIds.filter((entry) => entry.room === room.id).length;
    if (roomMentions > 0) {
      card.classList.add('has-mention');
      const mentionBadge = document.createElement('span');
      mentionBadge.className = 'chat-room-mention-badge';
      mentionBadge.textContent = `@${roomMentions}`;
      card.append(mentionBadge);
    }
    card.addEventListener('click', () => openChatRoom(room.id));
    list.append(card);
  }
  const section = document.createElement('div');
  section.className = 'chat-rooms-section';
  const heading = document.createElement('h4');
  heading.className = 'chat-rooms-section-title';
  heading.textContent = 'Chat Private';
  section.append(heading);
  const serverPrivates = chatPrivates;
  const recentIds = new Set(serverPrivates.map((item) => item.with.id));
  const recents = loadChatPrivateRecents().filter((item) => !recentIds.has(item.id));
  const allPrivates = [
    ...serverPrivates.map((item) => ({ with: item.with, lastMessage: item.lastMessage, unread: item.unread })),
    ...recents.map((item) => ({ with: item, lastMessage: null, unread: 0 })),
  ];
  if (!allPrivates.length) {
    // Keadaan kosong harus jelas dan memberi tahu caranya: ikon + judul +
    // petunjuk mulai chat private, rapi di HP.
    const empty = document.createElement('div');
    empty.className = 'chat-rooms-empty-state';
    const icon = document.createElement('span');
    icon.className = 'chat-rooms-empty-icon';
    icon.innerHTML = CHAT_PRIVATE_ICON;
    const title = document.createElement('strong');
    title.textContent = 'Belum ada chat private';
    const hint = document.createElement('span');
    hint.textContent = 'Ketuk avatar seseorang di Obrolan Public untuk mulai chat berdua.';
    empty.append(icon, title, hint);
    section.append(empty);
  }
  for (const item of allPrivates) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'chat-private-row';
    row.setAttribute('aria-label', `Chat private dengan ${item.with.displayName || item.with.username}`);
    const avatarWrap = document.createElement('span');
    avatarWrap.className = 'chat-private-avatar-wrap';
    const avatar = document.createElement('img');
    avatar.className = 'chat-private-avatar';
    avatar.src = chatAvatarSrc({ avatar: item.with.avatar, userId: item.with.id });
    avatar.alt = `Avatar ${item.with.displayName || item.with.username}`;
    avatar.loading = 'lazy';
    avatar.addEventListener('error', () => { avatar.src = '/avatars/avatar-01.webp'; }, { once: true });
    avatarWrap.append(avatar);
    // Badge angka di atas avatar: 1 berarti ada 1 pesan private belum dibaca.
    if (item.unread > 0) {
      const badge = document.createElement('span');
      badge.className = 'chat-private-badge';
      badge.textContent = String(item.unread);
      avatarWrap.append(badge);
    }
    const copy = document.createElement('span');
    copy.className = 'chat-room-copy';
    const nameRow = document.createElement('span');
    nameRow.className = 'chat-room-name-row';
    const name = document.createElement('strong');
    name.className = 'chat-room-name';
    name.textContent = item.with.displayName || item.with.username;
    // Nama lawan bicara di baris private mengikuti warna peran: Admin Utama biru.
    name.style.color = chatRoleNameColor(item.with);
    nameRow.append(name);
    // Lencana peran di samping nama (semua peran, seperti di Obrolan Public).
    nameRow.append(chatRoleChipFor(item.with));
    const preview = document.createElement('span');
    preview.className = 'chat-room-preview';
    fillPreview(preview, item.lastMessage);
    copy.append(nameRow, preview);
    row.append(avatarWrap, copy);
    // Kolom kanan baris private: jam di atas, @ biru di bawahnya — rapi
    // sejajar dengan jam, bukan menumpuk di tengah baris.
    const privateMentions = chatMentionIds.filter((entry) => entry.room === `private:${item.with.id}`).length;
    if (item.lastMessage?.createdAt || privateMentions > 0) {
      const meta = document.createElement('span');
      meta.className = 'chat-room-meta';
      if (item.lastMessage?.createdAt) {
        const time = document.createElement('span');
        time.className = 'chat-room-time';
        time.textContent = formatChatTime(item.lastMessage.createdAt);
        meta.append(time);
      }
      if (privateMentions > 0) {
        const mentionBadge = document.createElement('span');
        mentionBadge.className = 'chat-private-mention-badge';
        mentionBadge.textContent = `@${privateMentions}`;
        meta.append(mentionBadge);
      }
      row.append(meta);
    }
    row.addEventListener('click', () => {
      rememberChatPrivate(item.with);
      openChatRoom(`private:${item.with.id}`);
    });
    section.append(row);
  }
  list.append(section);
}
// Jadikan Admin / Turunkan jadi Member dari popup foto/nama Obrolan —
// tombolnya hanya tampil untuk Admin Utama (server juga menolak selain
// Admin Utama). Ada konfirmasi berisi nama target + jadi apa, lalu role
// berubah realtime dan tercatat di akun target.
async function changeChatUserRole(message) {
  const targetName = message.displayName || message.username;
  const promote = message.role !== 'admin';
  const approved = await showConfirm(promote
    ? {
      title: `Jadikan ${targetName} Admin?`,
      message: `${targetName} (@${message.username}) akan menjadi Admin dan langsung bisa membuka halaman serta ruang admin, tanpa perlu login ulang.`,
      confirmLabel: 'Jadikan Admin',
    }
    : {
      title: `Turunkan ${targetName} jadi Member?`,
      message: `${targetName} (@${message.username}) akan menjadi Member biasa dan hak adminnya langsung hilang.`,
      confirmLabel: 'Turunkan jadi Member',
      danger: true,
    });
  if (!approved) return;
  try {
    const result = await api('/api/admin/users/role', {
      method: 'POST',
      body: JSON.stringify({ userId: message.userId, role: promote ? 'admin' : 'member', confirm: true }),
    });
    showToast(promote
      ? `${result.user.displayName || result.user.username} sekarang Admin.`
      : `${result.user.displayName || result.user.username} sekarang Member biasa.`);
    chatLastRenderedSignature = '';
    void loadChatMessages();
    void loadAdminUsers();
    // Badge/kategori Aktivitas Akun langsung berubah tanpa reload dan
    // tanpa memajukan penanda login (loadAccountActivity hanya saat
    // halamannya memang sedang dibuka).
    accountActivityUsers = accountActivityUsers.map((item) => (
      item.id === message.userId ? { ...item, role: result.user.role } : item
    ));
    renderAccountActivity();
    if (activeWorkspacePage === 'accountactivity') void loadAccountActivity();
    // Badge role Rank Bot langsung berubah; urutan rank dan angka
    // aktivitas tidak disentuh (render ulang dari data yang sama).
    rankBotUsers = rankBotUsers.map((item) => (
      item.id === message.userId ? { ...item, role: result.user.role } : item
    ));
    renderRankBot();
  } catch (error) {
    showToast(error.message || 'Peran belum diubah.');
  }
}
// Ketuk avatar seseorang di ruang grup: muncul menu kecil dengan tombol
// Chat Private; ketuk tombolnya langsung membuka chat berdua. Khusus
// Admin Utama ada tombol tambahan Jadikan Admin / Turunkan jadi Member.
function toggleChatAvatarMenu(message, anchor) {
  const menu = document.querySelector('#chat-avatar-menu');
  if (!menu) return;
  // Popup juga dipakai Aktivitas Akun + List Pengguna: pindahkan ke body
  // supaya tidak ikut tersembunyi bersama section Obrolan.
  if (menu.parentElement !== document.body) document.body.append(menu);
  if (chatAvatarMenuFor === message.userId) {
    closeChatAvatarMenu();
    return;
  }
  chatAvatarMenuFor = message.userId;
  menu.replaceChildren();
  const name = document.createElement('strong');
  name.className = 'chat-avatar-menu-name';
  name.textContent = message.displayName || message.username;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'chat-avatar-menu-private';
  button.innerHTML = `${CHAT_PRIVATE_ICON}<span>Chat Private</span>`;
  button.addEventListener('click', () => {
    closeChatAvatarMenu();
    rememberChatPrivate({
      id: message.userId,
      username: message.username,
      displayName: message.displayName || message.username,
      avatar: message.avatar,
      role: message.role,
      isMainAdmin: Boolean(message.isMainAdmin),
    });
    // Dari Aktivitas Akun / List Pengguna: pindah ke halaman Obrolan dulu,
    // baru buka ruang berduanya.
    if (activeWorkspacePage !== 'chat') setWorkspacePage('chat');
    openChatRoom(`private:${message.userId}`);
  });
  menu.append(name, button);
  // Khusus Admin Utama, dan bukan untuk diri sendiri / Admin Utama lain:
  // tombol ubah role di bawah Chat Private.
  const canChangeRole = currentUser?.isMainAdmin === true
    && message.userId !== currentUser.id
    && message.isMainAdmin !== true;
  if (canChangeRole) {
    const promote = message.role !== 'admin';
    const roleButton = document.createElement('button');
    roleButton.type = 'button';
    roleButton.className = `chat-avatar-menu-role ${promote ? 'is-promote' : 'is-demote'}`;
    roleButton.innerHTML = `${promote ? CHAT_ROLE_PROMOTE_ICON : CHAT_ROLE_DEMOTE_ICON}<span>${promote ? 'Jadikan Admin' : 'Turunkan jadi Member'}</span>`;
    roleButton.addEventListener('click', () => {
      closeChatAvatarMenu();
      void changeChatUserRole(message);
    });
    menu.append(roleButton);
  }
  menu.hidden = false;
  // Menu menempel di dekat foto/nama yang diketuk, tetap di dalam layar
  // (Obrolan, Aktivitas Akun, maupun List Pengguna).
  const rect = anchor.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 212))}px`;
  menu.style.top = `${Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - (canChangeRole ? 158 : 110)))}px`;
}
// Pasang popup user (Chat Private + khusus Admin Utama tombol role) ke
// foto/nama baris user di Aktivitas Akun dan List Pengguna. Baris akun
// sendiri tidak diberi popup.
function attachUserPopup(element, user) {
  if (!element || !user?.id || String(user.id) === String(currentUser?.id)) return;
  element.classList.add('user-popup-tappable');
  element.title = `Menu ${user.displayName || user.username}`;
  element.addEventListener('click', (event) => {
    event.stopPropagation();
    event.preventDefault();
    toggleChatAvatarMenu({
      userId: user.id,
      username: user.username,
      displayName: user.displayName || user.username,
      avatar: user.avatar,
      role: user.role,
      isMainAdmin: Boolean(user.isMainAdmin),
    }, element);
  });
}
function closeChatAvatarMenu() {
  chatAvatarMenuFor = null;
  const menu = document.querySelector('#chat-avatar-menu');
  if (menu) menu.hidden = true;
}
// Edit pesan sendiri: klik Edit membuka textarea di dalam bubble (bukan
// kolom ketik bawah) supaya konteks pesannya tetap terlihat; Enter menyimpan,
// Esc batal. Hanya pemilik pesan yang bisa mengedit — tombolnya tidak tampil
// di pesan orang lain, dan server menolak edit dari siapa pun selain pemilik
// (termasuk Admin Utama).
function startChatEdit(message) {
  if (!message || message.userId !== currentUser?.id) return;
  chatEditingId = message.id;
  renderChatMessages();
  const row = document.querySelector(`.chat-row[data-message-id="${message.id}"]`);
  const textarea = row?.querySelector('.chat-edit-textarea');
  if (textarea) {
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }
}
function cancelChatEdit() {
  if (!chatEditingId) return;
  chatEditingId = null;
  renderChatMessages();
}
async function saveChatEdit(message, textarea, saveButton) {
  const next = String(textarea?.value || '').trim();
  if (!next) { showToast('Tulis pesan dulu.'); return; }
  if (next.length > 1000) { showToast('Pesan maksimal 1000 karakter.'); return; }
  if (next === message.text) { cancelChatEdit(); return; }
  if (saveButton) saveButton.disabled = true;
  try {
    await api('/api/chat/messages/edit', { method: 'POST', body: JSON.stringify({ id: message.id, text: next, room: chatActiveRoom }) });
    chatEditingId = null;
    // Paksa render ulang walau tandanya kebetulan sama: editor harus hilang
    // dan teks baru langsung tampil tanpa menunggu poll berikutnya.
    chatLastRenderedSignature = '';
    await loadChatMessages();
  } catch (error) {
    if (saveButton) saveButton.disabled = false;
    showToast(error.message || 'Pesan belum diubah.');
  }
}
// --- Reaksi pesan ala WhatsApp ---
// Satu reaksi per orang per pesan, dikelompokkan per emoji untuk chip di
// bawah bubble. Fungsi murni (dipakai tes): tanpa currentUser/global lain.
// Kelompokkan reaksi per emoji: [{ emoji, count, mine, names: [displayName] }].
function groupChatReactions(reactions, myUserId) {
  const groups = [];
  for (const reaction of Array.isArray(reactions) ? reactions : []) {
    if (!reaction || !reaction.emoji) continue;
    let group = groups.find((item) => item.emoji === reaction.emoji);
    if (!group) { group = { emoji: reaction.emoji, count: 0, mine: false, names: [] }; groups.push(group); }
    group.count += 1;
    if (reaction.userId === myUserId) group.mine = true;
    group.names.push(reaction.displayName || reaction.username || 'Seseorang');
  }
  return groups;
}
function chatMyReaction(message) {
  return (message.reactions || []).find((reaction) => reaction.userId === currentUser?.id) || null;
}
async function sendChatReaction(message, emoji) {
  closeChatReactionPicker();
  try {
    await api('/api/chat/messages/react', { method: 'POST', body: JSON.stringify({ id: message.id, room: chatActiveRoom, ...(emoji ? { emoji } : {}) }) });
    await loadChatMessages();
  } catch (error) {
    showToast(error.message || 'Reaksi belum tersimpan.');
  }
}
function closeChatReactionPicker() {
  chatReactionPickerFor = null;
  const picker = document.querySelector('#chat-reaction-picker');
  if (picker) picker.hidden = true;
}
function closeChatReactionWho() {
  chatReactionWhoFor = null;
  const who = document.querySelector('#chat-reaction-who');
  if (who) who.hidden = true;
}
// Posisikan picker di dekat bubble yang ditekan: di atas bubble bila muat,
// kalau tidak di bawahnya; kiri dijepit supaya tidak keluar layar HP.
function positionChatReactionPicker(anchor) {
  const picker = document.querySelector('#chat-reaction-picker');
  if (!picker || !anchor) return;
  const rect = anchor.getBoundingClientRect();
  const width = picker.offsetWidth;
  const height = picker.offsetHeight;
  let left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
  let top = rect.top - height - 8;
  if (top < 8) top = Math.min(rect.bottom + 8, Math.max(8, window.innerHeight - height - 8));
  picker.style.left = `${Math.round(left)}px`;
  picker.style.top = `${Math.round(top)}px`;
}
function openChatReactionPicker(message, bubble) {
  const picker = document.querySelector('#chat-reaction-picker');
  if (!picker) return;
  closeChatReactionWho();
  chatReactionPickerFor = message.id;
  const mine = chatMyReaction(message)?.emoji || null;
  picker.replaceChildren();
  const quick = document.createElement('div');
  quick.className = 'chat-reaction-quick';
  for (const emoji of CHAT_REACTION_QUICK) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `chat-reaction-pick${mine === emoji ? ' is-mine' : ''}`;
    button.textContent = emoji;
    button.setAttribute('aria-label', `Beri reaksi ${emoji}`);
    button.addEventListener('click', () => { void sendChatReaction(message, mine === emoji ? null : emoji); });
    quick.append(button);
  }
  const moreButton = document.createElement('button');
  moreButton.type = 'button';
  moreButton.className = 'chat-reaction-more-btn';
  moreButton.textContent = '+';
  moreButton.setAttribute('aria-label', 'Emoji reaksi lainnya');
  moreButton.setAttribute('aria-expanded', 'false');
  const moreGrid = document.createElement('div');
  moreGrid.className = 'chat-reaction-more';
  moreGrid.hidden = true;
  for (const emoji of CHAT_EMOJIS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `chat-reaction-pick${mine === emoji ? ' is-mine' : ''}`;
    button.textContent = emoji;
    button.setAttribute('aria-label', `Beri reaksi ${emoji}`);
    button.addEventListener('click', () => { void sendChatReaction(message, mine === emoji ? null : emoji); });
    moreGrid.append(button);
  }
  moreButton.addEventListener('click', () => {
    const open = moreGrid.hidden;
    moreGrid.hidden = !open;
    moreButton.setAttribute('aria-expanded', String(open));
    moreButton.textContent = open ? '−' : '+';
    positionChatReactionPicker(bubble);
  });
  quick.append(moreButton);
  picker.append(quick, moreGrid);
  picker.hidden = false;
  chatReactionPickerOpenedAt = Date.now();
  positionChatReactionPicker(bubble);
}
function toggleChatReactionWho(message, group, anchor) {
  const who = document.querySelector('#chat-reaction-who');
  if (!who) return;
  const key = `${message.id}:${group.emoji}`;
  if (chatReactionWhoFor === key) { closeChatReactionWho(); return; }
  closeChatReactionPicker();
  chatReactionWhoFor = key;
  who.replaceChildren();
  const title = document.createElement('strong');
  title.className = 'chat-reaction-who-title';
  title.textContent = `${group.emoji} ${group.count} ${group.count === 1 ? 'reaksi' : 'reaksi'}`;
  who.append(title);
  for (const name of group.names) {
    const line = document.createElement('span');
    line.className = 'chat-reaction-who-name';
    line.textContent = name;
    who.append(line);
  }
  who.hidden = false;
  const rect = anchor.getBoundingClientRect();
  const width = who.offsetWidth;
  const height = who.offsetHeight;
  let left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
  let top = rect.top - height - 8;
  if (top < 8) top = Math.min(rect.bottom + 8, Math.max(8, window.innerHeight - height - 8));
  who.style.left = `${Math.round(left)}px`;
  who.style.top = `${Math.round(top)}px`;
}
function buildChatMessageRow(message, isFirstInGroup = true) {
  const isOwn = message.userId === currentUser?.id;
  const row = document.createElement('div');
  row.className = `chat-row${isOwn ? ' is-own' : ''}`;
  row.dataset.messageId = message.id;
  const bubble = document.createElement('div');
  bubble.className = `chat-bubble${isFirstInGroup ? ' is-first' : ''}`;
  if (!isOwn) {
    const avatar = document.createElement('img');
    avatar.className = 'chat-avatar';
    avatar.src = chatAvatarSrc(message);
    avatar.alt = `Avatar ${message.displayName || message.username}`;
    avatar.loading = 'lazy';
    avatar.addEventListener('error', () => { avatar.src = '/avatars/avatar-01.webp'; }, { once: true });
    // Ketuk avatar di ruang grup membuka menu chat private (di ruang private
    // tidak perlu: sudah chat berdua dengan orang itu).
    if (chatActiveRoom === 'public' || chatActiveRoom === 'admin') {
      avatar.classList.add('is-tappable');
      avatar.setAttribute('role', 'button');
      avatar.setAttribute('tabindex', '0');
      avatar.setAttribute('aria-label', `Chat private dengan ${message.displayName || message.username}`);
      avatar.addEventListener('click', (event) => { event.stopPropagation(); toggleChatAvatarMenu(message, avatar); });
      avatar.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleChatAvatarMenu(message, avatar); }
      });
    }
    row.append(avatar);
    const head = document.createElement('div');
    head.className = 'chat-bubble-head';
    const name = document.createElement('span');
    name.className = 'chat-bubble-name';
    name.textContent = message.displayName || message.username;
    name.style.color = chatNameColor(message.displayName || message.username, message);
    // Ketuk nama membuka popup yang sama dengan ketuk foto (Chat Private,
    // dan khusus Admin Utama tombol Jadikan Admin / Turunkan jadi Member).
    if (chatActiveRoom === 'public' || chatActiveRoom === 'admin') {
      name.classList.add('is-tappable');
      name.setAttribute('role', 'button');
      name.setAttribute('tabindex', '0');
      name.setAttribute('aria-label', `Menu ${message.displayName || message.username}`);
      name.addEventListener('click', (event) => { event.stopPropagation(); toggleChatAvatarMenu(message, name); });
      name.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleChatAvatarMenu(message, name); }
      });
    }
    // Lencana peran di samping nama — tampil untuk semua peran, di ruang
    // grup maupun di chat private, seperti di Obrolan Public.
    head.append(name, chatRoleChipFor(message));
    bubble.append(head);
  }
  if (message.replyTo) {
    const quote = document.createElement('button');
    quote.type = 'button';
    quote.className = 'chat-reply-quote';
    quote.setAttribute('aria-label', `Lihat pesan asli dari ${message.replyTo.displayName || message.replyTo.username}`);
    quote.title = 'Ketuk untuk melihat pesan asli';
    const quoteName = document.createElement('strong');
    quoteName.textContent = message.replyTo.displayName || message.replyTo.username;
    quoteName.style.color = chatNameColor(message.replyTo.displayName || message.replyTo.username, message.replyTo);
    const quoteText = document.createElement('span');
    quoteText.textContent = message.replyTo.text;
    quote.append(quoteName, quoteText);
    quote.addEventListener('click', () => {
      if (!jumpToChatMessage(message.replyTo.id)) showToast('Pesan asli sudah tidak ada di daftar ini.');
    });
    bubble.append(quote);
  }
  const isEditing = chatEditingId === message.id;
  if (isEditing) {
    const editor = document.createElement('div');
    editor.className = 'chat-edit-box';
    const textarea = document.createElement('textarea');
    textarea.className = 'chat-edit-textarea';
    textarea.value = message.text;
    textarea.maxLength = 1000;
    textarea.rows = 3;
    textarea.setAttribute('aria-label', 'Edit pesan');
    const editActions = document.createElement('div');
    editActions.className = 'chat-edit-actions';
    const saveButton = document.createElement('button');
    saveButton.className = 'chat-edit-save';
    saveButton.type = 'button';
    saveButton.textContent = 'Simpan';
    saveButton.addEventListener('click', () => { void saveChatEdit(message, textarea, saveButton); });
    const cancelButton = document.createElement('button');
    cancelButton.className = 'chat-edit-cancel';
    cancelButton.type = 'button';
    cancelButton.textContent = 'Batal';
    cancelButton.addEventListener('click', cancelChatEdit);
    editActions.append(saveButton, cancelButton);
    textarea.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void saveChatEdit(message, textarea, saveButton); }
      else if (event.key === 'Escape') { event.preventDefault(); cancelChatEdit(); }
    });
    editor.append(textarea, editActions);
    bubble.append(editor);
  } else {
    const text = document.createElement('p');
    text.className = 'chat-bubble-text';
    text.textContent = message.text;
    bubble.append(text);
  }
  const meta = document.createElement('div');
  meta.className = 'chat-bubble-meta';
  const actions = document.createElement('div');
  actions.className = 'chat-bubble-actions';
  // Saat sedang mengedit, tombol aksi baris ini disembunyikan: editor sudah
  // punya Simpan/Batal sendiri, dan Balas/Hapus di tengah edit membingungkan.
  if (!isEditing) {
  const replyButton = document.createElement('button');
  replyButton.className = 'chat-reply-btn';
  replyButton.type = 'button';
  replyButton.textContent = '↩ Balas';
  replyButton.setAttribute('aria-label', `Balas pesan ${message.displayName || message.username}`);
  replyButton.addEventListener('click', () => setChatReply(message));
  actions.append(replyButton);
  // Edit hanya untuk pesan sendiri — Admin Utama tidak bisa mengedit pesan
  // orang lain (beda dengan hapus), jadi tombolnya tidak tampil di sana.
  if (isOwn) {
    const editButton = document.createElement('button');
    editButton.className = 'chat-edit-btn';
    editButton.type = 'button';
    editButton.textContent = '✏️ Edit';
    editButton.setAttribute('aria-label', `Edit pesan ${message.displayName || message.username}`);
    editButton.addEventListener('click', () => startChatEdit(message));
    actions.append(editButton);
  }
  // Pesan sendiri bisa dihapus siapa pun; pesan orang lain hanya Admin Utama.
  if (isOwn || currentUser?.isMainAdmin) {
    const deleteButton = document.createElement('button');
    deleteButton.className = 'chat-delete-btn';
    deleteButton.type = 'button';
    deleteButton.textContent = '🗑 Hapus';
    deleteButton.setAttribute('aria-label', `Hapus pesan ${message.displayName || message.username}`);
    deleteButton.addEventListener('click', async () => {
      const approved = await showConfirm({ title: 'Hapus pesan ini?', message: 'Pesan akan hilang untuk semua akun dan tidak bisa dikembalikan.', confirmLabel: 'Hapus', danger: true });
      if (!approved) return;
      try {
        await api('/api/chat/messages/delete', { method: 'POST', body: JSON.stringify({ id: message.id, room: chatActiveRoom }) });
        if (chatReplyTo?.id === message.id) setChatReply(null);
        await loadChatMessages();
      } catch (error) {
        showToast(error.message || 'Pesan belum terhapus.');
      }
    });
    actions.append(deleteButton);
  }
  }
  const time = document.createElement('span');
  time.className = 'chat-bubble-time';
  time.textContent = formatChatTime(message.createdAt);
  if (message.edited) {
    const edited = document.createElement('span');
    edited.className = 'chat-edited';
    edited.textContent = '(diedit)';
    time.append(edited);
  }
  if (isOwn) {
    const ticks = document.createElement('span');
    ticks.className = 'chat-ticks';
    // Chat private: centang mengikuti status realtime dari server — satu
    // centang berarti terkirim, dua abu-abu berarti sampai di perangkat lawan
    // (lawan online), dua biru berarti sudah dibaca. Ruang grup tetap dua
    // centang seperti sebelumnya (tidak ada status per orang di grup).
    if (chatRoomIsPrivate(chatActiveRoom)) {
      const status = message.status || 'sent';
      ticks.textContent = status === 'sent' ? '✓' : '✓✓';
      if (status === 'read') ticks.classList.add('is-read');
      ticks.setAttribute('aria-label', status === 'read' ? 'Dibaca' : status === 'delivered' ? 'Terkirim ke perangkat' : 'Terkirim');
    } else {
      ticks.textContent = '✓✓';
      ticks.setAttribute('aria-label', 'Terkirim');
    }
    time.append(ticks);
  }
  meta.append(actions, time);
  bubble.append(meta);
  // Reaksi ala WhatsApp di bawah bubble: dikelompokkan per emoji (emoji +
  // jumlah), reaksi sendiri ditandai. Ketuk chip = lihat siapa yang bereaksi.
  const reactionGroups = groupChatReactions(message.reactions, currentUser?.id);
  if (reactionGroups.length) {
    const reactions = document.createElement('div');
    reactions.className = 'chat-reactions';
    for (const group of reactionGroups) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `chat-reaction-chip${group.mine ? ' is-own' : ''}`;
      chip.setAttribute('aria-label', `Reaksi ${group.emoji} dari ${group.names.join(', ')}`);
      const emoji = document.createElement('span');
      emoji.textContent = group.emoji;
      chip.append(emoji);
      if (group.count > 1) {
        const count = document.createElement('span');
        count.className = 'chat-reaction-count';
        count.textContent = String(group.count);
        chip.append(count);
      }
      chip.addEventListener('click', (event) => { event.stopPropagation(); toggleChatReactionWho(message, group, chip); });
      reactions.append(chip);
    }
    bubble.append(reactions);
  }
  // Long-press (~500ms) membuka picker reaksi; batal saat jari bergeser
  // (scroll) atau dilepas duluan. Klik kanan di desktop membuka picker yang
  // sama. Diabaikan bila targetnya tombol/link/textarea/avatar/kutipan/chip,
  // dan saat pesan ini sedang diedit.
  let reactionPressTimer = null;
  let reactionPressX = 0;
  let reactionPressY = 0;
  const reactionPressTargetOk = (event) => !chatEditingId
    && !event.target.closest('button, a, textarea, input, .chat-avatar, .chat-reaction-chip');
  const clearReactionPress = () => { if (reactionPressTimer) { window.clearTimeout(reactionPressTimer); reactionPressTimer = null; } };
  bubble.addEventListener('pointerdown', (event) => {
    if (chatEditingId === message.id) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (!reactionPressTargetOk(event)) return;
    reactionPressX = event.clientX;
    reactionPressY = event.clientY;
    clearReactionPress();
    reactionPressTimer = window.setTimeout(() => { reactionPressTimer = null; openChatReactionPicker(message, bubble); }, 500);
  });
  bubble.addEventListener('pointermove', (event) => {
    if (!reactionPressTimer) return;
    if (Math.abs(event.clientX - reactionPressX) > 10 || Math.abs(event.clientY - reactionPressY) > 10) clearReactionPress();
  });
  bubble.addEventListener('pointerup', clearReactionPress);
  bubble.addEventListener('pointercancel', clearReactionPress);
  bubble.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    if (chatEditingId === message.id) return;
    if (!reactionPressTargetOk(event)) return;
    clearReactionPress();
    openChatReactionPicker(message, bubble);
  });
  row.append(bubble);
  return row;
}
function renderChatMessages() {
  const list = document.querySelector('#chat-messages');
  if (!list) return;
  // Daftar dibangun ulang tiap render: menu avatar dan picker reaksi ikut
  // ditutup supaya tidak menempel di pesan yang sudah bergeser.
  closeChatAvatarMenu();
  closeChatReactionPicker();
  closeChatReactionWho();
  const wasAtBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  // Posisi scroll pengguna harus dipertahankan: membangun ulang daftar
  // mereset scrollTop ke 0, jadi yang sedang membaca pesan lama terpental.
  const previousScrollTop = list.scrollTop;
  list.replaceChildren();
  if (!chatMessages.length) {
    const empty = document.createElement('p');
    empty.className = 'chat-empty';
    empty.textContent = 'Belum ada obrolan. Sapa yang lain!';
    list.append(empty);
  } else {
    let lastDay = null;
    let prevMessage = null;
    for (const message of chatMessages) {
      const day = formatChatDay(message.createdAt);
      const dayChanged = day && day !== lastDay;
      if (dayChanged) {
        lastDay = day;
        const divider = document.createElement('div');
        divider.className = 'chat-date-divider';
        divider.textContent = day;
        list.append(divider);
      }
      // Bubble pertama dari satu pengirim berurutan dapat "ekor" (sudut rata)
      // ala WhatsApp; bubble lanjutannya membulat penuh.
      const isFirstInGroup = !prevMessage || prevMessage.userId !== message.userId || dayChanged;
      list.append(buildChatMessageRow(message, isFirstInGroup));
      prevMessage = message;
    }
  }
  syncChatTypingBubble(list);
  renderChatWaSubtitle();
  if (wasAtBottom) list.scrollTop = list.scrollHeight;
  else list.scrollTop = previousScrollTop;
}
// Gelembung mengetik ala WhatsApp di dalam daftar pesan: tiga titik
// beranimasi, muncul saat lawan bicara mengetik dan hilang saat berhenti.
function syncChatTypingBubble(list) {
  const container = list || document.querySelector('#chat-messages');
  if (!container) return;
  const wasAtBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 80;
  container.querySelector('.chat-typing-bubble-row')?.remove();
  const entries = (chatLastTyping || []).filter((entry) => entry.displayName || entry.username);
  if (!entries.length || !chatActiveRoom) return;
  const row = document.createElement('div');
  row.className = 'chat-row chat-typing-bubble-row';
  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble chat-typing-bubble';
  bubble.setAttribute('aria-label', 'sedang mengetik');
  for (let i = 0; i < 3; i += 1) bubble.append(document.createElement('span'));
  row.append(bubble);
  container.append(row);
  if (wasAtBottom) container.scrollTop = container.scrollHeight;
}
function renderChatTyping(typing) {
  const bar = document.querySelector('#chat-typing');
  chatLastTyping = Array.isArray(typing) ? typing : [];
  renderChatWaSubtitle();
  syncChatTypingBubble();
  if (!bar) return;
  const entries = (typing || []).filter((entry) => entry.displayName || entry.username);
  if (!entries.length) {
    bar.hidden = true;
    bar.replaceChildren();
    return;
  }
  bar.hidden = false;
  const names = entries.map((entry) => entry.displayName || entry.username);
  const label = names.length === 1
    ? `${names[0]} sedang mengetik`
    : names.length === 2
      ? `${names[0]} dan ${names[1]} sedang mengetik`
      : `${names[0]}, ${names[1]} dan ${names.length - 2} lainnya sedang mengetik`;
  const avatars = document.createElement('span');
  avatars.className = 'chat-typing-avatars';
  for (const entry of entries.slice(0, 3)) {
    const avatar = document.createElement('img');
    avatar.className = 'chat-typing-avatar';
    avatar.src = chatAvatarSrc(entry);
    avatar.alt = `Avatar ${entry.displayName || entry.username}`;
    avatar.loading = 'lazy';
    avatar.addEventListener('error', () => { avatar.src = '/avatars/avatar-01.webp'; }, { once: true });
    avatars.append(avatar);
  }
  const dots = document.createElement('span');
  dots.className = 'chat-typing-dots';
  bar.replaceChildren(avatars, document.createTextNode(label), dots);
}
function setChatReply(message) {
  chatReplyTo = message ? { id: message.id, userId: message.userId, username: message.username, displayName: message.displayName, text: message.text } : null;
  const bar = document.querySelector('#chat-reply-bar');
  if (!bar) return;
  // Bar Balas yang muncul mengubah tinggi daftar: simpan posisi scroll dulu
  // supaya tampilan tetap di tempat, tidak lompat ke bawah (footer).
  const list = document.querySelector('#chat-messages');
  const previousScrollTop = list ? list.scrollTop : 0;
  bar.hidden = !chatReplyTo;
  if (chatReplyTo) {
    document.querySelector('#chat-reply-name').textContent = chatReplyTo.displayName || chatReplyTo.username;
    document.querySelector('#chat-reply-text').textContent = chatReplyTo.text;
    // Fokus tanpa menggulir: keyboard tetap terbuka, daftar tetap di tempat.
    document.querySelector('#chat-input')?.focus({ preventScroll: true });
    if (list) list.scrollTop = previousScrollTop;
  }
}
// Obrolan harus pas satu layar walau keyboard HP terbuka: tinggi halaman
// mengikuti tinggi layar yang terlihat (visualViewport), bukan hanya dvh —
// kalau tidak, kolom ketik ketutup keyboard atau muncul ruang kosong.
function fitChatPageToVisibleViewport() {
  const page = document.querySelector('#chat');
  if (!page) return;
  const isMobileChat = activeWorkspacePage === 'chat' && window.visualViewport && window.matchMedia('(max-width: 560px)').matches;
  if (!isMobileChat) { page.style.height = ''; return; }
  const visible = Math.round(window.visualViewport.height);
  // Di dalam ruang, topbar disembunyikan dan padding content-wrap dihapus
  // (layar penuh ala WA) sehingga tidak ada lagi yang dikurangi dari tinggi.
  const offset = chatActiveRoom ? 0 : 104;
  page.style.height = `${Math.max(240, visible - offset)}px`;
}
async function sendChatTyping(typing) {
  const now = Date.now();
  if (typing && now - chatLastTypingSentAt < 2000) return;
  if (typing) chatLastTypingSentAt = now;
  try { await api('/api/chat/typing', { method: 'POST', body: JSON.stringify({ typing, room: chatActiveRoom }) }); } catch { /* Indikator mengetik boleh gagal diam-diam. */ }
}
async function sendChatMessage() {
  const input = document.querySelector('#chat-input');
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;
  const sendButton = document.querySelector('#chat-send');
  sendButton.disabled = true;
  // Kosongkan kolomnya langsung (sebelum menunggu server) supaya Enter yang
  // masuk dua kali — keyboard HP tertentu mengirim keydown Enter sekaligus
  // baris baru — tidak mengirim pesan yang sama dua kali.
  input.value = '';
  input.style.height = '';
  const replyTo = chatReplyTo;
  setChatReply(null);
  try {
    await api('/api/chat/messages', { method: 'POST', body: JSON.stringify({ text, room: chatActiveRoom, ...(replyTo ? { replyToId: replyTo.id } : {}) }) });
    void sendChatTyping(false);
    await loadChatMessages();
    const list = document.querySelector('#chat-messages');
    if (list) list.scrollTop = list.scrollHeight;
  } catch (error) {
    input.value = text;
    showToast(error.message || 'Pesan belum terkirim.');
  } finally {
    sendButton.disabled = false;
  }
}
function initChatEmojiPanel() {
  const panel = document.querySelector('#chat-emoji-panel');
  if (!panel || panel.childElementCount) return;
  for (const emoji of CHAT_EMOJIS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = emoji;
    button.setAttribute('aria-label', `Sisipkan emoji ${emoji}`);
    button.addEventListener('click', () => {
      const input = document.querySelector('#chat-input');
      if (!input) return;
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? input.value.length;
      input.value = input.value.slice(0, start) + emoji + input.value.slice(end);
      input.focus();
      input.selectionStart = input.selectionEnd = start + emoji.length;
      // Panel emoji menutup begitu satu emoji dipilih — tidak perlu ditutup manual.
      panel.hidden = true;
      document.querySelector('#chat-emoji-toggle')?.setAttribute('aria-expanded', 'false');
      void sendChatTyping(true);
    });
    panel.append(button);
  }
}

async function loadPairingLogs() {
  if (privateLogLoading) return;
  privateLogLoading = true;
  // Pulihkan angka badge dari storage (per akun) sebelum fetch: refresh
  // tidak boleh menghilangkan angka yang belum dilihat. Dijalankan ulang
  // kalau akun yang login berganti tanpa reload halaman.
  if (privateLogBadgeRestoredFor !== (currentUser?.id || null)) {
    privateLogBadgeRestoredFor = currentUser?.id || null;
    privateLogUnreadStoryCount = loadPrivateLogUnreadCount();
    privateLogCountedIdentity = loadPrivateLogCountedIdentity();
    privateLogFirstLoadAfterRestore = true;
    renderPrivateLogBadge(privateLogUnreadStoryCount);
  }
  const summaryList = document.querySelector('#pairing-log-list');
  const detailList = document.querySelector('#private-log-list');
  try {
    const result = await api('/api/pairing/logs');
    const logs = Array.isArray(result.logs) ? result.logs : [];
    const latest = logs.at(-1);
    const latestIdentity = latest ? String(latest.id || `${latest.createdAt}:${latest.event}`) : null;
    const hasNewActivity = privateLogSnapshotReady && latestIdentity !== null && latestIdentity !== lastPrivateLogIdentity;
    const contentChanged = !privateLogSnapshotReady || latestIdentity !== lastPrivateLogIdentity || logs.length !== lastPrivateLogCount;
    privateLogSnapshotReady = true;
    lastPrivateLogIdentity = latestIdentity;
    lastPrivateLogCount = logs.length;
    // Badge notifikasi Log Bot: angka tersimpan per akun di perangkat, jadi
    // refresh tidak menghilangkannya — hanya masuk ke halaman Log Bot yang
    // mereset. Story baru menambah angka tanpa batas. Muat pertama setelah
    // refresh juga menghitung story yang masuk selagi panel tertutup.
    const shouldCountNewStories = privateLogFirstLoadAfterRestore || hasNewActivity;
    if (privateLogCountedIdentity === null) {
      // Belum pernah dihitung: jadikan kondisi sekarang sebagai baseline,
      // entri yang sudah ada tidak dihitung.
      privateLogCountedIdentity = latestIdentity;
    } else if (shouldCountNewStories) {
      // Di halaman Log Bot yang dipulihkan setelah refresh, badge bertahan
      // (sesi restore) dan story baru tetap menambah angka; di halaman
      // Log Bot yang dimasuki biasa, story yang masuk sudah terlihat di
      // daftar jadi angka direset.
      if (activeWorkspacePage === 'activity' && !privateLogRestoredActivitySession) {
        privateLogUnreadStoryCount = 0;
      } else {
        privateLogUnreadStoryCount += countNewStoryEntries(logs, privateLogCountedIdentity);
      }
      renderPrivateLogBadge(privateLogUnreadStoryCount);
      savePrivateLogUnreadCount(privateLogUnreadStoryCount);
    }
    privateLogCountedIdentity = latestIdentity;
    savePrivateLogCountedIdentity(privateLogCountedIdentity);
    privateLogFirstLoadAfterRestore = false;
    const countText = logs.length === 100 ? '100 aktivitas terbaru dimuat' : `${logs.length.toLocaleString('id-ID')} aktivitas dimuat`;
    const latestTime = latest ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(latest.createdAt)) : '';
    const latestText = latest ? `Terakhir: ${latestTime} WIB` : 'Belum ada aktivitas tercatat.';
    document.querySelector('#private-log-count')?.replaceChildren(document.createTextNode(countText));
    document.querySelector('#private-log-latest')?.replaceChildren(document.createTextNode(latestText));
    document.querySelector('#private-log-page-count')?.replaceChildren(document.createTextNode(countText));
    document.querySelector('#private-log-page-updated')?.replaceChildren(document.createTextNode(`Diperbarui ${new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date())} WIB`));
    if (!contentChanged) {
      if (activeWorkspacePage === 'activity' && privateLogScrollOnNextRender) {
        scrollPrivateLogToNewest(detailList, 'auto');
        privateLogScrollOnNextRender = false;
      }
      return;
    }
    const emptyText = 'Belum ada aktivitas bot. Event story/status akan dicatat saat diterima Baileys.';
    const summaryEntries = logs.slice(-8).reverse();
    const detailEntries = logs.slice(-100).reverse();
    for (const [list, entries] of [[summaryList, summaryEntries], [detailList, detailEntries]]) {
      if (!list) continue;
      list.replaceChildren();
      if (!logs.length) {
        const empty = document.createElement('li');
        empty.textContent = emptyText;
        list.append(empty);
        continue;
      }
      for (const entry of entries) list.append(buildPrivateLogEntry(entry));
    }
    applyPrivateLogFilters();
    if (activeWorkspacePage === 'activity' && (privateLogScrollOnNextRender || hasNewActivity)) {
      scrollPrivateLogToNewest(detailList, privateLogScrollOnNextRender ? 'auto' : 'smooth');
      privateLogScrollOnNextRender = false;
    } else if (activeWorkspacePage === 'dashboard' && hasNewActivity) {
      scrollPrivateLogToNewest(summaryList);
    }
  } catch (error) {
    for (const list of [summaryList, detailList]) {
      if (!list) continue;
      list.replaceChildren();
      const item = document.createElement('li');
      item.textContent = error.status === 401 ? 'Silakan masuk kembali.' : 'Log belum dapat dimuat.';
      list.append(item);
    }
    const filterSummary = document.querySelector('#private-log-filter-summary');
    if (filterSummary) filterSummary.textContent = error.status === 401 ? 'Sesi login perlu diperbarui' : 'Log belum dapat dimuat';
  } finally {
    privateLogLoading = false;
  }
}

// Filter pemilih avatar: jenis (Gambar/GIF) + gender (Semua/Cowok/Cewek).
// Hitungan tab gender berubah mengikuti jenisnya (GIF baru ada yang cewek).
let avatarKindFilter = 'img';
let avatarGenderFilter = 'all';
const AVATAR_KIND_COUNTS = { img: { all: 48, male: 24, female: 24 }, gif: { all: 48, male: 24, female: 24 } };
function applyAvatarFilters() {
  const counts = AVATAR_KIND_COUNTS[avatarKindFilter];
  document.querySelectorAll('[data-avatar-preset]').forEach((card) => {
    const kind = card.dataset.avatarKind || 'img';
    card.hidden = kind !== avatarKindFilter || (avatarGenderFilter !== 'all' && card.dataset.avatarGender !== avatarGenderFilter);
  });
  document.querySelectorAll('[data-avatar-filter]').forEach((item) => {
    const count = item.querySelector('b');
    if (count) count.textContent = String(counts[item.dataset.avatarFilter] ?? 0);
  });
  const visible = [...document.querySelectorAll('[data-avatar-preset]')].some((card) => !card.hidden);
  document.querySelector('#avatar-empty')?.classList.toggle('hidden', visible);
  // Tombol unggah mengikuti tab jenisnya: di tab Gambar hanya Unggah Image,
  // di tab GIF hanya Unggah GIF — jangan tampil berbarengan.
  document.querySelectorAll('[data-avatar-upload-kind]').forEach((button) => {
    button.hidden = button.dataset.avatarUploadKind !== avatarKindFilter;
  });
}
document.querySelector('.avatar-kind-tabs')?.addEventListener('click', (event) => {
  const tab = event.target.closest('[data-avatar-kind]');
  if (!tab) return;
  avatarKindFilter = tab.dataset.avatarKind;
  document.querySelectorAll('.avatar-kind-tabs [data-avatar-kind]').forEach((item) => {
    const active = item === tab;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-selected', String(active));
  });
  applyAvatarFilters();
});
document.querySelector('.avatar-tabs')?.addEventListener('click', (event) => {
  const tab = event.target.closest('[data-avatar-filter]');
  if (!tab) return;
  avatarGenderFilter = tab.dataset.avatarFilter;
  document.querySelectorAll('[data-avatar-filter]').forEach((item) => {
    const active = item === tab;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-selected', String(active));
  });
  applyAvatarFilters();
});
applyAvatarFilters();

// Avatar bawaan: gambar (avatar-01..48, .webp) dan GIF bergerak (gif-01..12,
// di public/avatars/gif/). Satu tempat supaya semua tampilan (profil, menu,
// member, Rank Bot, Obrolan, Data Akun, pemilih akun) memakai aturan yang sama.
function isAvatarPreset(value) {
  return value === 'none' || /^avatar-(0[1-9]|[123][0-9]|4[0-8])$/.test(value || '') || /^gif-(0[1-9]|[123][0-9]|4[0-8])$/.test(value || '');
}
function avatarPresetSrc(preset) {
  if (preset === 'none') return '/avatars/avatar-none.svg';
  if (/^gif-(0[1-9]|[123][0-9]|4[0-8])$/.test(preset || '')) return `/avatars/gif/${preset}.gif`;
  if (/^avatar-(0[1-9]|[123][0-9]|4[0-8])$/.test(preset || '')) return `/avatars/${preset}.webp`;
  return '/avatars/avatar-01.webp';
}

function applyAvatar(user) {
  const preset = isAvatarPreset(user.avatar) ? user.avatar : 'avatar-01';
  const src = user.avatar === 'uploaded'
    ? `/api/me/avatar?u=${encodeURIComponent(user.id)}&v=${encodeURIComponent(user.avatarUpdatedAt || Date.now())}`
    : avatarPresetSrc(preset);
  for (const image of [document.querySelector('#avatar-initials'), document.querySelector('#profile-avatar-image')]) {
    if (!image) continue;
    image.src = src;
    image.alt = `${user.displayName || user.username} avatar`;
    image.onerror = () => { image.onerror = null; image.src = user.avatar === 'none' ? '/avatars/avatar-none.svg' : '/avatars/avatar-01.webp'; };
  }
  document.querySelectorAll('[data-avatar-preset]').forEach((button) => {
    button.setAttribute('aria-pressed', String(user.avatar === button.dataset.avatarPreset || (!user.avatar && button.dataset.avatarPreset === 'avatar-01')));
  });
  const selectedCard = user.avatar === 'uploaded' ? null : [...document.querySelectorAll('[data-avatar-preset]')].find((button) => button.dataset.avatarPreset === preset);
  const selectedName = user.avatar === 'none' ? 'Belum ada avatar'
    : selectedCard?.querySelector('.avatar-choice-name')?.textContent || (user.avatar === 'uploaded' ? 'Unggahan pribadi' : 'Avatar pilihan');
  const selectionNote = document.querySelector('#avatar-selection-note');
  if (selectionNote) selectionNote.textContent = user.avatar === 'none'
    ? 'Belum ada avatar. Pilih salah satu di bawah atau unggah fotomu.'
    : `Avatar aktif: ${selectedName}. Pilihan ini tersimpan khusus untuk akunmu.`;
}

async function showDashboard(user) {
  currentUser = user;
  // RONDE: masuk dashboard — timer label "terakhir masuk" tidak dibutuhkan
  // lagi (pemilih akun hanya ada di halaman Masuk).
  stopSavedAccountTimeTimer();
  // Akun yang login berubah: daftar Obrolan yang dirender untuk akun lama
  // sudah tidak berlaku (pesan sendiri harus pindah ke kanan) — paksa render
  // ulang di poll berikutnya dengan mengosongkan tanda render terakhir.
  chatLastRenderedSignature = '';
  applySnowSetting(user.snowEnabled !== false);
  // Notifikasi role yang terjadi saat panel tidak dibuka: tampil sekali
  // saat berikutnya membuka panel.
  showRoleNotice(user.roleNotice);
  const isAdmin = user.role === 'admin';
  document.querySelector('#admin-nav')?.classList.remove('hidden');
  document.querySelector('#admin')?.classList.remove('hidden');
  // Halaman Backup hanya untuk admin (Admin Utama dan admin biasa): menunya terlihat untuk semua akun yang login, tapi terkunci untuk member (lencana Terkunci, tidak bisa diklik); isi halamannya tetap disembunyikan total untuk member.
  const backupNav = document.querySelector('#backup-nav');
  backupNav?.classList.remove('hidden');
  backupNav?.classList.toggle('nav-item-locked', !isAdmin);
  backupNav?.setAttribute('aria-disabled', String(!isAdmin));
  document.querySelector('#backup')?.classList.toggle('hidden', !isAdmin);
  // Halaman DATA_AKUN hanya untuk admin (Admin Utama dan admin biasa): menunya terlihat untuk semua akun yang login, tapi terkunci untuk member (lencana Terkunci, tidak bisa diklik); isi halamannya tetap disembunyikan total untuk member.
  const dataAkunNav = document.querySelector('#data-akun-nav');
  dataAkunNav?.classList.remove('hidden');
  dataAkunNav?.classList.toggle('nav-item-locked', !isAdmin);
  dataAkunNav?.setAttribute('aria-disabled', String(!isAdmin));
  document.querySelector('#data-akun')?.classList.toggle('hidden', !isAdmin);
  // Halaman Kontrol Bot hanya untuk admin (Admin Utama dan admin biasa): menunya terlihat untuk semua akun yang login, tapi terkunci untuk member (lencana Terkunci, tidak bisa diklik); isi halamannya tetap disembunyikan total untuk member.
  const botControlNav = document.querySelector('#botcontrol-nav');
  botControlNav?.classList.remove('hidden');
  botControlNav?.classList.toggle('nav-item-locked', !isAdmin);
  botControlNav?.setAttribute('aria-disabled', String(!isAdmin));
  document.querySelector('#botcontrol')?.classList.toggle('hidden', !isAdmin);
  // Pulihkan halaman terakhir sebelum fetch pairing, supaya refresh tidak
  // sempat menampilkan halaman Profil (lihat restoreWorkspacePageBeforePairing).
  restoreWorkspacePageBeforePairing();
  authView.classList.add('hidden');
  appView.classList.remove('hidden');
  bootScreen?.classList.add('hidden');
  const displayName = user.displayName || user.username;
  document.querySelector('#welcome-name').textContent = displayName;
  document.querySelector('#top-user-name').textContent = displayName;
  document.querySelector('#profile-display-title').textContent = displayName;
  document.querySelector('#profile-username-label').textContent = user.username;
  document.querySelector('#profile-email-label').textContent = user.email || '';
  document.querySelector('#sidebar-account-role').textContent = user.role === 'admin' ? 'ADMIN' : 'MEMBER';
  document.querySelector('#sidebar-account-username').textContent = `@${user.username}`;
  applyAvatar(user);
  document.querySelector('#account-role').textContent = user.role === 'admin' ? 'Administrator' : 'Pengguna';
  document.querySelector('#account-email').textContent = user.email;
  document.querySelector('#profile-name').value = displayName;
  // Nama akun sendiri berwarna menurut peran di semua tempat nama tampil:
  // Admin Utama biru, admin hijau, member putih.
  const ownNameColor = chatRoleNameColor(user);
  for (const selector of ['#welcome-name', '#top-user-name', '#profile-display-title', '#sidebar-account-username']) {
    const el = document.querySelector(selector);
    if (el) el.style.color = ownNameColor;
  }
  const profileNameInput = document.querySelector('#profile-name');
  if (profileNameInput) profileNameInput.style.color = ownNameColor;
  document.querySelector('#profile-username').value = user.username;
  document.querySelector('#profile-email').value = user.email;
  document.querySelector('#today-label').textContent = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long',
  }).format(new Date());
  try {
    const result = await api('/api/bot');
    applyBot(result.bot, result.defaultStorySettings);
  } catch (error) {
    if (error.status === 401) return showAuth();
    showToast(error.message);
  }
  await Promise.all([loadAdminUsers(), loadAdminBackupSnapshots(), loadAdminBackupTelegramStatus(), refreshPairing(), loadPairingLogs()]);
  void refreshInfoUpdateBadge();
  // Obrolan jalan sejak login: poll 5 detik supaya badge notif di menu
  // bertambah realtime walau sedang di halaman lain.
  startChatPolling();
  void loadChatMessages();
  // Rank Bot juga dipantau sejak login: poll 15 detik supaya kartu salip
  // muncul realtime walau sedang di halaman lain, bukan hanya saat Rank Bot dibuka.
  startRankBotOvertakeWatch();
  void refreshRankBotData();
  // Donasi juga dipantau sejak login: poll 15 detik supaya notifikasi
  // "Donasi masuk!" muncul realtime untuk Admin Utama walau sedang di
  // halaman lain, bukan hanya saat halaman Donasi dibuka.
  startDonasiWatch();
  // Antrean salip yang belum ditutup dimuat dari DATA_AKUN akun ini,
  // supaya notifikasi lama tetap bisa dilihat lagi setelah login ulang.
  void refreshRankOvertakeQueue();
  startInfoUpdateNoticePolling();
  void refreshMemberBadge();
  await loadLoginHistory();
  startLoginHistoryPolling();
  startAdminUsersPolling();
  startBotControlUsersPolling();
  startPresenceHeartbeat();
}

async function persistStorySettings(snapshot, mode, userId, revision, showSavedToast = false) {
  if (revision !== storySaveRevision || !currentUser || currentUser.id !== userId) return;
  if (!mode) {
    setControlFeedback('story-settings-feedback', 'info', 'Pilih mode dulu', 'Daftar emoji siap dipakai. Pilih Read Only atau Read Only + ReadSW agar daftar ini tersimpan ke data akun.');
    return;
  }
  const storySettings = { ...snapshot };
  if (mode !== 'readonly_readsw') storySettings.autoReaction = false;
  if (storySettings.delayMinSeconds > storySettings.delayMaxSeconds) {
    setControlFeedback('story-settings-feedback', 'error', 'Rentang delay tidak valid', 'Delay minimum harus kurang dari atau sama dengan delay maksimum.');
    return;
  }
  if (storySettings.autoReaction && storySettings.emojiPool.length === 0) {
    setControlFeedback('story-settings-feedback', 'error', 'Pilih emoji aktif', 'Aktifkan minimal satu emoji atau matikan reaksi otomatis.');
    return;
  }
  const button = document.querySelector('#save-story-settings');
  button.disabled = true;
  setControlFeedback('story-settings-feedback', 'info', 'Menyimpan otomatis…', 'Menyimpan perubahan ke pengaturan akun ini.');
  try {
    const result = await api('/api/bot', {
      method: 'PUT',
      body: JSON.stringify({ mode, label: `${currentUser.displayName || currentUser.username} bot`, storySettings }),
    });
    if (revision !== storySaveRevision || currentUser?.id !== userId) return;
    applyBot(result.bot);
    if (result.pairing) renderPairingState(result.pairing);
    setControlFeedback('story-settings-feedback', 'success', 'Tersimpan otomatis', 'Emoji dan pengaturan ini tersimpan di data akunmu; akun lain memiliki daftar terpisah.');
    if (showSavedToast) showToast(typeof showSavedToast === 'string' ? showSavedToast : 'Pengaturan story tersimpan pada akun ini.');
  } catch (error) {
    if (revision !== storySaveRevision || currentUser?.id !== userId) return;
    if (error.status === 401) showAuth();
    else setControlFeedback('story-settings-feedback', 'error', 'Belum tersimpan', error.message);
  } finally {
    if (revision === storySaveRevision) button.disabled = false;
  }
}

function scheduleStorySettingsSave(showSavedToast = false) {
  clearTimeout(storySaveTimer);
  const revision = ++storySaveRevision;
  const snapshot = readStorySettings();
  const mode = selectedMode;
  const userId = currentUser?.id;
  if (!currentUser) return showAuth();
  if (!mode) {
    setControlFeedback('story-settings-feedback', 'info', 'Pilih mode dulu', 'Daftar emoji siap dipakai. Pilih Read Only atau Read Only + ReadSW agar perubahan tersimpan ke akunmu.');
    return;
  }
  setControlFeedback('story-settings-feedback', 'info', 'Perubahan akan disimpan…', 'Menyimpan ke pengaturan khusus akun ini.');
  storySaveTimer = setTimeout(() => {
    storySaveQueue = storySaveQueue.catch(() => {}).then(() => persistStorySettings(snapshot, mode, userId, revision, showSavedToast));
  }, 250);
}

function saveStoryPreferences() {
  clearTimeout(storySaveTimer);
  const revision = ++storySaveRevision;
  const snapshot = readStorySettings();
  const mode = selectedMode;
  const userId = currentUser?.id;
  storySaveQueue = storySaveQueue.catch(() => {}).then(() => persistStorySettings(snapshot, mode, userId, revision, true));
  return storySaveQueue;
}

function showAuth(mode = 'login') {
  infoUpdateUnreadCount = 0;
  memberNewCount = 0;
  updateMenuToggleAlert();
  setMenu(false);
  setMobileInfo(false);
  stopPrivateLogAutoRefresh();
  privateLogScrollOnNextRender = false;
  privateLogSnapshotReady = false;
  lastPrivateLogIdentity = null;
  lastPrivateLogCount = 0;
  clearTimeout(storySaveTimer);
  storySaveRevision += 1;
  document.querySelector('#save-story-settings').disabled = false;
  clearInterval(pairingPollTimer);
  clearInterval(pairingCountdownTimer);
  stopPairingCooldown();
  clearInterval(logPollTimer);
  clearInterval(adminUsersTimer);
  clearInterval(presenceHeartbeatTimer);
  // Timer pantau salip Rank Bot TIDAK pernah berhenti sendiri: kalau tidak
  // dimatikan di sini, ia tetap jalan tiap 15 detik setelah logout, lalu
  // /api/members menjawab 401 dan refreshRankBotData() memanggil showAuth()
  // — halaman Masuk / Lupa sandi yang sedang dibuka tiba-tiba terpental
  // kembali ke Pilih akun, berulang-ulang.
  clearInterval(rankBotTimer);
  stopChatPolling();
  adminUsersTimer = null;
  presenceHeartbeatTimer = null;
  rankBotTimer = null;
  setControlFeedback('session-feedback', '', '', '');
  setControlFeedback('bot-feedback', '', '', '');
  document.querySelector('#pairing-code')?.replaceChildren();
  document.querySelector('#pairing-code-card')?.classList.add('hidden');
  currentUser = null;
  // Halaman Masuk tanpa salju; pengaturan akun tetap tersimpan di server.
  stopSnow();
  activeWorkspacePage = null;
  try { window.sessionStorage.removeItem(LAST_PAGE_STORAGE_KEY); } catch { /* Halaman terakhir tetap terhapus dari memori halaman. */ }
  document.querySelectorAll('[data-page-view]').forEach((view) => view.classList.remove('view-hidden'));
  appView.classList.add('hidden');
  authView.classList.remove('hidden');
  bootScreen?.classList.add('hidden');
  setAuthMode(mode === 'register' ? 'register' : 'login');
  startMotivationQuote();
  // RONDE: selama halaman Masuk tampil, label "terakhir masuk" diperbarui
  // tiap 30 detik (startSavedAccountTimeTimer).
  startSavedAccountTimeTimer();
}

const mobileInfoToggle = document.querySelector('#mobile-info-toggle');
const mobileInfoPage = document.querySelector('#mobile-info-page');
const mobileInfoMenu = document.querySelector('[data-mobile-info-menu-view]');
const mobileInfoTabs = document.querySelector('.mobile-info-tabs');
let mobileServerStatusTimer = null;

// Halaman Developer sebelum login memakai isi yang sama dengan halaman Developer di dalam panel agar tidak ada dua versi yang berbeda.
function syncMobileInfoDeveloperPanel() {
  const source = document.querySelector('#developer');
  const target = document.querySelector('[data-mobile-info-panel="developer"]');
  if (!source || !target || target.dataset.synced === 'true') return;
  const clone = document.createElement('div');
  clone.className = 'developer-section';
  for (const child of source.children) clone.append(child.cloneNode(true));
  clone.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
  clone.querySelectorAll('[aria-labelledby]').forEach((element) => element.removeAttribute('aria-labelledby'));
  target.replaceChildren(clone);
  target.dataset.synced = 'true';
}
syncMobileInfoDeveloperPanel();

function formatServerBytes(value) {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

function formatServerUptime(value) {
  const seconds = Math.max(0, Math.floor(Number(value) || 0));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `${days} hari ${hours} jam ${minutes} mnt`;
  if (hours) return `${hours} jam ${minutes} mnt`;
  if (minutes) return `${minutes} mnt ${seconds % 60}dtk`;
  return `${seconds % 60}dtk`;
}

function formatServerSize(value) {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return formatServerBytes(bytes);
}

function formatServerDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(date);
}

async function refreshMobileServerStatus() {
  try {
    const status = await api('/api/public/server-status');
    document.querySelector('#server-status-value').textContent = status.status === 'online' ? 'Online' : 'Gangguan';
    document.querySelector('#server-uptime-value').textContent = formatServerUptime(status.uptimeSeconds);
    document.querySelector('#server-process-memory-value').textContent = formatServerBytes(status.processMemoryBytes);
    document.querySelector('#server-system-memory-value').textContent = `${formatServerBytes(status.systemTotalMemoryBytes)} · ${status.systemUsedPercent}% terpakai`;
    document.querySelector('#server-node-value').textContent = status.nodeVersion || '—';
    document.querySelector('#server-cpu-value').textContent = `${status.cpuCount || '—'} core · ${status.loadAverage1m ?? '—'}`;
    document.querySelector('#server-status-detail').textContent = `Platform ${status.platform || 'server'} · RAM proses diukur dari runtime Node.js.`;
    document.querySelector('#server-status-updated').textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(status.updatedAt))} WIB`;
  } catch {
    document.querySelector('#server-status-value').textContent = 'Tidak tersedia';
    document.querySelector('#server-status-detail').textContent = 'Status server belum dapat diambil. Coba buka halaman ini lagi.';
    document.querySelector('#server-status-updated').textContent = 'Gagal memperbarui';
  }
}

async function refreshWorkspaceServerStatus() {
  try {
    const status = await api('/api/public/server-status');
    document.querySelector('#workspace-server-status-value').textContent = status.status === 'online' ? 'Online' : 'Gangguan';
    document.querySelector('#workspace-server-uptime-value').textContent = formatServerUptime(status.uptimeSeconds);
    document.querySelector('#workspace-server-process-memory-value').textContent = formatServerBytes(status.processMemoryBytes);
    document.querySelector('#workspace-server-system-memory-value').textContent = formatServerSize(status.systemTotalMemoryBytes);
    document.querySelector('#workspace-server-node-value').textContent = status.nodeVersion || '—';
    document.querySelector('#workspace-server-cpu-value').textContent = `${status.cpuCount || '—'} core · ${status.loadAverage1m ?? '—'}`;
    document.querySelector('#workspace-server-cpu-model-value').textContent = status.cpuModel || '—';
    document.querySelector('#workspace-server-cpu-cores-value').textContent = status.cpuCount ? `${status.cpuCount} core` : '—';
    document.querySelector('#workspace-server-cpu-load-value').textContent = [status.loadAverage1m, status.loadAverage5m, status.loadAverage15m].map((value) => (typeof value === 'number' ? value.toFixed(2) : '—')).join(' / ');
    const systemFreePercent = status.systemTotalMemoryBytes ? Math.max(0, Number((100 - (status.systemUsedPercent || 0)).toFixed(1))) : 0;
    document.querySelector('#workspace-server-ram-free-value').textContent = `${formatServerBytes(status.systemFreeMemoryBytes)} · ${systemFreePercent}% bebas`;
    document.querySelector('#workspace-server-ram-used-value').textContent = `${formatServerBytes((status.systemTotalMemoryBytes || 0) - (status.systemFreeMemoryBytes || 0))} · ${status.systemUsedPercent}% terpakai`;
    document.querySelector('#workspace-server-heap-value').textContent = `${formatServerBytes(status.processHeapUsedBytes)} / ${formatServerBytes(status.processHeapTotalBytes)}`;
    document.querySelector('#workspace-server-disk-total-value').textContent = formatServerSize(status.diskTotalBytes);
    document.querySelector('#workspace-server-disk-used-value').textContent = status.diskTotalBytes ? `${formatServerSize(status.diskTotalBytes - status.diskFreeBytes)} · ${status.diskUsedPercent}%` : '—';
    document.querySelector('#workspace-server-disk-free-value').textContent = formatServerSize(status.diskFreeBytes);
    document.querySelector('#workspace-server-started-value').textContent = formatServerDateTime(status.serverStartedAt);
    document.querySelector('#workspace-server-system-uptime-value').textContent = formatServerUptime(status.systemUptimeSeconds);
    document.querySelector('#workspace-server-clock-value').textContent = formatServerDateTime(status.updatedAt);
    document.querySelector('#workspace-server-status-detail').textContent = `Platform ${status.platform || 'server'} · RAM proses diukur dari runtime Node.js.`;
    document.querySelector('#workspace-server-status-updated').textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(status.updatedAt))} WIB`;
  } catch {
    document.querySelector('#workspace-server-status-value').textContent = 'Tidak tersedia';
    document.querySelector('#workspace-server-status-detail').textContent = 'Status server belum dapat diambil. Coba buka halaman ini lagi.';
    document.querySelector('#workspace-server-status-updated').textContent = 'Gagal memperbarui';
  }
}

function setMobileInfoView(view = 'menu') {
  const selected = ['menu', 'overview', 'developer', 'server', 'bots', 'infoupdate'].includes(view) ? view : 'menu';
  const isMenu = selected === 'menu';
  mobileInfoPage?.setAttribute('data-mobile-info-view', selected);
  if (mobileInfoMenu) mobileInfoMenu.hidden = !isMenu;
  if (mobileInfoTabs) mobileInfoTabs.hidden = isMenu;
  document.querySelectorAll('[data-mobile-info-tab]').forEach((tab) => {
    const active = tab.dataset.mobileInfoTab === selected;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('[data-mobile-info-panel]').forEach((panel) => {
    panel.hidden = isMenu || panel.dataset.mobileInfoPanel !== selected;
  });
  if (selected === 'server') void refreshMobileServerStatus();
  if (selected === 'infoupdate') void loadMobileInfoUpdates();
}

function setMobileInfo(open) {
  const isDesktop = window.innerWidth > 820;
  if (isDesktop) {
    authView.classList.toggle('hide-art', open === true);
    authView.classList.remove('show-mobile-info');
  } else {
    authView.classList.toggle('show-mobile-info', open === true);
    authView.classList.remove('hide-art');
  }
  mobileInfoToggle?.setAttribute('aria-expanded', String(open === true));
  if (mobileInfoToggle) {
    mobileInfoToggle.textContent = open === true ? '×' : '☰';
    mobileInfoToggle.setAttribute('aria-label', open === true ? 'Tutup informasi ReadSW' : 'Buka informasi ReadSW');
  }
  if (open === true) {
    setMobileInfoView('menu');
    if (!mobileServerStatusTimer) mobileServerStatusTimer = setInterval(() => { void refreshMobileServerStatus(); }, 5000);
  } else {
    clearInterval(mobileServerStatusTimer);
    mobileServerStatusTimer = null;
  }
}

mobileInfoToggle?.addEventListener('click', () => {
  const isDesktop = window.innerWidth > 820;
  const isOpen = isDesktop ? authView.classList.contains('hide-art') : authView.classList.contains('show-mobile-info');
  setMobileInfo(!isOpen);
});

document.querySelectorAll('[data-mobile-info-tab]').forEach((tab) => {
  tab.addEventListener('click', () => setMobileInfoView(tab.dataset.mobileInfoTab));
});

document.querySelectorAll('[data-mobile-info-menu]').forEach((button) => {
  button.addEventListener('click', () => setMobileInfoView(button.dataset.mobileInfoMenu));
});
document.querySelector('[data-mobile-info-menu-back]')?.addEventListener('click', () => setMobileInfoView('menu'));

// Deteksi perangkat dari browser ini (realtime, saat login) — User-Agent
// header TIDAK bisa dipakai karena proxy Cloudflare menimpanya jadi
// 'readsw-proxy/1.0' (itu sebabnya riwayat login selalu 'Tidak diketahui').
// navigator.userAgentData (Chromium) paling akurat: merek browser asli
// (termasuk Brave), platform, dan HP/desktop; kalau tidak ada, parse
// navigator.userAgent dengan aturan yang sama seperti server.
function detectDevice() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const ua = String(nav.userAgent || '');
  const data = nav.userAgentData || null;
  let category = 'Desktop';
  if (/ipad|tablet|playbook|silk|kindle/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) category = 'Tablet';
  else if (data?.mobile === true || /mobile|iphone|ipod|android.*mobile|blackberry|iemobile|opera mini/i.test(ua)) category = 'HP';
  let os = 'Tidak diketahui';
  let m;
  const platform = String(data?.platform || '');
  if (/android/i.test(ua) && (m = ua.match(/Android\s+([\d.]+)/i))) os = `Android ${m[1]}`;
  else if (/iphone|ipad|ipod/i.test(ua) && (m = ua.match(/OS\s+([\d_]+)/i))) os = `iOS ${m[1].replace(/_/g, '.')}`;
  else if ((m = ua.match(/Windows NT\s+([\d.]+)/i))) os = `Windows ${m[1]}`;
  else if ((m = ua.match(/Mac OS X\s+([\d_]+)/i))) os = `macOS ${m[1].replace(/_/g, '.')}`;
  else if (platform === 'Windows') os = 'Windows';
  else if (platform === 'macOS') os = 'macOS';
  else if (platform === 'Android') os = 'Android';
  else if (platform === 'iOS') os = 'iOS';
  else if (platform === 'Linux' || /linux/i.test(ua)) os = 'Linux';
  let browser = 'Tidak diketahui';
  const brands = Array.isArray(data?.brands) ? data.brands : [];
  const brand = (name) => brands.find((item) => String(item?.brand || '').toLowerCase().includes(name));
  const pick = (name, label) => {
    const found = brand(name);
    return found ? `${label} ${String(found.version || '')}`.trim() : null;
  };
  if ((m = ua.match(/Edg\/([\d.]+)/i))) browser = `Edge ${m[1]}`;
  else if ((m = ua.match(/OPR\/([\d.]+)/i))) browser = `Opera ${m[1]}`;
  else if ((m = ua.match(/SamsungBrowser\/([\d.]+)/i))) browser = `Samsung Internet ${m[1]}`;
  else if ((m = ua.match(/Chrome\/([\d.]+)/i))) browser = `Chrome ${m[1]}`;
  else if ((m = ua.match(/Firefox\/([\d.]+)/i))) browser = `Firefox ${m[1]}`;
  else if ((m = ua.match(/Version\/([\d.]+).*Safari/i))) browser = `Safari ${m[1]}`;
  // Merek asli dari userAgentData menimpa tebakan UA (Brave tidak ada di UA,
  // tampilannya sama persis seperti Chrome; HeadlessChrome juga Chrome).
  browser = pick('brave', 'Brave') || pick('microsoft edge', 'Edge') || pick('opera', 'Opera')
    || pick('headlesschrome', 'Chrome') || pick('google chrome', 'Chrome') || pick('chromium', 'Chromium') || browser;
  let model = null;
  if (/iphone/i.test(ua)) model = 'iPhone';
  else if (/ipad/i.test(ua)) model = 'iPad';
  else if ((m = ua.match(/Android\s+[\d.]+;\s*([^;]+)/i))) {
    // Chrome 110+ mengganti model perangkat dengan 'K' (privasi): segmen
    // setelah 'Android X;' berisi 'K) AppleWebKit/...' — potongan mentah
    // User-Agent, bukan model. Tolak kandidat seperti itu (aturan yang sama
    // seperti cleanAndroidModel di server).
    const candidate = m[1].split(/\s+Build\//i)[0].trim();
    if (candidate && !/^linux$/i.test(candidate) && !/^k\)?$/i.test(candidate)
      && !/^k\)\s/i.test(candidate) && !/[()/]/.test(candidate)
      && !/applewebkit|khtml|chrome\/|safari|mobile/i.test(candidate)) model = candidate;
  }
  return { category, os, browser, model };
}

// RONDE 42: akun tersimpan per perangkat — pemilih akun di halaman Masuk
// dan Lupa sandi. Daftar datang dari server (cookie perangkat), jadi hanya
// akun browser ini yang tampil, lengkap dengan avatar dan waktu terakhir
// masuk. Ketuk akun untuk masuk cepat tanpa ketik email/sandi.
function savedAccountAvatarSrc(account) {
  // RONDE 48: avatar unggahan pemilih akun HARUS lewat endpoint publik
  // /api/auth/saved-accounts/avatar — /api/admin/user-avatar butuh login,
  // padahal pemilih tampil di halaman Masuk setelah logout (sesi dihapus),
  // jadi PP-nya rusak (401). Endpoint baru hanya melayani akun yang
  // tersimpan di perangkat ini.
  if (account.avatar === 'uploaded') {
    return `/api/auth/saved-accounts/avatar?userId=${encodeURIComponent(account.id)}`;
  }
  return avatarPresetSrc(account.avatar);
}

function formatLastLoginAt(iso) {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diff = Date.now() - then;
  if (diff < 60_000) return 'baru saja';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} mnt lalu`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} jam lalu`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} hari lalu`;
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(then));
}

function buildSavedAccountCard(account, mode) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'saved-account-card';
  card.dataset.username = account.username;
  // RONDE: simpan waktu terakhir masuk di kartu supaya label "terakhir
  // masuk" bisa diperbarui di tempat tiap 30 detik tanpa memuat ulang
  // daftar (refreshSavedAccountTimes).
  card.dataset.lastLoginAt = account.lastLoginAt || '';
  const img = document.createElement('img');
  img.className = 'saved-account-avatar';
  img.src = savedAccountAvatarSrc(account);
  img.alt = '';
  img.width = 44;
  img.height = 44;
  const copy = document.createElement('span');
  copy.className = 'saved-account-copy';
  const name = document.createElement('strong');
  name.textContent = account.displayName || account.username;
  const meta = document.createElement('span');
  meta.className = 'saved-account-meta';
  meta.textContent = `@${account.username}${account.lastLoginAt ? ` · terakhir masuk ${formatLastLoginAt(account.lastLoginAt)}` : ''}`;
  copy.append(name, meta);
  const chevron = document.createElement('span');
  chevron.className = 'saved-account-chevron';
  chevron.setAttribute('aria-hidden', 'true');
  chevron.textContent = '›';
  const remove = document.createElement('span');
  remove.className = 'saved-account-remove';
  remove.setAttribute('role', 'button');
  remove.setAttribute('tabindex', '0');
  remove.setAttribute('aria-label', `Hapus ${account.username} dari browser ini`);
  remove.textContent = '×';
  remove.addEventListener('click', async (event) => {
    event.stopPropagation();
    await removeSavedAccount(account.username, card);
  });
  card.append(img, copy, chevron, remove);
  card.addEventListener('click', () => {
    if (mode === 'forgot') fillForgotEmail(account);
    else void quickLoginSavedAccount(account, card);
  });
  return card;
}

async function removeSavedAccount(username, card) {
  try {
    await api('/api/auth/saved-accounts/remove', { method: 'POST', body: JSON.stringify({ username }) });
  } catch { /* Hapus dari tampilan saja kalau server gagal. */ }
  card.remove();
  if (!document.querySelector('#saved-accounts-list')?.children.length) {
    document.querySelector('#saved-accounts')?.classList.add('hidden');
    loginForm?.classList.remove('hidden');
  }
  if (!document.querySelector('#forgot-saved-accounts-list')?.children.length) {
    document.querySelector('#forgot-saved-accounts')?.classList.add('hidden');
  }
}

function fillForgotEmail(account) {
  const emailInput = forgotForm?.querySelector('input[name="email"]');
  if (emailInput) {
    emailInput.value = account.email || '';
    emailInput.focus();
    showToast(`Email @${account.username} terisi. Tekan Tampilkan sandi sementara.`);
  }
}

async function quickLoginSavedAccount(account, card) {
  card.disabled = true;
  try {
    const result = await api('/api/auth/quick-login', { method: 'POST', body: JSON.stringify({ username: account.username, device: detectDevice() }) });
    await showDashboard(result.user);
    maybeShowPasswordChangedToast(result.user);
  } catch (error) {
    if (error.status === 404 || error.status === 401) {
      await removeSavedAccount(account.username, card);
      showToast('Akun itu sudah tidak tersimpan di browser ini. Masuk dengan email dan kata sandi.');
    } else {
      showToast(error.message || 'Masuk cepat gagal. Coba masuk biasa.');
    }
  } finally {
    card.disabled = false;
  }
}

// Pilihan pengguna untuk menampilkan formulir Masuk lewat "Masuk dengan akun
// lain" — kalau sudah dipilih, pemuatan ulang pemilih akun TIDAK boleh lagi
// menyembunyikan formulir (itu yang membuat halaman terpental ke tampilan
// awal saat pengguna sedang mengetik: boot()/setAuthMode() selesai belakangan
// lalu loadSavedAccounts() menyembunyikan formulir yang sedang dipakai).
let loginFormRevealedByUser = false;

async function loadSavedAccounts() {
  let accounts = [];
  try {
    const result = await api('/api/auth/saved-accounts');
    accounts = Array.isArray(result.accounts) ? result.accounts : [];
  } catch { accounts = []; }
  // RONDE 44: pemilih akun hanya berlaku di tampilan Masuk. Kalau pengguna
  // sedang di Lupa sandi (atau tampilan auth lain), JANGAN sentuh formulir
  // Masuk — kalau tidak, formulir Masuk muncul lagi menumpuk di atas Lupa
  // sandi (bug yang dilaporkan Wily: dua formulir tampil bersamaan).
  const onForgotPage = !forgotForm?.classList.contains('hidden');
  const loginList = document.querySelector('#saved-accounts-list');
  const loginBox = document.querySelector('#saved-accounts');
  if (loginList && loginBox) {
    loginList.replaceChildren();
    if (accounts.length && !onForgotPage) {
      for (const account of accounts) loginList.append(buildSavedAccountCard(account, 'login'));
      loginBox.classList.remove('hidden');
      // Pengguna sudah memilih tampilkan formulir (ketuk "Masuk dengan akun
      // lain") — jangan sembunyikan lagi walau pemilih dimuat ulang.
      if (!loginFormRevealedByUser) loginForm?.classList.add('hidden');
    } else {
      loginBox.classList.add('hidden');
      if (!onForgotPage) loginForm?.classList.remove('hidden');
    }
  }
  const forgotList = document.querySelector('#forgot-saved-accounts-list');
  const forgotBox = document.querySelector('#forgot-saved-accounts');
  if (forgotList && forgotBox) {
    forgotList.replaceChildren();
    if (accounts.length) {
      for (const account of accounts) forgotList.append(buildSavedAccountCard(account, 'forgot'));
      forgotBox.classList.remove('hidden');
    } else {
      forgotBox.classList.add('hidden');
    }
  }
  return accounts;
}

// RONDE: label "terakhir masuk" di pemilih akun harus bergerak realtime.
// Sebelumnya label dihitung sekali saat kartu dibuat (buildSavedAccountCard),
// jadi "6 jam lalu" beku sampai reload — padahal halaman Masuk bisa terbuka
// lama. Perbarui teksnya di tempat (tanpa memuat ulang daftar, supaya tidak
// mengganggu ketukan/ketikan) tiap 30 detik selama tampilan auth terlihat.
function refreshSavedAccountTimes() {
  for (const card of document.querySelectorAll('.saved-account-card')) {
    const meta = card.querySelector('.saved-account-meta');
    if (!meta) continue;
    const lastLoginAt = card.dataset.lastLoginAt || '';
    meta.textContent = `@${card.dataset.username}${lastLoginAt ? ` · terakhir masuk ${formatLastLoginAt(lastLoginAt)}` : ''}`;
  }
}

let savedAccountTimeTimer = null;
function startSavedAccountTimeTimer() {
  if (savedAccountTimeTimer) return;
  savedAccountTimeTimer = window.setInterval(() => {
    if (authView?.classList.contains('hidden')) return;
    refreshSavedAccountTimes();
  }, 30_000);
}
function stopSavedAccountTimeTimer() {
  if (savedAccountTimeTimer) { clearInterval(savedAccountTimeTimer); savedAccountTimeTimer = null; }
}
// Tab yang kembali terlihat: label diperbarui + daftar dimuat ulang supaya
// perubahan dari tab/browser lain (mis. logout di tab lain) ikut akurat.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || authView?.classList.contains('hidden')) return;
  refreshSavedAccountTimes();
  void loadSavedAccounts();
});

document.querySelector('#saved-accounts-other')?.addEventListener('click', () => {
  // RONDE 50: pemilih akun HARUS tetap tampil — jangan sembunyikan. Klik
  // "Masuk dengan akun lain" hanya memunculkan formulir Masuk di atas
  // pemilih, supaya pengguna bisa ketik akun lain ATAU tetap ketuk akun
  // tersimpan di bawahnya (sebelumnya pemilih hilang total dan tidak ada
  // jalan kembali kecuali refresh — itu yang dilaporkan Wily).
  // Tandai pilihan ini supaya pemuatan ulang pemilih (mis. boot() selesai
  // belakangan) tidak menyembunyikan formulir yang sedang dipakai.
  loginFormRevealedByUser = true;
  loginForm?.classList.remove('hidden');
  loginForm?.querySelector('input[name="identifier"]')?.focus();
});

// RONDE 42: notif toast di bawah (bukan layar penuh) kalau sandi akun ini
// baru diganti — waktunya realtime dan akurat, dalam WIB.
function maybeShowPasswordChangedToast(user) {
  if (!user?.passwordChangedAt) return;
  const changedAt = new Date(user.passwordChangedAt).getTime();
  if (Number.isNaN(changedAt)) return;
  if (Date.now() - changedAt > 24 * 60 * 60 * 1000) return;
  const when = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(changedAt));
  showToast(`Sandi @${user.username} baru diganti ${when} WIB.`);
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setAuthMessage('');
  const button = loginForm.querySelector('button[type="submit"]');
  setAuthSubmitLoading(button, 'login', true);
  try {
    const data = Object.fromEntries(new FormData(loginForm));
    data.device = detectDevice();
    const result = await waitForAuthAnimation(api('/api/auth/login', { method: 'POST', body: JSON.stringify(data) }));
    await showDashboard(result.user);
    maybeShowPasswordChangedToast(result.user);
    // RONDE 49: modal Ganti sandi HANYA kalau masuk pakai sandi SEMENTARA
    // (result.usedTempPassword). Masuk pakai sandi UTAMA membuktikan pengguna
    // ingat sandinya — modal tidak boleh muncul walau penanda wajib ganti
    // masih true (penanda itu tetap true supaya masuk sementara berikutnya
    // tetap memunculkan modal, sesuai ronde 39).
    if (result.user?.mustChangePassword && result.usedTempPassword) showChangePasswordModal();
  } catch (error) {
    if (error.payload?.banned === true) showAccountNotice('banned', error.payload.banReason);
    else if (error.payload?.deleted === true) showAccountNotice('deleted', error.payload.reason);
    else setAuthMessage(error.message);
  } finally {
    setAuthSubmitLoading(button, 'login', false);
  }
});

// Lupa sandi (ronde 33): kirim email saja; server membuat sandi sementara
// dan bot mengirimnya ke WhatsApp yang tertaut ke akun itu. Bila email cocok,
// tampilkan kartu status akun (avatar, nama, peran) di bawah form; bila tidak
// ditemukan, goyangkan kolom email dan tampilkan animasi pemberitahuan.
forgotForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  setAuthMessage('');
  const emailInput = forgotForm.querySelector('input[name="email"]');
  const notFound = document.querySelector('#forgot-notfound');
  const notFoundText = document.querySelector('#forgot-notfound-text');
  const accountCard = document.querySelector('#forgot-account');
  notFound?.classList.add('hidden');
  accountCard?.classList.add('hidden');
  const button = forgotForm.querySelector('button[type="submit"]');
  setAuthSubmitLoading(button, 'login', true);
  try {
    const data = Object.fromEntries(new FormData(forgotForm));
    const result = await api('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: data.email }) });
    setAuthMessage(result.message || 'Sandi sementara sudah dibuat dan tampil di bawah.', true);
    if (result.account) {
      const account = result.account;
      const avatar = document.querySelector('#forgot-account-avatar');
      if (avatar) {
        avatar.src = account.avatar === 'uploaded'
          ? `/api/admin/user-avatar?userId=${encodeURIComponent(account.id)}`
          : avatarPresetSrc(account.avatar);
        avatar.alt = account.displayName || account.username || '';
      }
      document.querySelector('#forgot-account-name').textContent = account.displayName || account.username || '';
      document.querySelector('#forgot-account-name').style.color = chatRoleNameColor(account);
      document.querySelector('#forgot-account-username').textContent = `@${account.username || ''}`;
      const roleEl = document.querySelector('#forgot-account-role');
      roleEl.textContent = account.isMainAdmin ? 'ADMIN UTAMA' : account.role === 'admin' ? 'ADMIN' : 'MEMBER';
      roleEl.classList.toggle('is-main-admin', Boolean(account.isMainAdmin));
      roleEl.classList.toggle('is-admin', !account.isMainAdmin && account.role === 'admin');
      const statusEl = document.querySelector('#forgot-account-status');
      statusEl.textContent = 'Sandi sementara tampil di bawah. Salin, lalu buat sandi barumu — tidak perlu login dulu.';
      statusEl.classList.remove('is-failed');
      accountCard?.classList.remove('hidden');
    }
    // Sandi sementara tampil di web + langkah konfirmasi kode (RONDE 39):
    // form sandi baru baru muncul setelah kode sementara dikonfirmasi.
    const tempBox = document.querySelector('#forgot-temp');
    const confirmBox = document.querySelector('#forgot-confirm');
    if (result.tempPassword) {
      document.querySelector('#forgot-temp-code').textContent = result.tempPassword;
      tempBox?.classList.remove('hidden');
      confirmBox?.classList.remove('hidden');
      document.querySelector('#forgot-reset')?.classList.add('hidden');
      document.querySelector('#forgot-reset-message')?.classList.add('hidden');
      document.querySelector('#forgot-reset-done')?.classList.add('hidden');
      document.querySelector('#forgot-account-file')?.classList.add('hidden');
      forgotAccountFileText = '';
      const confirmInput = document.querySelector('#forgot-confirm-code');
      if (confirmInput) confirmInput.value = '';
      document.querySelector('#forgot-confirm-error')?.classList.add('hidden');
      document.querySelector('#forgot-confirm-loading')?.classList.add('hidden');
      document.querySelector('#forgot-confirm-submit')?.removeAttribute('disabled');
      forgotTempPassword = result.tempPassword;
      forgotResetEmail = String(data.email || '').trim().toLowerCase();
    }
    forgotForm.reset();
  } catch (error) {
    if (error.status === 404) {
      notFoundText.textContent = 'Email tidak ditemukan. Periksa lagi ejaannya — email harus sama persis dengan yang terdaftar di akunmu.';
      notFound?.classList.remove('hidden');
      emailInput?.classList.remove('forgot-shake');
      void emailInput?.offsetWidth;
      emailInput?.classList.add('forgot-shake');
      emailInput?.focus();
    } else {
      setAuthMessage(error.message);
    }
  } finally {
    setAuthSubmitLoading(button, 'login', false);
  }
});

// Sandi sementara + email untuk form buat sandi baru di halaman lupa sandi.
let forgotTempPassword = '';
let forgotResetEmail = '';
document.querySelector('#forgot-temp-copy')?.addEventListener('click', async () => {
  const copyBtn = document.querySelector('#forgot-temp-copy');
  const code = forgotTempPassword || document.querySelector('#forgot-temp-code')?.textContent || '';
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
    copyBtn.textContent = 'Disalin ✓';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('#forgot-temp-code'));
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    copyBtn.textContent = 'Disalin ✓';
  }
  setTimeout(() => { copyBtn.textContent = 'Salin'; }, 2000);
});
// Ikon mata di kolom sandi baru: ketuk untuk melihat/menyembunyikan sandi.
function bindForgotPasswordToggle(toggleId, inputId, label) {
  const toggle = document.querySelector(toggleId);
  const input = document.querySelector(inputId);
  if (!toggle || !input) return;
  toggle.addEventListener('click', () => {
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    toggle.classList.toggle('is-showing', !showing);
    toggle.setAttribute('aria-label', showing ? `Tampilkan ${label}` : `Sembunyikan ${label}`);
    input.focus();
  });
}
bindForgotPasswordToggle('#forgot-new-password-toggle', '#forgot-new-password', 'sandi baru');
bindForgotPasswordToggle('#forgot-confirm-password-toggle', '#forgot-confirm-password', 'ulangi sandi baru');

// Cek kecocokan sandi baru realtime saat mengetik: kurang dari 12 karakter,
// belum cocok (goyang ringan), atau cocok.
function updateForgotResetMatch() {
  const match = document.querySelector('#forgot-reset-match');
  const newPassword = document.querySelector('#forgot-new-password')?.value || '';
  const confirmPassword = document.querySelector('#forgot-confirm-password')?.value || '';
  if (!match) return;
  match.classList.remove('is-ok', 'is-bad', 'is-warn');
  if (!newPassword && !confirmPassword) { match.classList.add('hidden'); return; }
  match.classList.remove('hidden');
  if (newPassword.length > 0 && newPassword.length < 12) {
    match.textContent = `Sandi baru minimal 12 karakter (baru ${newPassword.length}).`;
    match.classList.add('is-warn');
    return;
  }
  if (!confirmPassword) {
    match.textContent = 'Ulangi sandi barumu di bawah untuk memastikan.';
    match.classList.add('is-warn');
    return;
  }
  if (newPassword !== confirmPassword) {
    match.textContent = 'Sandi baru belum cocok.';
    match.classList.add('is-bad');
    return;
  }
  match.textContent = 'Sandi baru cocok.';
  match.classList.add('is-ok');
}
document.querySelector('#forgot-new-password')?.addEventListener('input', updateForgotResetMatch);
document.querySelector('#forgot-confirm-password')?.addEventListener('input', updateForgotResetMatch);
// RONDE 39: konfirmasi kode sementara sebelum form sandi baru muncul.
// Kode yang diketik harus sama persis dengan kode yang ditampilkan di atas
// (huruf besar-kecil berpengaruh). Pemeriksaan server yang sebenarnya tetap
// terjadi saat menyimpan sandi baru.
function forgotConfirmCodeMatches(entered, expected) {
  const code = String(entered || '').trim();
  const want = String(expected || '').trim();
  return code !== '' && want !== '' && code === want;
}
document.querySelector('#forgot-confirm-submit')?.addEventListener('click', async () => {
  const input = document.querySelector('#forgot-confirm-code');
  const error = document.querySelector('#forgot-confirm-error');
  const loading = document.querySelector('#forgot-confirm-loading');
  const submit = document.querySelector('#forgot-confirm-submit');
  const showError = (text) => {
    error.textContent = text;
    error?.classList.remove('hidden');
    input?.classList.remove('forgot-shake');
    void input?.offsetWidth;
    input?.classList.add('forgot-shake');
    input?.focus();
  };
  if (!forgotTempPassword) { showError('Minta sandi sementara dulu.'); return; }
  if (!forgotConfirmCodeMatches(input?.value || '', forgotTempPassword)) {
    showError('Kode sementara tidak cocok. Periksa lagi kode di atas.');
    return;
  }
  error?.classList.add('hidden');
  submit.disabled = true;
  loading?.classList.remove('hidden');
  await new Promise((resolve) => setTimeout(resolve, 900));
  loading?.classList.add('hidden');
  submit.disabled = false;
  document.querySelector('#forgot-confirm')?.classList.add('hidden');
  document.querySelector('#forgot-reset')?.classList.remove('hidden');
  document.querySelector('#forgot-new-password')?.focus();
});
// RONDE 41: isi file AkunJadiBotMu.txt — data akun + sandi + statistik realtime.
// Fungsi murni supaya gampang dites. Sandi lama TIDAK bisa ditampilkan: yang
// tersimpan di server hanya hash scrypt-nya, bukan teks aslinya.
function buildAccountDataFile(data) {
  const d = data || {};
  const reads = Math.max(0, Number(d.storyReadCount) || 0);
  const reactions = Math.max(0, Number(d.reactionCount) || 0);
  const total = reads + reactions;
  const activeFeatures = [];
  if (d.features?.readSW) activeFeatures.push('ReadSW');
  if (d.features?.reactionSW) activeFeatures.push('ReactionSW');
  if (d.features?.online24) activeFeatures.push('Online 24 Jam');
  const roleLabel = d.role === 'admin' ? 'Admin' : d.role === 'user' ? 'Member' : (d.role || '—');
  const when = d.generatedAt ? new Date(d.generatedAt) : new Date();
  const whenText = Number.isNaN(when.getTime()) ? '—' : `${new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(when)} WIB`;
  const lines = [
    '========================================',
    '  DATA AKUN — ReadSW Console',
    '========================================',
    '',
    '[ DATA AKUN ]',
    `Nama tampilan : ${d.displayName || d.username || '—'}`,
    `Username      : ${d.username || '—'}`,
    `Email         : ${d.email || '—'}`,
    `Peran         : ${roleLabel}`,
    '',
    '[ SANDI ]',
    `Sandi baru      : ${d.newPassword || '—'}`,
    `Sandi sementara : ${d.tempPassword || '—'}`,
    'Sandi lama      : tidak dapat ditampilkan (tersimpan sebagai hash keamanan)',
    '',
    '[ STATISTIK AKUN — realtime ]',
    `Mode bot              : ${d.modeLabel || '—'}`,
    `ReadSW dibaca         : ${reads.toLocaleString('id-ID')}`,
    `ReactionSW            : ${reactions.toLocaleString('id-ID')}`,
    `Total (ReadSW + ReactionSW) : ${total.toLocaleString('id-ID')}`,
    `Fitur aktif           : ${activeFeatures.length ? activeFeatures.join(', ') : '—'}`,
    '',
    `Dibuat: ${whenText}`,
    '----------------------------------------',
    'PERINGATAN: File ini berisi sandi dalam teks biasa.',
    'Simpan di tempat aman dan jangan dibagikan ke siapa pun.',
  ];
  return `${lines.join('\n')}\n`;
}

let forgotAccountFileText = '';

function showForgotAccountFile(account, newPassword, tempPassword) {
  const a = account || {};
  const reads = Math.max(0, Number(a.storyReadCount) || 0);
  const reactions = Math.max(0, Number(a.reactionCount) || 0);
  const set = (id, value) => { const el = document.querySelector(id); if (el) el.textContent = value; };
  set('#forgot-file-display-name', a.displayName || a.username || '—');
  set('#forgot-file-username', a.username || '—');
  set('#forgot-file-email', a.email || '—');
  set('#forgot-file-role', a.role === 'admin' ? 'Admin' : a.role === 'user' ? 'Member' : (a.role || '—'));
  set('#forgot-file-new-password', newPassword || '—');
  set('#forgot-file-temp-password', tempPassword || '—');
  set('#forgot-file-mode', a.modeLabel || '—');
  set('#forgot-file-reads', reads.toLocaleString('id-ID'));
  set('#forgot-file-reactions', reactions.toLocaleString('id-ID'));
  set('#forgot-file-total', (reads + reactions).toLocaleString('id-ID'));
  set('#forgot-file-updated', `${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date())} WIB`);
  forgotAccountFileText = buildAccountDataFile({ ...a, newPassword, tempPassword });
  document.querySelector('#forgot-account-file')?.classList.remove('hidden');
}

document.querySelector('#forgot-account-file-download')?.addEventListener('click', () => {
  const text = forgotAccountFileText || '';
  if (!text) { showToast('File belum siap. Simpan sandi baru dulu.'); return; }
  try {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'AkunJadiBotMu.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    showToast('AkunJadiBotMu.txt diunduh. Cek folder Unduhan.');
  } catch {
    showToast('Unduhan gagal. Pakai tombol Salin isi file.');
  }
});
document.querySelector('#forgot-account-file-copy')?.addEventListener('click', async () => {
  const text = forgotAccountFileText || '';
  if (!text) { showToast('File belum siap. Simpan sandi baru dulu.'); return; }
  try {
    await navigator.clipboard.writeText(text);
    showToast('Isi file disalin. Tempel di catatanmu.');
  } catch {
    showToast('Salin otomatis gagal. Coba lagi.');
  }
});

document.querySelector('#forgot-reset-submit')?.addEventListener('click', async () => {
  const message = document.querySelector('#forgot-reset-message');
  const newPassword = document.querySelector('#forgot-new-password')?.value || '';
  const confirmPassword = document.querySelector('#forgot-confirm-password')?.value || '';
  const showMsg = (text, ok) => {
    message.textContent = text;
    message.classList.remove('hidden');
    message.classList.toggle('is-ok', Boolean(ok));
  };
  if (!forgotTempPassword || !forgotResetEmail) { showMsg('Minta sandi sementara dulu.'); return; }
  if (newPassword.length < 12) { showMsg('Sandi baru minimal 12 karakter.'); return; }
  if (newPassword !== confirmPassword) { showMsg('Konfirmasi sandi baru belum cocok.'); return; }
  if (newPassword === forgotTempPassword) { showMsg('Sandi baru tidak boleh sama dengan sandi sementara.'); return; }
  try {
    const result = await api('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ email: forgotResetEmail, tempPassword: forgotTempPassword, newPassword }) });
    showMsg(result.message || 'Sandi baru sudah disimpan.', true);
    // RONDE 41: bangun file data akun SEBELUM sandi sementara dibersihkan.
    showForgotAccountFile(result.account || {}, newPassword, forgotTempPassword);
    document.querySelector('#forgot-reset-done')?.classList.remove('hidden');
    document.querySelector('#forgot-temp')?.classList.add('hidden');
    document.querySelector('#forgot-reset')?.classList.add('hidden');
    forgotTempPassword = '';
  } catch (error) {
    showMsg(error.message || 'Gagal menyimpan sandi baru.');
  }
});

// Wajib ganti sandi setelah login pakai sandi sementara: modal ini tidak bisa
// ditutup sebelum sandi baru tersimpan.
function showChangePasswordModal() {
  document.querySelector('#change-password-overlay')?.classList.remove('hidden');
  document.querySelector('#change-password-form input[name="currentPassword"]')?.focus();
}
function hideChangePasswordModal() {
  document.querySelector('#change-password-overlay')?.classList.add('hidden');
}
document.querySelector('#change-password-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.querySelector('#change-password-message');
  const data = Object.fromEntries(new FormData(form));
  if (data.newPassword !== data.confirmPassword) {
    message.textContent = 'Konfirmasi sandi baru belum cocok.';
    message.classList.remove('hidden', 'is-ok');
    message.classList.add('is-error');
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await api('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ newPassword: data.newPassword }) });
    message.textContent = 'Kata sandi berhasil diganti. Akunmu aman sekarang.';
    message.classList.remove('hidden', 'is-error');
    message.classList.add('is-ok');
    if (currentUser) currentUser.mustChangePassword = false;
    form.reset();
    setTimeout(hideChangePasswordModal, 1200);
  } catch (error) {
    message.textContent = error.message;
    message.classList.remove('hidden', 'is-ok');
    message.classList.add('is-error');
  } finally {
    button.disabled = false;
  }
});

// Pilihan peran di formulir daftar: Member (default) atau Admin (butuh kode
// akses setelah verifikasi). Nilai peran ikut terkirim lewat input hidden.
const registerRoleInput = document.querySelector('#register-role');
document.querySelectorAll('[data-register-role]').forEach((option) => {
  option.addEventListener('click', () => {
    const role = option.dataset.registerRole === 'admin' ? 'admin' : 'user';
    if (registerRoleInput) registerRoleInput.value = role;
    document.querySelectorAll('[data-register-role]').forEach((item) => {
      const selected = item === option;
      item.classList.toggle('is-selected', selected);
      item.setAttribute('aria-pressed', String(selected));
    });
  });
});

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setAuthMessage('');
  const data = Object.fromEntries(new FormData(registerForm));
  if (data.password !== data.confirmPassword) {
    registerConfirmPasswordInput.setCustomValidity('Kata sandi belum cocok.');
    registerConfirmPasswordInput.focus();
    registerConfirmPasswordInput.reportValidity();
    setAuthMessage('Pastikan konfirmasi kata sandi sama persis.');
    return;
  }
  delete data.confirmPassword;
  const button = registerForm.querySelector('button[type="submit"]');
  setAuthSubmitLoading(button, 'register', true);
  try {
    const result = await waitForAuthAnimation(api('/api/auth/register', { method: 'POST', body: JSON.stringify(data) }));
    verificationIdentifier = result.verification.identifier;
    showVerificationForm(result.verification);
    if (result.verification.cooldownUntil) startVerificationCooldown(result.verification.cooldownUntil);
  } catch (error) {
    setAuthMessage(error.message);
  } finally {
    setAuthSubmitLoading(button, 'register', false);
  }
});

verificationForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setAuthMessage('');
  const button = verificationForm.querySelector('button[type="submit"]');
  let nextCooldownUntil = 0;
  let refreshedPrompt = false;
  setAuthSubmitLoading(button, 'verification', true);
  try {
    const data = Object.fromEntries(new FormData(verificationForm));
    const result = await waitForAuthAnimation(api('/api/auth/verify-registration', {
      method: 'POST',
      body: JSON.stringify({ identifier: verificationIdentifier, code: data.code, device: detectDevice() }),
    }));
    if (result.needsAccessCode === true) {
      showAdminAccessForm(result.identifier || verificationIdentifier);
      return;
    }
    await showDashboard(result.user);
    showToast('Akun berhasil diverifikasi.');
  } catch (error) {
    refreshedPrompt = setVerificationPrompt(error.payload?.verification);
    nextCooldownUntil = Number(error.payload?.cooldownUntil || 0);
    setAuthMessage(error.message);
  } finally {
    setAuthSubmitLoading(button, 'verification', false);
    if (nextCooldownUntil > Date.now()) startVerificationCooldown(nextCooldownUntil);
    else if (refreshedPrompt) document.querySelector('#verification-code').focus();
  }
});

adminAccessForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  setAuthMessage('');
  const button = adminAccessForm.querySelector('button[type="submit"]');
  setAuthSubmitLoading(button, 'admin-access', true);
  try {
    const data = Object.fromEntries(new FormData(adminAccessForm));
    const result = await waitForAuthAnimation(api('/api/auth/admin-access', {
      method: 'POST',
      body: JSON.stringify({ identifier: verificationIdentifier, accessCode: data.accessCode, device: detectDevice() }),
    }));
    await showDashboard(result.user);
    showToast('Akun admin berhasil dibuat.');
  } catch (error) {
    setAuthMessage(error.message);
    document.querySelector('#admin-access-code')?.focus();
  } finally {
    setAuthSubmitLoading(button, 'admin-access', false);
  }
});

const pairingForm = document.querySelector('#pairing-form');
const pairingPhoneInput = pairingForm.querySelector('#pairing-phone');
const pairingPhoneField = document.querySelector('#pairing-phone-field');
const pairingMethodHint = document.querySelector('#pairing-method-hint');
const pairingMethodPicker = document.querySelector('.pairing-method-picker');
let pairingMethod = null;
let pairingMethodPickerUnlocked = false;
const regionDisplayNames = new Intl.DisplayNames(['id'], { type: 'region' });

function setPairingMethod(method) {
  pairingMethod = method === 'qr' ? 'qr' : 'pairing';
  document.querySelectorAll('[data-pairing-method]').forEach((option) => {
    const selected = option.dataset.pairingMethod === pairingMethod;
    option.classList.toggle('is-selected', selected);
    option.setAttribute('aria-pressed', String(selected));
	  });
	  const isQr = pairingMethod === 'qr';
	  // Nomor sudah dimasukkan sebelum Gasss pertama. Setelah metode dipilih,
	  // sembunyikan field agar tidak muncul ulang/bertabrakan di mobile; nilainya
	  // tetap tersimpan di input untuk request Pairing Code.
	  pairingPhoneField?.classList.add('hidden');
	  pairingPhoneInput.required = false;
  pairingMethodPicker?.classList.toggle('hidden', !pairingMethodPickerUnlocked);
  pairingMethodHint?.classList.toggle('hidden', !pairingMethodPickerUnlocked);
  if (pairingMethodHint) pairingMethodHint.textContent = isQr
    ? 'QR Code dipilih. Tekan Gasss Slurrr :V di bawah untuk meminta QR.'
    : 'Pairing Code dipilih. Tekan Gasss Slurrr :V di bawah untuk meminta kode.';
  const submit = document.querySelector('#pairing-submit');
  if (submit) {
    submit.innerHTML = 'Gasss Slurrr :V <span>→</span>';
    submit.disabled = false;
  }
}

document.querySelectorAll('[data-pairing-method]').forEach((option) => {
  option.addEventListener('click', () => {
    if (!pairingMethodPickerUnlocked) return;
    setPairingMethod(option.dataset.pairingMethod);
  });
});
document.querySelector('#pairing-qr-change-method')?.addEventListener('click', () => {
  document.querySelector('#pairing-qr-card')?.classList.add('hidden');
	  pairingMethod = null;
	  pairingMethodPickerUnlocked = true;
	  pairingPhoneField?.classList.add('hidden');
	  pairingPhoneInput.required = false;
  document.querySelectorAll('[data-pairing-method]').forEach((option) => {
    option.classList.remove('is-selected');
    option.setAttribute('aria-pressed', 'false');
  });
  pairingMethodPicker?.classList.remove('hidden');
  pairingMethodHint?.classList.remove('hidden');
  const submit = document.querySelector('#pairing-submit');
  if (submit) { submit.disabled = true; submit.innerHTML = 'Pilih QR atau Pairing Code <span>↑</span>'; }
  setPairingNotice('Pilih QR Code atau Pairing Code di atas, lalu tekan Gasss Slurrr :V.');
});

let libphonenumberLoadPromise = null;
function ensureLibphonenumber() {
  if (window.libphonenumber) return Promise.resolve();
  if (!libphonenumberLoadPromise) {
    libphonenumberLoadPromise = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = '/vendor/libphonenumber-max.js?v=libphone-20261117';
      script.onload = () => resolve();
      script.onerror = () => resolve();
      document.head.append(script);
    });
  }
  return libphonenumberLoadPromise;
}

function parseInternationalNumber(digits) {
  const parser = window.libphonenumber?.parsePhoneNumberFromString;
  if (!parser || !digits) return null;
  try { return parser(`+${digits}`); } catch { return null; }
}

function flagForRegion(region) {
  if (!/^[A-Z]{2}$/.test(String(region || ''))) return '🌐';
  return String.fromCodePoint(...[...region].map((letter) => 127397 + letter.charCodeAt(0)));
}

function updatePhoneNumberPreview(value) {
  const feedback = document.querySelector('#pairing-number-feedback');
  const flag = document.querySelector('#pairing-number-flag');
  const countryLabel = document.querySelector('#pairing-number-country');
  const formatLabel = document.querySelector('#pairing-number-format');
	  const validity = document.querySelector('#pairing-number-validity');
	  const showMethodPicker = (show) => {
	    // Metode baru ditampilkan setelah tombol Gasss pertama agar alurnya jelas:
	    // nomor -> Gasss -> pilih QR/Pairing -> Gasss lagi.
	    const visible = Boolean(show && pairingMethodPickerUnlocked);
	    pairingMethodPicker?.classList.toggle('hidden', !visible);
	    pairingMethodHint?.classList.toggle('hidden', !visible);
	  };
  const digits = String(value || '').replace(/\D/g, '').slice(0, 15);
  feedback.classList.remove('is-valid', 'is-invalid');

  if (!digits) {
    showMethodPicker(pairingMethodPickerUnlocked);
    flag.textContent = '🌐';
    countryLabel.textContent = 'Negara belum terdeteksi';
    formatLabel.textContent = 'Negara dan format internasional akan muncul saat nomor diketik.';
    validity.textContent = 'Belum diperiksa';
    return null;
  }

  const phone = parseInternationalNumber(digits);
  if (!phone) {
    showMethodPicker(pairingMethodPickerUnlocked);
    flag.textContent = '🌐';
    countryLabel.textContent = 'Kode negara belum dikenali';
    formatLabel.textContent = `Nomor saat ini: +${digits} · cek kode negara dan digitnya.`;
    validity.textContent = 'Periksa nomor';
    feedback.classList.add('is-invalid');
    return null;
  }

  const country = phone.country;
  flag.textContent = flagForRegion(country);
  const countryName = country ? regionDisplayNames.of(country) : `Wilayah kode +${phone.countryCallingCode}`;
  countryLabel.textContent = `${countryName} · +${phone.countryCallingCode}`;
  const formatted = phone.formatInternational();
  const valid = phone.isValid();
  const possible = phone.isPossible();
  // Pemilih metode tampil begitu langkahnya dibuka, apa pun validitas nomornya:
  // QR tidak butuh nomor, dan Pairing Code memvalidasi nomor di Gasss kedua.
  // Memakai `valid` di sini dulu menyembunyikan pemilih untuk nomor yang terurai
  // tapi tidak valid — kolom nomor ikut tersembunyi dan tombol terkunci, jadi
  // pengguna mentok tanpa jalan keluar.
  showMethodPicker(pairingMethodPickerUnlocked);
  if (valid) {
    formatLabel.textContent = `Format internasional: ${formatted}`;
    validity.textContent = 'Format valid · cek WA saat lanjut';
    feedback.classList.add('is-valid');
  } else if (possible) {
    formatLabel.textContent = `${formatted} · prefix/nomor tidak sesuai metadata wilayah ini.`;
    validity.textContent = 'Nomor tidak valid';
    feedback.classList.add('is-invalid');
  } else {
    formatLabel.textContent = `${formatted} · belum lengkap atau panjangnya tidak sesuai.`;
    validity.textContent = 'Belum lengkap';
  }
  return phone;
}

pairingPhoneInput.addEventListener('input', (event) => {
  pairingMethodPickerUnlocked = false;
  pairingMethod = null;
  const firstButton = document.querySelector('#pairing-submit');
  if (firstButton) { firstButton.disabled = false; firstButton.innerHTML = 'Gasss Slurrr :V <span>→</span>'; }
  event.target.value = event.target.value.replace(/\D/g, '').slice(0, 15);
  event.target.setCustomValidity('');
  updatePhoneNumberPreview(event.target.value);
});
updatePhoneNumberPreview(pairingPhoneInput.value);
function updatePairingConsentGuidance() {
  const ownershipConsent = document.querySelector('#pairing-confirm');
  const autoConsent = document.querySelector('#pairing-auto-confirm');
  const ownershipLabel = ownershipConsent.closest('.pairing-consent');
  const autoLabel = autoConsent.closest('.pairing-consent');
  const checkedCount = Number(ownershipConsent.checked) + Number(autoConsent.checked);
  [ownershipLabel, autoLabel].forEach((label) => {
    label.classList.toggle('is-required-ok', label.querySelector('input').checked);
    label.classList.toggle('is-required-error', !label.querySelector('input').checked && checkedCount > 0);
    label.classList.remove('consent-nudge');
  });
  const missing = [];
  if (!ownershipConsent.checked) missing.push('Konfirmasi kepemilikan');
  if (!autoConsent.checked) missing.push('Setuju dengan mode otomatis');
  if (!missing.length) {
    setPairingNotice('✓ 2/2 persetujuan sudah dicentang. Sekarang tekan Gasss Slurrr :V.', true);
    return;
  }
  if (!checkedCount) {
    setPairingNotice('0/2 persetujuan dicentang. Centang dua kotak wajib sebelum menekan Gasss.');
  } else {
    setPairingNotice(`✓ ${checkedCount}/2 sudah dicentang. Masih wajib: ${missing.join(' dan ')}.` , false, true);
  }
  missing.forEach((name) => {
    const label = name === 'Konfirmasi kepemilikan' ? ownershipLabel : autoLabel;
    label.classList.remove('consent-nudge');
    void label.offsetWidth;
    label.classList.add('consent-nudge');
    window.setTimeout(() => label.classList.remove('consent-nudge'), 800);
  });
}
document.querySelectorAll('#pairing-confirm, #pairing-auto-confirm').forEach((input) => {
  input.addEventListener('change', () => {
    input.setCustomValidity('');
    updatePairingConsentGuidance();
  });
});
pairingForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = document.querySelector('#pairing-submit');
  const enteredNumber = pairingPhoneInput.value.trim();
  const ownershipConsent = document.querySelector('#pairing-confirm');
  const autoConsent = document.querySelector('#pairing-auto-confirm');
  const consentLabels = document.querySelectorAll('.pairing-consent');
  consentLabels.forEach((label) => label.classList.remove('is-required-error'));
  if (!ownershipConsent.checked || !autoConsent.checked) {
    if (!ownershipConsent.checked) ownershipConsent.closest('.pairing-consent')?.classList.add('is-required-error');
    if (!autoConsent.checked) autoConsent.closest('.pairing-consent')?.classList.add('is-required-error');
    // Pesan kesalahan tampil sebagai gelembung bawaan browser yang menempel di
    // kotak persetujuan yang belum dicentang — sama seperti gelembung validasi
    // email di halaman daftar — bukan lagi kotak notif generik di bawah tombol.
    const firstMissing = ownershipConsent.checked ? autoConsent : ownershipConsent;
    firstMissing.setCustomValidity(firstMissing === ownershipConsent
      ? 'Centang Konfirmasi kepemilikan dulu — wajib sebelum pairing.'
      : 'Centang Setuju dengan mode otomatis dulu — wajib sebelum pairing.');
    firstMissing.reportValidity();
    return;
  }
	  if (!pairingMethodPickerUnlocked) {
	    pairingMethodPickerUnlocked = true;
	    pairingMethod = null;
	    // Nomor sudah diterima dan disimpan di state form. Sembunyikan field saat
	    // masuk ke layar pilihan metode agar mobile tidak menampilkan nomor ulang.
	    pairingPhoneField?.classList.add('hidden');
	    pairingPhoneInput.required = false;
	    document.querySelectorAll('[data-pairing-method]').forEach((option) => {
      option.classList.remove('is-selected');
      option.setAttribute('aria-pressed', 'false');
    });
    updatePhoneNumberPreview(enteredNumber);
    button.disabled = true;
    button.innerHTML = 'Pilih QR atau Pairing Code <span>↑</span>';
    if (pairingMethodHint) pairingMethodHint.textContent = 'QR tidak memerlukan nomor. Pairing Code memerlukan nomor internasional. Pilih metode di atas.';
    setPairingNotice('Pilih QR Code atau Pairing Code di atas, lalu tekan Gasss Slurrr :V.', true);
    pairingMethodPicker?.querySelector('[data-pairing-method="qr"]')?.focus();
    return;
  }
  if (!pairingMethod) {
    setPairingNotice('Pilih QR Code atau Pairing Code di atas terlebih dahulu.');
    return;
  }
  let phoneNumber = null;
  if (pairingMethod === 'pairing') {
    if (!/^[1-9]\d{6,14}$/.test(enteredNumber)) {
      pairingPhoneField?.classList.remove('hidden');
      pairingPhoneInput.setCustomValidity('Masukkan 7–15 digit dengan kode negara, tanpa tanda + atau pemisah.');
      pairingPhoneInput.reportValidity();
      return;
    }
    const parsedPhone = updatePhoneNumberPreview(enteredNumber);
    if (!parsedPhone?.isValid()) {
      pairingPhoneField?.classList.remove('hidden');
      pairingPhoneInput.setCustomValidity('Nomor belum valid menurut format penomoran internasional. Periksa kode negara dan digitnya.');
      pairingPhoneInput.reportValidity();
      return;
    }
    phoneNumber = enteredNumber;
  }
  button.disabled = true;
  button.classList.add('is-loading');
  button.setAttribute('aria-busy', 'true');
  button.innerHTML = `<span class="pairing-submit-spinner" aria-hidden="true"></span><span>${pairingMethod === 'qr' ? 'Menyiapkan QR Code…' : 'Menyiapkan pairing code…'}</span>`;
  setPairingNotice(`Mengirim permintaan ${pairingMethod === 'qr' ? 'QR Code' : 'pairing code'} ke WhatsApp… Hanya tampil di sesi akun ini.`, false, true);
  // Poll status lama (mis. dari kartu pemulihan) harus berhenti: kalau tidak,
  // ia bisa menimpa form dengan status lama saat permintaan kode masih jalan.
  clearInterval(pairingPollTimer);
  const minimumLoadingTime = new Promise((resolve) => window.setTimeout(resolve, 3000));
  const progressPollTimer = window.setInterval(() => { void refreshPairing(); }, 1200);
  try {
    const result = await api('/api/pairing/start', {
      method: 'POST',
      body: JSON.stringify({ method: pairingMethod, phoneNumber, confirmOwnership: true, confirmAutoReaction: true }),
    });
    window.clearInterval(progressPollTimer);
    const pairingLogsRequest = loadPairingLogs();
    await minimumLoadingTime;
    renderPairingState(result.pairing);
    await pairingLogsRequest;
    showToast(`${pairingMethod === 'qr' ? 'QR Code' : 'Pairing code'} tersedia di panel akunmu.`);
  } catch (error) {
    window.clearInterval(progressPollTimer);
    await minimumLoadingTime;
    document.querySelector('#pairing-retry')?.classList.remove('hidden');
    const cooldownMatch = String(error.message || '').match(/Tunggu\s+(\d+)\s+detik/i);
    if (cooldownMatch) startPairingCooldown(Number(cooldownMatch[1]));
    else setPairingNotice(error.message);
    await loadPairingLogs();
  } finally {
    button.disabled = false;
    if (pairingCooldownUntil > Date.now()) button.disabled = true;
    button.classList.remove('is-loading');
    button.removeAttribute('aria-busy');
    button.innerHTML = pairingMethodPickerUnlocked && !pairingMethod ? 'Pilih QR atau Pairing Code <span>↑</span>' : 'Gasss Slurrr :V <span>→</span>';
  }
});

document.querySelector('#pairing-retry').addEventListener('click', () => {
  if (pairingMethod) pairingForm.requestSubmit();
  else setPairingNotice('Pilih QR Code atau Pairing Code di atas.');
});

document.querySelector('#pairing-change-number').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  if (button.disabled) return;
  const approved = await showConfirm({ title: 'Batalkan pairing code?', message: 'Kode lama tidak akan bisa digunakan dan kamu dapat mengganti nomor.', confirmLabel: 'Batalkan' });
  if (!approved) return;
  clearInterval(pairingPollTimer);
  button.disabled = true;
  button.textContent = 'Membatalkan…';
  try {
    const result = await api('/api/pairing/cancel', { method: 'POST', body: '{}' });
    renderPairingState(result.pairing);
    const cooldown = Number(result.cooldownSeconds || 0);
    setPairingNotice(
      cooldown > 0
        ? `Kode lama dibatalkan. Kamu bisa mengganti nomor sekarang; permintaan kode baru tersedia dalam ${cooldown} detik.`
        : 'Kode lama dibatalkan. Masukkan nomor baru untuk meminta pairing code.',
      false,
      true,
    );
    pairingPhoneInput.focus();
  } catch (error) {
    await refreshPairing();
    setPairingNotice(error.message, false, true);
  } finally {
    button.disabled = false;
    button.textContent = 'Ganti nomor';
  }
});

async function callSessionAction(url, method, successMessage) {
  const buttons = [...document.querySelectorAll('#session-actions button')];
  buttons.forEach((button) => { button.disabled = true; });
  setControlFeedback('session-feedback', 'info', 'Sedang memproses', successMessage);
  try {
    const result = await api(url, { method, ...(method === 'POST' ? { body: '{}' } : {}) });
    renderPairingState(result.pairing);
    if (method === 'DELETE') {
      setControlFeedback('session-feedback', 'success', 'Sesi dihapus', 'Sesi lokal dihapus dari server. Untuk menautkan kembali, minta pairing code baru.');
    } else if (url.endsWith('/stop')) {
      setControlFeedback('session-feedback', 'success', 'Koneksi dihentikan', 'Kredensial tetap tersimpan. Sambungkan ulang kapan saja dari tombol di atas.');
    } else {
      setControlFeedback('session-feedback', 'success', 'Sambung ulang dimulai', 'Status koneksi akan diperbarui otomatis saat WhatsApp kembali online.');
    }
    showToast(successMessage);
  } catch (error) {
    setControlFeedback('session-feedback', 'error', 'Aksi tidak berhasil', error.message);
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

document.querySelector('#session-resume').addEventListener('click', () => {
  void callSessionAction('/api/pairing/resume', 'POST', 'Permintaan sambung ulang dikirim.');
});
document.querySelector('#pairing-recover').addEventListener('click', async () => {
  const button = document.querySelector('#pairing-recover');
  button.disabled = true;
  button.textContent = 'Memulihkan…';
  try {
    await callSessionAction('/api/pairing/resume', 'POST', 'Permintaan pemulihan sesi dikirim.');
  } finally {
    button.disabled = false;
    button.textContent = 'Coba pulihkan sesi';
  }
});
document.querySelector('#pairing-recover-dismiss').addEventListener('click', () => {
  // Hentikan poll status yang menampilkan kartu pemulihan: kalau tidak,
  // poll 5 detik akan memunculkan lagi kartunya saat member mengetik nomor.
  clearInterval(pairingPollTimer);
  document.querySelector('#pairing-recovery-card')?.classList.add('hidden');
  document.querySelector('#pairing-controls')?.classList.remove('hidden');
  setPairingNotice('Pairing ulang dengan nomor baru. Sesi lama akan dibersihkan saat pairing baru dimulai.', false, true);
  pairingPhoneInput.focus();
});
document.querySelector('#session-stop').addEventListener('click', () => {
  void callSessionAction('/api/pairing/stop', 'POST', 'Koneksi dihentikan; sesi lokal dipertahankan.');
});
document.querySelector('#session-delete').addEventListener('click', async () => {
  const approved = await showConfirm({ title: 'Hapus sesi WhatsApp?', message: 'Jika masih tersambung, aplikasi akan mencoba logout. Untuk menautkan lagi, kamu perlu meminta pairing code baru.', confirmLabel: 'Hapus sesi', danger: true });
  if (approved) void callSessionAction('/api/pairing/session', 'DELETE', 'Sesi WhatsApp dihapus.');
});

async function callBotAction(action) {
  const buttons = [...document.querySelectorAll('#bot-start, #bot-restart, #bot-stop')];
  buttons.forEach((button) => { button.disabled = true; });
  setControlFeedback('bot-feedback', 'info', 'Sedang memproses', action === 'stop' ? 'Menghentikan listener bot…' : 'Mengatur listener bot…');
  let pairing = null;
  try {
    const result = await api(`/api/bot/${action}`, { method: 'POST', body: '{}' });
    pairing = result.pairing;
    workerAutoStart = result.autoStart === true;
    renderPairingState(pairing);
    await loadPairingLogs();
    const messages = {
      start: ['Bot aktif', 'Story akan ditandai dilihat sesuai mode. ReadSW mengirim emoji pilihan jika reaksi otomatis aktif.'],
      restart: ['Bot dimulai ulang', 'Listener terpasang kembali; mode, delay, dan emoji tersimpan tetap digunakan.'],
      stop: ['Bot dimatikan', 'Listener berhenti; koneksi WhatsApp tetap online.'],
    };
    setControlFeedback('bot-feedback', 'success', messages[action][0], messages[action][1]);
    showToast(action === 'start' ? 'Bot dimulai.' : action === 'restart' ? 'Bot dimulai ulang.' : 'Bot dihentikan.');
  } catch (error) {
    setControlFeedback('bot-feedback', 'error', 'Aksi tidak berhasil', error.message);
    // Start/restart gagal karena sesi ditolak: muat ulang status pairing
    // supaya kartu, lencana, dan tombol Hapus sesi mengikuti keadaan
    // sebenarnya, bukan status lama sebelum aksi ditekan.
    void refreshPairing();
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
    if (pairing) renderBotWorkerUi(pairing.workerStatus, pairing.status);
  }
}

document.querySelector('#bot-start').addEventListener('click', () => { void callBotAction('start'); });
document.querySelector('#bot-restart').addEventListener('click', () => { void callBotAction('restart'); });
document.querySelector('#bot-stop').addEventListener('click', async () => {
  const approved = await showConfirm({ title: 'Matikan bot dan nonaktifkan auto-start?', message: 'Bot tidak akan hidup lagi otomatis sampai kamu menekan Start bot.', confirmLabel: 'Matikan bot' });
  if (approved) void callBotAction('stop');
});

// Teks toast bawah sesudah entri dihapus dan tersimpan ke akun; entri
// gabung yang panjang dipotong supaya toast tetap pas di layar HP.
function emojiRemovedToast(emoji) {
  const shown = emoji.length > 40 ? `${emoji.slice(0, 37)}…` : emoji;
  return `“${shown}” dihapus. Perubahan tersimpan ke akun ini.`;
}

function handleEmojiGridClick(event) {
  const edit = event.target.closest('.emoji-edit');
  if (edit) {
    showEditEmojiOverlay(edit.dataset.editEmoji);
    return;
  }
  const remove = event.target.closest('.emoji-remove');
  if (remove) {
    const emoji = remove.dataset.removeEmoji;
    const settings = readStorySettings();
    settings.emojiOptions = settings.emojiOptions.filter((item) => item !== emoji);
    settings.emojiPool = settings.emojiPool.filter((item) => item !== emoji);
    if (!settings.emojiPool.length) document.querySelector('#story-reaction-enabled').checked = false;
    renderEmojiPool(settings.emojiOptions, settings.emojiPool);
    syncStoryEmojiNotice();
    // Wajib tersimpan ke akun; toast notifikasi di bawah hanya muncul
    // sesudah PUT benar-benar sukses (lihat persistStorySettings).
    scheduleStorySettingsSave(emojiRemovedToast(emoji));
    return;
  }
  const button = event.target.closest('.emoji-choice');
  if (!button) return;
  const selected = button.classList.toggle('selected');
  button.setAttribute('aria-pressed', String(selected));
  button.setAttribute('aria-label', `${button.dataset.emoji} ${selected ? 'aktif' : 'nonaktif'}`);
  if (!selected && !document.querySelector('.emoji-choice.selected')) {
    document.querySelector('#story-reaction-enabled').checked = false;
  }
  syncStoryEmojiNotice();
  scheduleStorySettingsSave();
}
document.querySelector('#story-emoji-grid').addEventListener('click', handleEmojiGridClick);
document.querySelector('#story-emoji-gabung-grid').addEventListener('click', handleEmojiGridClick);

document.querySelectorAll('[data-emoji-tab]').forEach((tab) => {
  tab.addEventListener('click', () => activateEmojiTab(tab.dataset.emojiTab));
});

// Edit entri reaksi (Single maupun Gabung): ketuk pensil di chip, ubah
// isinya, simpan. Edit Single wajib tepat 1 emoji; edit Gabung boleh
// emoji, teks, atau gabungan keduanya. Posisi
// entri dan status aktifnya dipertahankan, penghitung ikut realtime,
// dan sesudah tersimpan ke akun muncul toast notifikasi di bawah.
function showEditEmojiOverlay(oldEntry) {
  if (!oldEntry) return;
  const previousOverflow = document.body.style.overflow;
  const overlay = document.createElement('div');
  overlay.className = 'confirm-overlay emoji-edit-overlay';
  const dialog = document.createElement('div');
  dialog.className = 'confirm-dialog emoji-edit-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Edit entri reaksi');
  const title = document.createElement('h3');
  title.className = 'confirm-title';
  const editingSingle = !isGabungEmoji(oldEntry);
  title.textContent = editingSingle ? 'Edit entri Single' : 'Edit entri Gabung';
  const label = document.createElement('label');
  label.className = 'emoji-edit-label';
  label.htmlFor = 'emoji-edit-input';
  label.textContent = 'Isi entri';
  const input = document.createElement('input');
  input.id = 'emoji-edit-input';
  input.className = 'emoji-edit-input';
  input.type = 'text';
  input.maxLength = 500;
  input.autocomplete = 'off';
  input.value = oldEntry;
  input.placeholder = editingSingle ? '1 emoji saja' : 'Emoji, teks, atau gabungan keduanya';
  const help = document.createElement('p');
  help.className = 'emoji-edit-help';
  help.textContent = editingSingle
    ? `Edit entri Single hanya boleh 1 emoji. Teks atau lebih dari 1 emoji masuknya ke tab Gabung${gabungTabHintSuffix()}.`
    : 'Bisa emoji, teks, atau gabungan keduanya (mis. UANG MELEMAH 🐚). Satu karakter masuk Single, lebih dari itu masuk Gabung.';
  const error = document.createElement('p');
  error.className = 'emoji-edit-error';
  error.setAttribute('role', 'alert');
  const actions = document.createElement('div');
  actions.className = 'confirm-actions';
  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'button button-secondary';
  cancelButton.textContent = 'Batal';
  const saveButton = document.createElement('button');
  saveButton.type = 'button';
  saveButton.className = 'button button-primary';
  saveButton.textContent = 'Simpan perubahan';
  actions.append(cancelButton, saveButton);
  dialog.append(title, label, input, help, error, actions);
  overlay.append(dialog);
  document.body.append(overlay);
  document.body.style.overflow = 'hidden';
  const close = () => {
    document.removeEventListener('keydown', onKeyDown, true);
    overlay.remove();
    document.body.style.overflow = previousOverflow;
  };
  const onKeyDown = (event) => { if (event.key === 'Escape') close(); };
  document.addEventListener('keydown', onKeyDown, true);
  overlay.addEventListener('click', (event) => { if (event.target === overlay) close(); });
  cancelButton.addEventListener('click', close);
  const save = () => {
    const value = input.value.trim().normalize('NFC');
    if (!value) {
      error.textContent = 'Isi entri tidak boleh kosong.';
      input.focus();
      return;
    }
    if (value === oldEntry) {
      close();
      showToast('Tidak ada perubahan.');
      return;
    }
    if (editingSingle && !isSingleEmojiEntry(value)) {
      error.textContent = `Edit entri Single hanya boleh 1 emoji. Teks atau lebih dari 1 emoji masuknya ke tab Gabung${gabungTabHintSuffix()}.`;
      showToast(`Edit entri Single hanya boleh 1 emoji. Teks atau lebih dari 1 emoji masuknya ke tab Gabung${gabungTabHintSuffix()}.`);
      input.focus();
      return;
    }
    if (!isValidEmojiEntry(value)) {
      error.textContent = 'Entri tidak valid: maksimal 100 karakter untuk gabung, tanpa karakter kontrol.';
      input.focus();
      return;
    }
    const settings = readStorySettings();
    if (settings.emojiOptions.includes(value)) {
      error.textContent = `“${value}” sudah ada di daftarmu. Edit ditolak supaya tidak duplikat.`;
      showToast(`“${value}” sudah ada di daftarmu. Edit ditolak supaya tidak duplikat.`);
      input.focus();
      return;
    }
    const nextOptions = settings.emojiOptions.map((item) => (item === oldEntry ? value : item));
    const singles = nextOptions.filter((item) => !isGabungEmoji(item)).length;
    const gabung = nextOptions.length - singles;
    if (singles > 30 || gabung > 30) {
      error.textContent = 'Batas tercapai: maksimal 30 Single dan 30 Gabung per akun.';
      input.focus();
      return;
    }
    settings.emojiOptions = nextOptions;
    settings.emojiPool = settings.emojiPool.map((item) => (item === oldEntry ? value : item));
    renderEmojiPool(settings.emojiOptions, settings.emojiPool);
    syncStoryEmojiNotice();
    close();
    // Wajib tersimpan ke akun; toast notifikasi di bawah hanya muncul
    // sesudah PUT benar-benar sukses (lihat persistStorySettings).
    scheduleStorySettingsSave(`Perubahan tersimpan: ${value}`);
  };
  saveButton.addEventListener('click', save);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); save(); }
  });
  input.focus();
  input.select();
}

function showAllEmojiOverlay() {
  const previousOverflow = document.body.style.overflow;
  const overlay = document.createElement('div');
  overlay.className = 'confirm-overlay emoji-all-overlay';
  const dialog = document.createElement('div');
  dialog.className = 'confirm-dialog emoji-all-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Semua emoji reaksi');
  const title = document.createElement('h3');
  title.className = 'confirm-title';
  title.textContent = 'Semua emoji reaksi';
  const summary = document.createElement('p');
  summary.className = 'emoji-all-summary';
  const list = document.createElement('div');
  list.className = 'emoji-all-list';
  // Isi overlay digambar ulang dari pengaturan terkini tiap ada yang
  // dihapus, jadi nomor gabung, penghitung, dan grid tab selalu sinkron.
  const renderList = () => {
    const settings = readStorySettings();
    const selected = new Set(settings.emojiPool);
    const singles = settings.emojiOptions.filter((emoji) => !isGabungEmoji(emoji));
    const gabung = settings.emojiOptions.filter((emoji) => isGabungEmoji(emoji));
    summary.textContent = `Total: ${settings.emojiOptions.length} entri · Single ${singles.length} · Gabung ${gabung.length} · Mode: ${EMOJI_MODE_LABELS[normalizeEmojiMode(settings.emojiMode)]}`;
    list.replaceChildren();
    const group = (label, entries, format, kind) => {
      const heading = document.createElement('p');
      heading.className = 'emoji-all-heading';
      heading.textContent = `${label} (${entries.length})`;
      list.append(heading);
      const row = document.createElement('p');
      row.className = kind === 'gabung' ? 'emoji-all-row emoji-all-row-gabung' : 'emoji-all-row';
      if (!entries.length) {
        row.textContent = 'Belum ada.';
      } else {
        entries.forEach((emoji, index) => {
          const entry = document.createElement('span');
          const dipakai = selected.has(emoji) && emojiModeAllows(emoji, settings.emojiMode);
          const entryKind = kind === 'gabung' ? ' emoji-all-entry-gabung' : '';
          entry.className = dipakai ? `emoji-all-entry${entryKind}` : `emoji-all-entry${entryKind} is-off`;
          const labelSpan = document.createElement('span');
          labelSpan.className = 'emoji-all-entry-label';
          labelSpan.textContent = format(emoji, index);
          if (!dipakai) labelSpan.title = selected.has(emoji) ? 'Tidak dipakai pada mode emoji ini' : 'Nonaktif';
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'emoji-all-remove';
          remove.dataset.removeEmoji = emoji;
          remove.textContent = '×';
          remove.setAttribute('aria-label', `Hapus ${emoji} dari akun ini`);
          entry.append(labelSpan, remove);
          row.append(entry);
        });
      }
      list.append(row);
    };
    group('Single', singles, (emoji) => emoji, 'single');
    group('Gabung', gabung, (emoji, index) => `${index + 1}:[${emoji}]`, 'gabung');
  };
  renderList();
  list.addEventListener('click', (event) => {
    const remove = event.target.closest('.emoji-all-remove');
    if (!remove) return;
    const emoji = remove.dataset.removeEmoji;
    const settings = readStorySettings();
    settings.emojiOptions = settings.emojiOptions.filter((item) => item !== emoji);
    settings.emojiPool = settings.emojiPool.filter((item) => item !== emoji);
    if (!settings.emojiPool.length) document.querySelector('#story-reaction-enabled').checked = false;
    renderEmojiPool(settings.emojiOptions, settings.emojiPool);
    syncStoryEmojiNotice();
    // Sama seperti hapus dari grid: tersimpan ke akun dan toast bawah
    // muncul sesudah PUT sukses; overlay tetap terbuka.
    scheduleStorySettingsSave(emojiRemovedToast(emoji));
    renderList();
  });
  const note = document.createElement('p');
  note.className = 'emoji-all-note';
  note.textContent = 'Emoji yang redup tidak dipakai reaksi — entri nonaktif atau kategori yang tidak aktif pada mode emoji ini. Ketuk × untuk menghapus entri.';
  const actions = document.createElement('div');
  actions.className = 'confirm-actions';
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'button-primary';
  closeButton.textContent = 'Tutup';
  actions.append(closeButton);
  dialog.append(title, summary, list, note, actions);
  overlay.append(dialog);
  document.body.append(overlay);
  document.body.style.overflow = 'hidden';
  const close = () => {
    document.removeEventListener('keydown', onKeyDown, true);
    overlay.remove();
    document.body.style.overflow = previousOverflow;
  };
  const onKeyDown = (event) => { if (event.key === 'Escape') close(); };
  document.addEventListener('keydown', onKeyDown, true);
  overlay.addEventListener('click', (event) => { if (event.target === overlay) close(); });
  closeButton.addEventListener('click', close);
  closeButton.focus();
}
document.querySelector('#story-emoji-view-all').addEventListener('click', showAllEmojiOverlay);

// Ganti mode emoji berlaku realtime: tampilan + peringatan langsung
// berubah, tersimpan ke akun, dan worker membaca mode dari store tiap
// event story — story berikutnya langsung memakai pool mode baru.
document.querySelectorAll('[data-emoji-mode]').forEach((button) => {
  button.addEventListener('click', () => {
    const nextMode = normalizeEmojiMode(button.dataset.emojiMode);
    if (nextMode === selectedEmojiMode) return;
    selectedEmojiMode = nextMode;
    const settings = readStorySettings();
    syncEmojiModeUi(settings.emojiOptions, new Set(settings.emojiPool));
    scheduleStorySettingsSave(`Mode emoji ${EMOJI_MODE_LABELS[nextMode]} tersimpan ke akun ini.`);
  });
});

async function addStoryEmojiEntries(input, sourceTab) {
  // Kolom tambah Single: emoji saja tapi boleh banyak sekaligus
  // (☀️⭐⚡ = 3 Single). Teks ditolak dengan notifikasi akurat.
  // Kolom Gabung: parser bot (teks/emoji/gabungan, koma multi-entri).
  const single = sourceTab === 'single' ? parseSingleEmojiInput(input.value) : null;
  const parsed = single ? { entries: single.entries, invalid: [], duplicateEntries: single.duplicateEntries } : parseEmojiInput(input.value);
  const { entries, invalid } = parsed;
  const rejectedText = single ? single.rejected : [];
  const rejectedLabel = rejectedText.join(' ');
  const rejectedShown = rejectedLabel.length > 60 ? `${rejectedLabel.slice(0, 57)}…` : rejectedLabel;
  if (sourceTab === 'single' && !entries.length) {
    if (rejectedText.length) {
      setControlFeedback('story-settings-feedback', 'error', 'Emoji Single hanya emoji', `Teks “${rejectedShown}” tidak ditambahkan. Kolom Single hanya untuk emoji — teks atau gabungan masuknya ke tab Gabung${gabungTabHintSuffix()}.`);
      showToast(`Teks “${rejectedShown}” ditolak. Kolom Single hanya untuk emoji; teks masuknya ke tab Gabung${gabungTabHintSuffix()}.`);
    } else {
      setControlFeedback('story-settings-feedback', 'error', 'Belum ada emoji', 'Tempel emoji di kolom Single — boleh banyak sekaligus, mis. ☀️⭐⚡ atau pisahkan dengan koma/baris baru.');
      showToast('Tempel emoji dulu di kolom Single — boleh banyak sekaligus.');
    }
    input.focus();
    return;
  }
  if (!entries.length) {
    setControlFeedback('story-settings-feedback', 'error', 'Tidak ada entri yang valid', 'Isi bisa emoji, teks, atau gabungan keduanya (mis. UANG MELEMAH 🐚). Pisahkan antar-entri dengan koma atau baris baru.');
    input.focus();
    return;
  }
  const settings = readStorySettings();
  const newEntries = entries.filter((entry) => !settings.emojiOptions.includes(entry));
  // Tidak boleh duplikat: entri yang sudah ada di daftar maupun yang
  // berulang di dalam satu tempelan ditolak dan disebut namanya di
  // notifikasi (perbandingan string persis sesudah trim, seperti bot).
  const duplicateNames = [...new Set([
    ...entries.filter((entry) => settings.emojiOptions.includes(entry)),
    ...parsed.duplicateEntries,
  ])];
  const duplicateLabel = duplicateNames.join(', ');
  const duplicateShown = duplicateLabel.length > 60 ? `${duplicateLabel.slice(0, 57)}…` : duplicateLabel;
  if (!newEntries.length) {
    if (rejectedText.length) {
      setControlFeedback('story-settings-feedback', 'error', 'Tidak ada yang ditambahkan', `“${duplicateShown}” sudah ada di daftarmu, tidak ditambahkan lagi. Teks “${rejectedShown}” ditolak — kolom Single hanya untuk emoji, teks masuknya ke tab Gabung${gabungTabHintSuffix()}.`);
      showToast(`“${duplicateShown}” sudah ada, tidak ditambahkan lagi. Teks “${rejectedShown}” ditolak — teks masuknya ke tab Gabung${gabungTabHintSuffix()}.`);
    } else {
      setControlFeedback('story-settings-feedback', 'error', 'Sudah ada, tidak ditambahkan lagi', `“${duplicateShown}” sudah ada di daftarmu. Entri duplikat tidak boleh ditambah lagi.`);
      showToast(`“${duplicateShown}” sudah ada di daftarmu, tidak ditambahkan lagi.`);
    }
    input.select();
    return;
  }
  const singleNow = settings.emojiOptions.filter((entry) => !isGabungEmoji(entry)).length;
  const gabungNow = settings.emojiOptions.length - singleNow;
  const newSingles = newEntries.filter((entry) => !isGabungEmoji(entry)).length;
  const newGabung = newEntries.length - newSingles;
  if (singleNow + newSingles > 30) {
    setControlFeedback('story-settings-feedback', 'error', 'Batas emoji single tercapai', 'Satu akun dapat menyimpan maksimal 30 emoji single.');
    return;
  }
  if (gabungNow + newGabung > 30) {
    setControlFeedback('story-settings-feedback', 'error', 'Batas emoji gabung tercapai', 'Satu akun dapat menyimpan maksimal 30 emoji gabung.');
    return;
  }
  settings.emojiOptions.push(...newEntries);
  settings.emojiPool.push(...newEntries);
  renderEmojiPool(settings.emojiOptions, settings.emojiPool);
  syncStoryEmojiNotice();
  // Teks yang ditolak tetap di kolom Single supaya tidak hilang dan bisa
  // dipindah ke tab Gabung; emoji yang sah sudah ditambahkan.
  input.value = rejectedText.length ? rejectedLabel : '';
  scheduleStorySettingsSave();
  const notes = [];
  if (sourceTab === 'gabung' && newSingles) notes.push(`${newSingles} entri satu grapheme masuk kategori Single`);
  if (duplicateNames.length) notes.push(`duplikat “${duplicateShown}” ditolak, tidak ditambahkan lagi`);
  if (invalid.length) notes.push(`${invalid.length} entri tidak valid dilewati`);
  if (rejectedText.length) {
    showToast(`${newEntries.length} emoji ditambahkan. Teks “${rejectedShown}” ditolak — teks masuknya ke tab Gabung${gabungTabHintSuffix()} dan tetap di kolom.${notes.length ? ` ${notes.join('; ')}.` : ''}`);
  } else if (notes.length) {
    showToast(`${newEntries.length} entri ditambahkan; ${notes.join('; ')}.`);
  }
}

async function addStoryEmoji() {
  await addStoryEmojiEntries(document.querySelector('#story-emoji-input'), 'single');
}

async function addStoryGabungEmoji() {
  await addStoryEmojiEntries(document.querySelector('#story-emoji-gabung-input'), 'gabung');
}

document.querySelector('#story-emoji-add').addEventListener('click', () => { void addStoryEmoji(); });
document.querySelector('#story-emoji-input').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void addStoryEmoji(); }
});
document.querySelector('#story-emoji-gabung-add').addEventListener('click', () => { void addStoryGabungEmoji(); });
document.querySelector('#story-emoji-gabung-input').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void addStoryGabungEmoji(); }
});
document.querySelector('#story-delay-min').addEventListener('change', scheduleStorySettingsSave);
document.querySelector('#story-delay-max').addEventListener('change', scheduleStorySettingsSave);
document.querySelector('#story-reaction-enabled').addEventListener('change', () => {
  if (document.querySelector('#story-reaction-enabled').checked && selectedMode !== 'readonly_readsw') {
    setControlFeedback('story-settings-feedback', 'info', 'Mengaktifkan mode ReadSW', 'Reaksi hanya tersedia di Read Only + ReadSW; mode akan dipilih dan disimpan otomatis.');
    document.querySelector('.select-plan[data-plan="readonly_readsw"]')?.click();
    return;
  }
  syncStoryEmojiNotice();
  scheduleStorySettingsSave();
});
document.querySelector('#save-story-settings').addEventListener('click', () => { void saveStoryPreferences(); });

document.querySelector('#copy-pairing-code').addEventListener('click', async () => {
  const code = document.querySelector('#pairing-code').textContent;
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
    showToast('Kode disalin. Jangan bagikan kepada siapa pun.');
  } catch {
    showToast('Pilih kode di panel lalu salin secara manual.');
  }
});

document.addEventListener('click', async (event) => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'show-register') return setAuthMode('register');
  if (action === 'show-login') return setAuthMode('login');
  if (action === 'show-forgot') return showForgotForm();
  if (action === 'logout') {
    const logoutButton = event.target.closest('[data-action="logout"]');
    if (logoutButton?.disabled) return;
    setLogoutLoading(logoutButton, true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      // Jangan menahan tampilan selama animasi 3 detik; mobile sering dianggap
      // macet karena tombol tetap menampilkan "Keluar…" selama menunggu itu.
      await api('/api/auth/logout', { method: 'POST', body: '{}', signal: controller.signal });
    } catch { /* cookie is cleared when possible */ }
    finally {
      clearTimeout(timeout);
      setLogoutLoading(logoutButton, false);
      setMenu(false);
      // Kembali ke tampilan awal (pemilih akun saja, formulir tersembunyi).
      loginFormRevealedByUser = false;
      showAuth();
    }
    return;
  }
  if (action === 'profile') {
    setWorkspacePage('profile');
    return;
  }
  // Kartu mode adalah switch card: HANYA saklarnya yang mengganti mode
  // (data-plan hanya ada di tombol saklar). Ketuk di bagian kartu lain
  // tidak mengubah mode supaya tidak ada mode yang berubah tidak sengaja.
  const mode = event.target.closest('[data-plan]')?.dataset.plan;
  if (mode) {
    if (!currentUser) return showAuth();
    if (isBotLockedForMember()) { showBotLinkNotice(); return; }
    // PUT mode sedang berjalan (saklar dinonaktifkan): abaikan ketukan saklar
    // supaya tidak ada dua PUT mode yang sama dalam satu waktu.
    if (document.querySelector('.select-plan:disabled')) return;
    clearTimeout(storySaveTimer);
    storySaveRevision += 1;
    const userId = currentUser.id;
    const previousMode = selectedMode;
    const previousStorySettings = readStorySettings();
    // Mengetuk saklar mode yang sedang aktif mematikan mode itu (tidak ada
    // mode), bukan memilihnya ulang — jadi ReadSW + reaksi bisa dimatikan.
    const turningOff = mode === selectedMode;
    const nextMode = turningOff ? null : mode;
    const storySettings = { ...previousStorySettings, autoReaction: nextMode === 'readonly_readsw' };
    applyStorySettings(storySettings, nextMode);
    const buttons = [...document.querySelectorAll('.select-plan')];
    buttons.forEach((button) => { button.disabled = true; });
    try {
      const result = await api('/api/bot', {
        method: 'PUT',
        body: JSON.stringify({ mode: nextMode, online24: document.querySelector('[data-online-addon]')?.classList.contains('selected') === true, label: `${currentUser.displayName || currentUser.username} bot`, storySettings }),
      });
      if (currentUser?.id !== userId) return;
      applyBot(result.bot);
      if (result.pairing) renderPairingState(result.pairing);
      let workerStarted = false;
      if (!turningOff && mode !== 'online24' && result.pairing?.status === 'linked') {
        try {
          const started = await api('/api/bot/start', { method: 'POST', body: '{}' });
          workerStarted = started.pairing?.workerStatus === 'running';
          renderPairingState(started.pairing);
        } catch (startError) {
          setControlFeedback('bot-feedback', 'info', 'Mode aktif', `Mode ${modeNames[mode]} sudah aktif, tetapi bot belum menyala: ${startError.message}`);
        }
      }
      showToast(turningOff ? `${modeNames[mode]} dimatikan; tidak ada mode yang aktif.` : workerStarted ? `${modeNames[mode]} aktif; bot langsung berjalan.` : mode === 'online24' ? 'Online 24 Jam aktif; runner 24/7 membutuhkan host persisten.' : `${modeNames[mode]} aktif.`);
    } catch (error) {
      applyStorySettings(previousStorySettings, previousMode);
      if (error.status === 401) showAuth();
      else showToast(error.message);
    } finally {
      buttons.forEach((button) => { button.disabled = false; });
    }
  }
  const onlineToggle = event.target.closest('[data-online24-toggle]');
  if (onlineToggle) {
    if (!currentUser) return showAuth();
    if (isBotLockedForMember()) { showBotLinkNotice(); return; }
    const userId = currentUser.id;
    const enabled = !document.querySelector('[data-online-addon]')?.classList.contains('selected');
    onlineToggle.disabled = true;
    try {
      const result = await api('/api/bot', {
        method: 'PUT',
        body: JSON.stringify({
          mode: selectedMode,
          online24: enabled,
          label: `${currentUser.displayName || currentUser.username} bot`,
          storySettings: readStorySettings(),
        }),
      });
      if (currentUser?.id !== userId) return;
      applyBot(result.bot);
      if (result.pairing) renderPairingState(result.pairing);
      showToast(enabled ? 'Online 24 Jam aktif bersama mode story.' : 'Online 24 Jam dimatikan; mode story tetap aktif.');
    } catch (error) {
      if (error.status === 401) showAuth();
      else showToast(error.message);
    } finally {
      onlineToggle.disabled = false;
    }
  }
});

function setAvatarFeedback(message, kind = '') {
  const feedback = document.querySelector('#avatar-feedback');
  feedback.textContent = message;
  feedback.dataset.kind = kind;
}

document.querySelectorAll('[data-avatar-preset]').forEach((button) => {
  button.addEventListener('click', async () => {
    if (!currentUser) return showAuth();
    document.querySelectorAll('[data-avatar-preset]').forEach((item) => { item.disabled = true; });
    setAvatarFeedback('Menyimpan pilihan avatar…');
    try {
      const result = await api('/api/me', { method: 'PATCH', body: JSON.stringify({ avatar: button.dataset.avatarPreset }) });
      currentUser = result.user;
      applyAvatar(currentUser);
      setAvatarFeedback('Avatar tersimpan khusus untuk akun ini.', 'success');
    } catch (error) {
      if (error.status === 401) showAuth();
      else setAvatarFeedback(error.message, 'error');
    } finally {
      document.querySelectorAll('[data-avatar-preset]').forEach((item) => { item.disabled = false; });
    }
  });
});
document.querySelector('#avatar-random')?.addEventListener('click', () => {
  const visible = [...document.querySelectorAll('[data-avatar-preset]')].filter((button) => !button.hidden && !button.disabled);
  if (!visible.length) return;
  visible[Math.floor(Math.random() * visible.length)].click();
});
document.querySelector('#avatar-clear')?.addEventListener('click', async () => {
  if (!currentUser) return showAuth();
  if (currentUser.avatar === 'none') return;
  document.querySelectorAll('[data-avatar-preset]').forEach((item) => { item.disabled = true; });
  setAvatarFeedback('Mengosongkan avatar…');
  try {
    const result = await api('/api/me', { method: 'PATCH', body: JSON.stringify({ avatar: 'none' }) });
    currentUser = result.user;
    applyAvatar(currentUser);
    setAvatarFeedback('Avatar dikosongkan. Foto profilmu kini kosong seperti Facebook.', 'success');
  } catch (error) {
    if (error.status === 401) showAuth();
    else setAvatarFeedback(error.message, 'error');
  } finally {
    document.querySelectorAll('[data-avatar-preset]').forEach((item) => { item.disabled = false; });
  }
});

const MAX_AVATAR_SOURCE_BYTES = 8 * 1024 * 1024;
const MAX_AVATAR_UPLOAD_BYTES = 100 * 1024;
const MAX_AVATAR_GIF_BYTES = 1 * 1024 * 1024;
const AVATAR_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/avif']);

// Jenis file avatar dari isi aslinya (magic bytes), bukan dari nama atau
// klaim browser — file .png yang diganti nama jadi .gif tetap ketahuan.
async function detectAvatarFileType(file) {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = (from, length) => String.fromCharCode(...head.slice(from, from + length));
  if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return 'image/gif';
  if (head[0] === 0x89 && ascii(1, 3) === 'PNG') return 'image/png';
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  if (ascii(4, 4) === 'ftyp' && ascii(8, 4) === 'avif') return 'image/avif';
  return null;
}

// Unggah avatar dipisah: Unggah Image (gambar diam, dikompres ke webp/jpeg
// maks 100 KB seperti sebelumnya) dan Unggah GIF (file GIF asli maks 1 MB,
// animasinya tetap bergerak). Salah tombol = notifikasi lucu di tengah layar.
async function handleAvatarUpload(file, kind) {
  if (!file) return;
  const type = await detectAvatarFileType(file);
  if (kind === 'gif' && type !== 'image/gif') {
    showNoticeOverlay({
      title: 'Eh, itu bukan GIF!',
      text: 'Itu gambar diam, bukan GIF — GIF itu yang bergerak-gerak. Pakai tombol Unggah Image buat gambar diam ya, yang ini khusus buat GIF yang joget-joget.',
      icon: '!',
      addLabel: null,
    });
    setAvatarFeedback('Itu gambar diam, bukan GIF. Pakai tombol Unggah Image.', 'error');
    return;
  }
  if (kind === 'image' && type === 'image/gif') {
    showNoticeOverlay({
      title: 'Eh, itu GIF!',
      text: 'Itu GIF bergerak, bukan gambar diam. Jangan dipaksa diam — kasihan, dia maunya joget. Pakai tombol Unggah GIF ya biar animasinya tetap hidup.',
      icon: '!',
      addLabel: null,
    });
    setAvatarFeedback('Itu GIF bergerak. Pakai tombol Unggah GIF.', 'error');
    return;
  }
  if (!type || (kind === 'image' && !AVATAR_IMAGE_MIMES.has(type))) {
    setAvatarFeedback('Format belum didukung. Pilih gambar PNG, JPG, WebP, atau AVIF.', 'error');
    return;
  }
  if (kind === 'gif') {
    if (file.size > MAX_AVATAR_GIF_BYTES) {
      showNoticeOverlay({
        title: 'GIF-nya kegedean!',
        text: `GIF maksimal 1 MB ya — yang ini ${(file.size / 1024 / 1024).toFixed(2)} MB. Coba GIF lain yang lebih ringan atau dikompres dulu.`,
        icon: '!',
        addLabel: null,
      });
      setAvatarFeedback('GIF maksimal 1 MB.', 'error');
      return;
    }
    setAvatarFeedback('Mengunggah GIF…');
    try {
      const result = await api('/api/me/avatar', { method: 'POST', body: file, headers: { 'Content-Type': 'image/gif' } });
      currentUser = result.user;
      applyAvatar(currentUser);
      setAvatarFeedback('GIF berhasil diunggah dan animasinya tetap bergerak.', 'success');
    } catch (error) {
      if (error.status === 401) showAuth();
      else setAvatarFeedback(error.message || 'GIF belum bisa diunggah. Coba GIF lain di bawah 1 MB.', 'error');
    }
    return;
  }
  if (file.size > MAX_AVATAR_SOURCE_BYTES) {
    setAvatarFeedback('Ukuran file sumber maksimal 8 MB. Gambar akan dipotong dan dikompres otomatis.', 'error');
    return;
  }
  let objectUrl;
  try {
    setAvatarFeedback('Memproses dan mengompres gambar…');
    objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.src = objectUrl;
    try {
      await image.decode();
    } catch {
      throw new Error('Gambar tidak bisa dibaca di browser ini. Simpan ulang sebagai PNG atau JPG lalu coba lagi.');
    }
    if (image.naturalWidth > 8192 || image.naturalHeight > 8192) throw new Error('Dimensi gambar maksimal 8192 × 8192 piksel.');
    const encoded = await encodeAvatarCanvas(image);
    const result = await api('/api/me/avatar', { method: 'POST', body: encoded, headers: { 'Content-Type': encoded.type } });
    currentUser = result.user;
    applyAvatar(currentUser);
    setAvatarFeedback('Avatar berhasil diunggah dan kini terlihat oleh semua akun yang login.', 'success');
  } catch (error) {
    if (error.status === 401) showAuth();
    else setAvatarFeedback(error.message || 'Avatar belum bisa diproses. Coba PNG, JPG, WebP, atau AVIF.', 'error');
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
document.querySelector('#avatar-upload-image')?.addEventListener('change', (event) => {
  const input = event.currentTarget;
  const file = input.files?.[0];
  input.value = '';
  void handleAvatarUpload(file, 'image');
});
document.querySelector('#avatar-upload-gif')?.addEventListener('change', (event) => {
  const input = event.currentTarget;
  const file = input.files?.[0];
  input.value = '';
  void handleAvatarUpload(file, 'gif');
});
document.querySelector('#save-profile').addEventListener('click', async () => {
  const button = document.querySelector('#save-profile');
  const displayName = document.querySelector('#profile-name').value.trim();
  button.disabled = true;
  try {
    const result = await api('/api/me', { method: 'PATCH', body: JSON.stringify({ displayName }) });
    await showDashboard(result.user);
    showToast('Profil berhasil disimpan.');
  } catch (error) {
    if (error.status === 401) showAuth();
    else showToast(error.message);
  } finally {
    button.disabled = false;
  }
});

document.querySelectorAll('.nav-item[href^="#"]').forEach((item) => {
  item.addEventListener('click', (event) => {
    // Menu Backup yang terkunci (member) tidak bisa dibuka: tampilkan notifikasi di tengah layar.
    if (item.id === 'backup-nav' && item.classList.contains('nav-item-locked')) {
      event.preventDefault();
      showLockedNotice('Backup');
      return;
    }
    // Menu Kontrol Bot yang terkunci (member) tidak bisa dibuka: tampilkan notifikasi di tengah layar.
    if (item.id === 'botcontrol-nav' && item.classList.contains('nav-item-locked')) {
      event.preventDefault();
      showLockedNotice('Kontrol Bot');
      return;
    }
    // Menu Data Akun yang terkunci (member) tidak bisa dibuka: tampilkan notifikasi di tengah layar.
    if (item.id === 'data-akun-nav' && item.classList.contains('nav-item-locked')) {
      event.preventDefault();
      showLockedNotice('Data Akun');
      return;
    }
    const target = document.querySelector(item.getAttribute('href'));
    // Jangan tolak klik karena section target masih ber-class `hidden`:
    // section memang berawal `hidden` di HTML dan hanya dibuka renderLinkGate
    // atau setWorkspacePage — tab dengan app.js lama yang ter-cache di bawah
    // slug baru tidak pernah membuka section itu, sehingga klik hanya mengganti
    // URL jadi #halaman tanpa pindah halaman. Guard di dalam setWorkspacePage
    // (nav tersembunyi, judul halaman, peran admin) sudah cukup menjaga
    // halaman yang memang terkunci/tersembunyi.
    if (!target) return;
    event.preventDefault();
    setWorkspacePage(target.id);
  });
});

// Tautan drawer di luar daftar menu (kartu dukungan + footer DMCA/Ketentuan):
// membuka halaman workspace yang sama seperti menu, tanpa jadi item menu.
document.querySelectorAll('[data-workspace-link]').forEach((link) => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    setWorkspacePage(link.dataset.workspaceLink);
  });
});

// Info Update: daftar pembaruan dibaca dari info-updates.json agar entri baru langsung tampil tanpa ubah halaman.
let infoUpdateRefreshTimer = null;
function stopInfoUpdateAutoRefresh() {
  if (infoUpdateRefreshTimer) window.clearInterval(infoUpdateRefreshTimer);
  infoUpdateRefreshTimer = null;
}
let workspaceServerRefreshTimer = null;
function stopWorkspaceServerAutoRefresh() {
  if (workspaceServerRefreshTimer) window.clearInterval(workspaceServerRefreshTimer);
  workspaceServerRefreshTimer = null;
}
// Info Update ala MyAnimeList: tiap entri kartu poster + judul + meta + tag, teks deskripsi di kotak scroll manual (bukan auto-scroll).
// Kategori akurat: Fitur baru (hal baru yang belum ada), Perubahan (yang sudah ada berubah perilaku/tampilannya), Perbaikan (bug dibetulkan), Bug (bug yang ditemukan/dibetulkan), Fitur Error (fitur yang error/tidak jalan), Fitur dihapus (yang dicabut), Tampilan (hanya tampilan).
const INFO_UPDATE_TAG_LABELS = { 'fitur-baru': 'Fitur baru', 'fitur-bot': 'Fitur Bot', perubahan: 'Perubahan', perbaikan: 'Perbaikan', bug: 'Bug', 'fitur-error': 'Fitur Error', 'fitur-dihapus': 'Fitur dihapus', tampilan: 'Tampilan' };
const INFO_UPDATE_TAG_ICONS = {
  'fitur-baru': '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3l1.9 5.4 5.6 1.6-5.6 1.9L12 17.5l-1.9-5.6-5.6-1.9 5.6-1.6z"/></svg>',
  'fitur-bot': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/></svg>',
  perubahan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.6-6.3"/><path d="M21 3v6h-6"/></svg>',
  perbaikan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/></svg>',
  bug: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="7" width="8" height="12" rx="4"/><path d="M12 7V4M8.5 4.5 10 7M15.5 4.5 14 7M8 11H3M8 15H3M21 11h-5M21 15h-5M9 19l-2 2M15 19l2 2"/></svg>',
  'fitur-error': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3z"/><path d="M12 10v4.5M12 17.5v.5"/></svg>',
  'fitur-dihapus': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>',
  tampilan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>',
};
function createInfoUpdateItem(update) {
  const item = document.createElement('li');
  item.className = 'info-update-item';
  const rawTag = (update.tag || 'Pembaruan').trim() || 'Pembaruan';
  const tagSlug = rawTag.toLowerCase().replace(/\s+/g, '-');
  const tag = INFO_UPDATE_TAG_LABELS[tagSlug] || rawTag;
  item.dataset.tag = tagSlug;
  const poster = document.createElement('div');
  poster.className = 'info-update-poster';
  const mark = document.createElement('span');
  mark.className = 'info-update-poster-mark';
  mark.innerHTML = INFO_UPDATE_TAG_ICONS[tagSlug] || INFO_UPDATE_TAG_ICONS['fitur-baru'];
  mark.setAttribute('aria-hidden', 'true');
  poster.append(mark);
  const body = document.createElement('div');
  body.className = 'info-update-body';
  const title = document.createElement('h4');
  title.textContent = update.title || '';
  const meta = document.createElement('p');
  meta.className = 'info-update-meta';
  const metaDay = document.createElement('span');
  metaDay.className = 'info-update-meta-day';
  metaDay.textContent = update.day || '';
  const metaTime = document.createElement('span');
  metaTime.className = 'info-update-meta-time';
  metaTime.textContent = update.time || '';
  meta.append(metaDay, metaTime);
  const tagEl = document.createElement('span');
  tagEl.className = 'info-update-tag';
  tagEl.textContent = tag;
  const desc = document.createElement('div');
  desc.className = 'info-update-desc';
  const description = document.createElement('p');
  description.textContent = update.description || '';
  desc.append(description);
  const footer = document.createElement('div');
  footer.className = 'info-update-footer';
  const footerTag = document.createElement('span');
  footerTag.className = 'info-update-footer-tag';
  footerTag.textContent = tag;
  const footerTime = document.createElement('span');
  footerTime.className = 'info-update-footer-time';
  footerTime.textContent = update.time || '';
  footer.append(footerTag, footerTime);
  body.append(title, meta, tagEl, desc, footer);
  item.append(poster, body);
  return item;
}

async function loadInfoUpdates({ markSeenOnView = false } = {}) {
  const list = document.querySelector('#infoupdate .info-update-list');
  if (!list) return;
  try {
    const response = await fetch('/info-updates.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const updates = Array.isArray(data?.updates) ? data.updates : [];
    if (!updates.length) throw new Error('empty');
    list.innerHTML = '';
    updates.forEach((update) => list.append(createInfoUpdateItem(update)));
    // Badge hilang realtime saat halaman Pembaruan dibuka dan dilihat
    // (navigasi): entri terbaru yang sudah tampil di depan pengguna
    // dianggap dibaca. Refresh latar 60 detik TIDAK menandai dibaca —
    // kalau tidak, entri baru bisa tertandai sebelum modal notifnya sempat
    // muncul. "Tandai sudah dibaca" dan "Tutup semua" tetap berfungsi.
    if (markSeenOnView && document.visibilityState === 'visible' && activeWorkspacePage === 'infoupdate') {
      await markInfoUpdatesSeen(updates);
      void refreshInfoUpdateBadge(updates);
    }
  } catch { /* Biarkan daftar statis di halaman bila file belum bisa dibaca. */ }
  updateInfoUpdateFilterCounts();
  applyInfoUpdateFilter({ resetPage: false });
}

// Filter + pencarian Info Update ala Log Bot: pil kategori berangka dan kotak pencarian di atas daftar, dengan hitungan yang dihitung ulang dari data yang sedang tampil setiap kali daftar me-refresh (60 detik) dan filter yang sedang aktif tetap dipertahankan.
let infoUpdateFilter = 'all';
let infoUpdateQuery = '';
function infoUpdateFilterCounts() {
  const counts = { all: 0, 'fitur-baru': 0, 'fitur-bot': 0, perubahan: 0, perbaikan: 0, bug: 0, 'fitur-error': 0, 'fitur-dihapus': 0, tampilan: 0 };
  document.querySelectorAll('#infoupdate .info-update-item').forEach((item) => {
    const tag = item.dataset.tag || '';
    counts.all += 1;
    if (Object.hasOwn(counts, tag)) counts[tag] += 1;
  });
  return counts;
}
function updateInfoUpdateFilterCounts() {
  const counts = infoUpdateFilterCounts();
  document.querySelectorAll('[data-info-update-filters] [data-filter-count]').forEach((countEl) => {
    const key = countEl.dataset.filterCount;
    if (Object.hasOwn(counts, key)) countEl.textContent = String(counts[key]);
  });
}
function infoUpdateItemMatches(item) {
  if (infoUpdateFilter !== 'all' && (item.dataset.tag || '') !== infoUpdateFilter) return false;
  if (!infoUpdateQuery) return true;
  const haystack = `${item.querySelector('h4')?.textContent || ''} ${item.querySelector('.info-update-desc')?.textContent || ''} ${item.querySelector('.info-update-tag')?.textContent || ''}`.toLowerCase();
  return haystack.includes(infoUpdateQuery);
}
function applyInfoUpdateFilter({ resetPage = true } = {}) {
  const items = [...document.querySelectorAll('#infoupdate .info-update-item')];
  let visible = 0;
  items.forEach((item) => {
    const match = infoUpdateItemMatches(item);
    item.classList.toggle('is-filtered-out', !match);
    if (match) visible += 1;
  });
  document.querySelector('#info-update-empty')?.toggleAttribute('hidden', visible > 0);
  if (resetPage) infoUpdatePage = 1;
  renderInfoUpdatePagination();
}
document.querySelector('#info-update-search')?.addEventListener('input', (event) => {
  infoUpdateQuery = String(event.target.value || '').trim().toLowerCase();
  applyInfoUpdateFilter();
});
document.querySelector('[data-info-update-filters]')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-info-filter]');
  if (!button) return;
  infoUpdateFilter = button.dataset.infoFilter;
  document.querySelectorAll('[data-info-update-filters] .filter-pill').forEach((pill) => {
    const active = pill === button;
    pill.classList.toggle('is-active', active);
    pill.setAttribute('aria-pressed', String(active));
  });
  applyInfoUpdateFilter();
});

// Badge Info Update: angka update belum dibaca di menu samping. Penanda terakhir dibaca disimpan per akun di server, dihitung dari entri terbaru yang sudah dilihat.
function countUnreadInfoUpdates(updates, seen) {
  if (!Array.isArray(updates) || !updates.length) return 0;
  if (!seen || !seen.day || !seen.time || !seen.title) return updates.length;
  let unread = 0;
  for (const update of updates) {
    if (update.day === seen.day && update.time === seen.time && update.title === seen.title) {
      // Isi entri diamandemen sesudah dibaca (hash beda): hitung sekali.
      if (seen.hash && infoUpdateContentHash(update) !== seen.hash) unread += 1;
      break;
    }
    unread += 1;
    // Entri yang diamandemen (hari dan judul sama, jam berubah) adalah entri
    // yang sudah dibaca itu sendiri: hitung sekali sebagai belum dibaca, lalu
    // berhenti — entri di bawahnya sudah dibaca semua. Tanpa ini, penanda
    // lama jadi yatim dan seluruh daftar terhitung belum dibaca.
    if (update.day === seen.day && update.title === seen.title) break;
  }
  return unread;
}

let infoUpdateUnreadCount = 0;
let memberNewCount = 0;
// Tanda seru di tombol garis tiga: muncul selama masih ada notifikasi
// yang belum dilihat di kategori mana pun — Info Update belum dibaca,
// akun baru di Member, pesan Obrolan belum dibaca, atau story Log Bot
// belum dibaca — hilang begitu semuanya sudah dilihat. Angkanya mengikuti
// badge yang sama, jadi tidak ada sumber hitungan baru.
function updateMenuToggleAlert() {
  const button = document.querySelector('#menu-toggle');
  if (!button) return;
  // Angka Log Bot hanya dihitung bila item menunya terlihat: tanpa sesi
  // WhatsApp tertaut item Log Bot tersembunyi, jadi angkanya tidak punya
  // sumber yang terlihat di menu dan tidak bisa dihapus (halamannya tak bisa
  // dibuka) — hamburger akan menampilkan alert "hantu" tanpa badge di item
  // mana pun. Angka tersimpannya tetap dijaga, supaya saat sesi tertaut lagi
  // dan itemnya tampil, badge-nya kembali benar.
  const logNavHidden = document.querySelector('.side-nav .nav-item[href="#activity"]')?.classList.contains('hidden');
  const logCount = logNavHidden ? 0 : privateLogUnreadStoryCount;
  const hasAlert = infoUpdateUnreadCount + memberNewCount + chatUnreadCount + chatRoomsOtherUnread + logCount > 0;
  button.classList.toggle('has-alert', hasAlert);
  button.setAttribute('aria-label', hasAlert ? 'Buka menu (ada notifikasi)' : 'Buka menu');
}

function renderInfoUpdateBadge(count) {
  infoUpdateUnreadCount = count > 0 ? count : 0;
  updateMenuToggleAlert();
  document.querySelector('#info-update-mark-read')?.classList.toggle('hidden', !(count > 0));
  const item = document.querySelector('.side-nav .nav-item[href="#infoupdate"]');
  if (!item) return;
  let badge = item.querySelector('.nav-badge');
  if (!count || count <= 0) {
    badge?.remove();
    return;
  }
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'nav-badge';
    item.append(badge);
  }
  badge.textContent = count > 99 ? '99+' : String(count);
  badge.setAttribute('aria-label', `${count} pembaruan belum dibaca`);
}

async function refreshInfoUpdateBadge(prefetchedUpdates) {
  try {
    let updates = prefetchedUpdates;
    let updatesResponse = null;
    let seenResponse = null;
    if (updates) {
      seenResponse = await fetch('/api/info-updates/seen', { credentials: 'same-origin' });
    } else {
      [updatesResponse, seenResponse] = await Promise.all([
        fetch('/info-updates.json', { cache: 'no-store' }),
        fetch('/api/info-updates/seen', { credentials: 'same-origin' }),
      ]);
      if (!updatesResponse.ok) return;
      const data = await updatesResponse.json();
      updates = Array.isArray(data?.updates) ? data.updates : [];
    }
    let seen = null;
    if (seenResponse?.ok) {
      const seenData = await seenResponse.json().catch(() => ({}));
      seen = seenData?.seen || null;
    }
    renderInfoUpdateBadge(countUnreadInfoUpdates(updates, seen));
  } catch { /* Badge gagal dimuat: biarkan menu tanpa angka. */ }
}

// Notifikasi realtime Info Update: tiap 15 detik panel memeriksa entri
// terbaru; kalau ada entri baru sejak terakhir diperiksa, muncul modal
// Pembaruan baru dan badge menu diperbarui — tanpa menunggu pengguna pindah
// halaman atau memuat ulang. Satu entri hanya diberitahukan sekali; entri
// yang sudah ada saat panel dibuka tidak memicu modal.
let lastNotifiedInfoUpdateMarker = null;
let infoUpdateNoticeTimer = null;
function infoUpdateContentHash(update) {
  if (!update) return '';
  if (typeof update.hash === 'string' && update.hash) return update.hash;
  const text = `${update.tag || ''}\n${update.description || ''}`;
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  return hash.toString(16);
}
function infoUpdateMarker(update) {
  return update?.day && update?.time && update?.title ? `${update.day}|${update.time}|${update.title}|${infoUpdateContentHash(update)}` : null;
}
// Slug build yang sedang dimuat tab ini (dari src app.js). Tab lama yang
// terbuka saat panel diperbarui membandingkan slug ini dengan slug live dari
// /api/health: bila beda, modal Pembaruan baru muncul realtime dan halaman
// dimuat ulang ke versi baru — tanpa menunggu pengguna refresh manual.
// Tanpa ini, entri yang diamandemen (judul/jam sama) atau slug baru sesudah
// modal pertama ditutup tidak pernah memicu notifikasi lagi dan tab terjebak
// tampilan lama.
const loadedPanelBuild = (() => {
  try {
    const src = document.querySelector('script[src*="/app.js?v="]')?.getAttribute('src') || '';
    return new URL(src, location.href).searchParams.get('v') || null;
  } catch { return null; }
})();
let infoUpdateNoticePendingBuild = null;
let infoUpdateNoticeDismissedBuild = null;
// Modal notifikasi Pembaruan baru: muncul realtime untuk semua akun saat ada
// entri Info Update baru, menampilkan semua update yang belum dibaca (bukan
// hanya yang terbaru) — jadi pengguna yang jarang membuka panel melihat
// tumpukan update-nya sekaligus, lengkap dengan ikon SVG sesuai kategori.
// "Tutup semua" menandai semua update sebagai dibaca; "Tutup" hanya menutup
// modal (badge tetap, tapi modal tidak muncul lagi untuk entri terbaru yang
// sama sampai ada update yang lebih baru).
let infoUpdateNoticeDismissedMarker = null;
let infoUpdateNoticeShownMarker = null;
let infoUpdateNoticeUnseen = [];
let infoUpdateNoticePreviousOverflow = '';
// Hitung mundur muat ulang otomatis 5 detik di modal Pembaruan baru —
// dikembalikan atas permintaan Wily (dulu ada, dihapus saat fix modal
// menempel karena auto-reload menandai tutup sebelum pengguna sempat
// melihatnya). Sekarang hitung mundur HANYA berjalan saat tab TERLIHAT
// (document.visibilityState === 'visible'): bila tab di latar/disembunyikan,
// hitung mundur jeda dan modal tetap tampil sampai pengguna kembali ke tab,
// lalu hitung mundur jalan lagi. Jadi modal tidak pernah hilang tanpa
// pengguna sempat melihatnya saat tab terlihat. Sesudah 5 detik terlihat,
// halaman dimuat ulang otomatis (penanda tutup disimpan dulu, seperti tombol
// "Muat ulang" manual) — dan karena penanda tutup itu, modal tidak muncul
// lagi untuk entri yang sama sesudah reload (tidak ada loop).
const INFO_UPDATE_NOTICE_AUTO_RELOAD_SECONDS = 5;
let infoUpdateNoticeAutoReloadRemaining = INFO_UPDATE_NOTICE_AUTO_RELOAD_SECONDS;
let infoUpdateNoticeAutoReloadInterval = null;
let infoUpdateNoticeInteractionPaused = false;
let infoUpdateNoticeInteractionTimer = null;
function pauseInfoUpdateNoticeForInteraction() {
  infoUpdateNoticeInteractionPaused = true;
  renderInfoUpdateNoticeTimer();
  clearTimeout(infoUpdateNoticeInteractionTimer);
  infoUpdateNoticeInteractionTimer = setTimeout(() => {
    infoUpdateNoticeInteractionPaused = false;
    renderInfoUpdateNoticeTimer();
  }, 4000);
}
function renderInfoUpdateNoticeTimer() {
  const text = document.querySelector('#info-update-notice-timer-text');
  const fill = document.querySelector('#info-update-notice-timer-fill');
  if (text) text.textContent = infoUpdateNoticeInteractionPaused
    ? 'Muat ulang otomatis dijeda — kamu sedang membaca. Tutup atau muat ulang manual bila siap.'
    : `Memuat ulang otomatis dalam ${Math.max(0, infoUpdateNoticeAutoReloadRemaining)} detik`;
  if (fill) fill.style.width = `${(infoUpdateNoticeAutoReloadRemaining / INFO_UPDATE_NOTICE_AUTO_RELOAD_SECONDS) * 100}%`;
}
function startInfoUpdateNoticeAutoReload() {
  stopInfoUpdateNoticeAutoReload();
  infoUpdateNoticeAutoReloadRemaining = INFO_UPDATE_NOTICE_AUTO_RELOAD_SECONDS;
  renderInfoUpdateNoticeTimer();
  infoUpdateNoticeAutoReloadInterval = window.setInterval(() => {
    if (document.visibilityState !== 'visible' || infoUpdateNoticeInteractionPaused) return;
    infoUpdateNoticeAutoReloadRemaining -= 1;
    renderInfoUpdateNoticeTimer();
    if (infoUpdateNoticeAutoReloadRemaining <= 0) {
      stopInfoUpdateNoticeAutoReload();
      void reloadAfterInfoUpdateNotice();
    }
  }, 1000);
}
function stopInfoUpdateNoticeAutoReload() {
  if (infoUpdateNoticeAutoReloadInterval) {
    window.clearInterval(infoUpdateNoticeAutoReloadInterval);
    infoUpdateNoticeAutoReloadInterval = null;
  }
}
// Muat ulang setelah notif Pembaruan (tombol "Muat ulang" di modal): simpan
// dulu penanda tutup supaya modal tidak muncul lagi untuk entri yang sama
// setelah halaman dimuat ulang.
async function reloadAfterInfoUpdateNotice() {
  // Penanda tutup disimpan dulu, tapi fetch yang menggantung (server sedang
  // restart) tidak boleh menahan muat ulang sampai hitung mundur 0 detik
  // dan modal tetap tampil: beri batas 1,5 detik lalu muat ulang juga.
  await Promise.race([
    markInfoUpdateNoticeDismissed(),
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ]);
  location.reload();
}
function unseenInfoUpdates(updates, seen) {
  const count = countUnreadInfoUpdates(updates, seen);
  return count > 0 ? updates.slice(0, count) : [];
}
function showInfoUpdateNoticeModal(unseen, { buildChanged = false } = {}) {
  const overlay = document.querySelector('#info-update-notice-overlay');
  const list = document.querySelector('#info-update-notice-list');
  const countEl = document.querySelector('#info-update-notice-count');
  if (!overlay || !list || !countEl || !Array.isArray(unseen) || !unseen.length) return;
  const marker = infoUpdateMarker(unseen[0]) + (buildChanged && infoUpdateNoticePendingBuild ? `|build:${infoUpdateNoticePendingBuild}` : '');
  if (!marker || marker === infoUpdateNoticeShownMarker) return;
  infoUpdateNoticeUnseen = unseen;
  infoUpdateNoticeShownMarker = marker;
  countEl.textContent = buildChanged
    ? 'Versi panel baru tersedia — halaman dimuat ulang supaya tampilanmu ikut terbaru.'
    : unseen.length === 1
      ? '1 pembaruan baru belum dibaca.'
      : `${unseen.length} pembaruan baru belum dibaca.`;
  list.replaceChildren();
  unseen.forEach((update) => list.append(createInfoUpdateItem(update)));
  // Kunci scroll halaman di belakang modal supaya scroll daftar tidak
  // merambat ke halaman (itu yang membuat scroll terasa berat). Simpan
  // overflow lama hanya saat modal baru dibuka — entri baru yang datang
  // saat modal sudah terbuka tidak boleh menimpa simpanan itu.
  if (overlay.classList.contains('hidden')) {
    infoUpdateNoticePreviousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  overlay.classList.remove('hidden');
  // Fokus awal jatuh ke tombol Tutup (bukan Muat ulang): Enter/Space tak
  // sengaja tidak boleh memuat ulang halaman — itu menyimpan penanda tutup
  // dan membuat modal hilang sebelum sempat dibaca.
  overlay.querySelector('[data-info-update-notice-close]')?.focus();
  // Hitung mundur 5 detik mulai jalan (hanya saat tab terlihat — lihat
  // startInfoUpdateNoticeAutoReload): sesudahnya halaman dimuat ulang otomatis.
  startInfoUpdateNoticeAutoReload();
}
function hideInfoUpdateNoticeModal() {
  stopInfoUpdateNoticeAutoReload();
  const overlay = document.querySelector('#info-update-notice-overlay');
  if (!overlay || overlay.classList.contains('hidden')) return;
  infoUpdateNoticeDismissedMarker = infoUpdateNoticeShownMarker;
  infoUpdateNoticeShownMarker = null;
  if (infoUpdateNoticePendingBuild) infoUpdateNoticeDismissedBuild = infoUpdateNoticePendingBuild;
  overlay.classList.add('hidden');
  document.body.style.overflow = infoUpdateNoticePreviousOverflow;
  void markInfoUpdateNoticeDismissed();
}

// RONDE 46: "Tutup" juga menyimpan penanda tutup ke server (per akun, di
// DATA_AKUN) — bukan hanya di memori halaman — supaya modal tidak muncul
// lagi untuk entri yang sama walau halaman di-refresh. Badge tetap (penanda
// dibaca tidak diubah); "Tutup semua" tetap yang menandai dibaca.
async function markInfoUpdateNoticeDismissed() {
  const newest = Array.isArray(infoUpdateNoticeUnseen) && infoUpdateNoticeUnseen.length ? infoUpdateNoticeUnseen[0] : null;
  if (!newest?.day || !newest?.time || !newest?.title) return;
  try {
    await fetch('/api/info-updates/seen', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dismissed: { day: newest.day, time: newest.time, title: newest.title, hash: infoUpdateContentHash(newest) } }),
    });
  } catch { /* Penanda tutup gagal disimpan: modal tetap tertutup di sesi ini. */ }
}
async function dismissAllInfoUpdateNotice() {
  stopInfoUpdateNoticeAutoReload();
  const unseen = infoUpdateNoticeUnseen;
  infoUpdateNoticeUnseen = [];
  infoUpdateNoticeDismissedMarker = infoUpdateNoticeShownMarker;
  infoUpdateNoticeShownMarker = null;
  if (infoUpdateNoticePendingBuild) infoUpdateNoticeDismissedBuild = infoUpdateNoticePendingBuild;
  document.querySelector('#info-update-notice-overlay')?.classList.add('hidden');
  document.body.style.overflow = infoUpdateNoticePreviousOverflow;
  if (Array.isArray(unseen) && unseen.length) {
    await markInfoUpdatesSeen(unseen);
    void refreshInfoUpdateBadge(unseen);
  }
}
function notifyNewInfoUpdate(updates, seen, liveBuild = null) {
  const newest = Array.isArray(updates) ? updates[0] : null;
  const marker = infoUpdateMarker(newest);
  if (!marker) return;
  lastNotifiedInfoUpdateMarker = marker;
  const buildChanged = Boolean(liveBuild && loadedPanelBuild && liveBuild !== loadedPanelBuild && liveBuild !== infoUpdateNoticeDismissedBuild);
  if (buildChanged) infoUpdateNoticePendingBuild = liveBuild;
  const unseen = unseenInfoUpdates(updates, seen);
  if (!unseen.length) {
    // Entri sudah dibaca/ditutup tapi panelnya sendiri sudah versi baru:
    // tetap beri tahu realtime supaya tab lama tidak terjebak tampilan lama.
    if (buildChanged) showInfoUpdateNoticeModal([newest], { buildChanged: true });
    return;
  }
  // Modal hanya muncul sekali per entri terbaru: yang sudah ditutup dengan
  // "Tutup" tidak muncul lagi sampai ada update yang lebih baru — penanda
  // tutup tersimpan per akun di server (RONDE 46), jadi tahan refresh.
  if (!buildChanged && marker === infoUpdateNoticeDismissedMarker) return;
  if (!buildChanged && seen?.dismissed && marker === infoUpdateMarker(seen.dismissed)) return;
  showInfoUpdateNoticeModal(unseen, { buildChanged });
}
async function checkInfoUpdateNotice() {
  try {
    const [updatesResponse, seenResponse, healthResponse] = await Promise.all([
      fetch('/info-updates.json', { cache: 'no-store' }),
      fetch('/api/info-updates/seen', { credentials: 'same-origin' }),
      fetch('/api/health', { cache: 'no-store' }).catch(() => null),
    ]);
    if (!updatesResponse.ok) return;
    const data = await updatesResponse.json();
    const updates = Array.isArray(data?.updates) ? data.updates : [];
    if (!updates.length) return;
    let seen = null;
    if (seenResponse?.ok) {
      const seenData = await seenResponse.json().catch(() => ({}));
      seen = seenData?.seen || null;
    }
    let liveBuild = null;
    if (healthResponse?.ok) {
      const health = await healthResponse.json().catch(() => ({}));
      liveBuild = typeof health?.build === 'string' && health.build ? health.build : null;
    }
    notifyNewInfoUpdate(updates, seen, liveBuild);
    void refreshInfoUpdateBadge(updates);
  } catch { /* Notifikasi gagal diperiksa: badge tetap diperbarui saat navigasi. */ }
}
function startInfoUpdateNoticePolling() {
  if (infoUpdateNoticeTimer) return;
  void checkInfoUpdateNotice();
  infoUpdateNoticeTimer = window.setInterval(() => { void checkInfoUpdateNotice(); }, 15000);
}

// Interval 60 detik terlalu lambat untuk "realtime": entri baru bisa telat
// sampai 1 menit di tab yang sedang dibuka, dan jauh lebih lama di tab yang
// sedang ditinggal — browser menunda timer tab latar. Karena itu pemeriksa
// jalan tiap 15 detik, dan langsung diperiksa lagi begitu tab kembali dibuka
// atau jendela kembali fokus — tanpa menunggu giliran interval berikutnya.
function checkInfoUpdateNoticeOnReturn() {
  if (!currentUser) return;
  void checkInfoUpdateNotice();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkInfoUpdateNoticeOnReturn();
});
window.addEventListener('focus', checkInfoUpdateNoticeOnReturn);

async function markInfoUpdatesSeen(updates) {
  const newest = Array.isArray(updates) ? updates[0] : null;
  if (!newest?.day || !newest?.time || !newest?.title) return;
  try {
    const response = await fetch('/api/info-updates/seen', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: newest.day, time: newest.time, title: newest.title, hash: infoUpdateContentHash(newest) }),
    });
    if (response.ok) renderInfoUpdateBadge(0);
  } catch { /* Penanda gagal disimpan: badge tetap tampil sampai berhasil. */ }
}

// Tombol "Tandai sudah dibaca" di halaman Pembaruan: satu-satunya cara
// menghapus badge dari halaman (selain "Tutup semua" di modal Pembaruan
// baru) — membuka halaman saja tidak menghapusnya.
document.querySelector('#info-update-mark-read')?.addEventListener('click', async () => {
  const button = document.querySelector('#info-update-mark-read');
  if (button) button.disabled = true;
  try {
    const response = await fetch('/info-updates.json', { cache: 'no-store' });
    const data = await response.json();
    const updates = Array.isArray(data?.updates) ? data.updates : [];
    if (updates.length) await markInfoUpdatesSeen(updates);
    void refreshInfoUpdateBadge(updates.length ? updates : undefined);
  } catch { /* Gagal menandai: badge tetap, coba lagi nanti. */ }
  finally {
    if (button) button.disabled = false;
  }
});

// Badge Member: angka akun baru (member maupun admin) yang belum dilihat.
// Penanda disimpan per akun di server, jadi admin dan member melihat angka
// yang berbeda — masing-masing dihitung dari terakhir kali akun itu membuka
// halaman Member.
let memberListSeen = null;
let memberListSeenLoaded = false;
function countNewMembers(users, seen) {
  if (!Array.isArray(users) || !users.length) return 0;
  if (!seen || !seen.createdAt || Number.isNaN(Date.parse(seen.createdAt))) return users.length;
  const seenAt = Date.parse(seen.createdAt);
  return users.filter((user) => {
    const createdAt = Date.parse(user?.createdAt || '');
    return Number.isFinite(createdAt) && createdAt > seenAt;
  }).length;
}
function renderMemberBadge(count) {
  memberNewCount = count > 0 ? count : 0;
  updateMenuToggleAlert();
  const item = document.querySelector('#admin-nav');
  if (!item) return;
  let badge = item.querySelector('.nav-badge');
  if (!count || count <= 0) {
    badge?.remove();
    return;
  }
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'nav-badge';
    item.append(badge);
  }
  badge.textContent = count > 99 ? '99+' : String(count);
  badge.setAttribute('aria-label', `${count} akun baru belum dilihat`);
}
async function refreshMemberBadge() {
  try {
    const [membersResponse, seenResponse] = await Promise.all([
      fetch('/api/members', { credentials: 'same-origin' }),
      fetch('/api/member-list/seen', { credentials: 'same-origin' }),
    ]);
    if (!membersResponse.ok) return;
    const data = await membersResponse.json();
    const users = Array.isArray(data?.users) ? data.users : [];
    let seen = null;
    if (seenResponse.ok) {
      const seenData = await seenResponse.json().catch(() => ({}));
      seen = seenData?.seen || null;
    }
    memberListSeen = seen;
    memberListSeenLoaded = true;
    renderMemberBadge(countNewMembers(users, seen));
  } catch { /* Badge gagal dimuat: biarkan menu tanpa angka. */ }
}
async function markMemberListSeen(users) {
  try {
    let list = Array.isArray(users) ? users : null;
    if (!list) {
      const response = await fetch('/api/members', { credentials: 'same-origin' });
      if (!response.ok) return;
      const data = await response.json();
      list = Array.isArray(data?.users) ? data.users : [];
    }
    const newest = [...list]
      .filter((user) => Number.isFinite(Date.parse(user?.createdAt || '')))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
    if (!newest?.createdAt || !newest?.username) return;
    if (memberListSeen?.createdAt === newest.createdAt && memberListSeen?.username === newest.username) {
      renderMemberBadge(0);
      return;
    }
    const response = await fetch('/api/member-list/seen', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ createdAt: newest.createdAt, username: newest.username }),
    });
    if (response.ok) {
      memberListSeen = { createdAt: newest.createdAt, username: newest.username };
      memberListSeenLoaded = true;
      renderMemberBadge(0);
    }
  } catch { /* Penanda gagal disimpan: badge tetap tampil sampai berhasil. */ }
}

// Info Update: daftar pembaruan dipaginasi 3 entri per halaman agar tetap ringkas di layar kecil.
const INFO_UPDATE_PAGE_SIZE = 3;
// Tombol nomor halaman hanya menampilkan jendela 5 halaman di sekitar halaman aktif (plus "…") agar baris paginasi tidak meluber di HP — pola yang sama dengan paginasi riwayat login.
const INFO_UPDATE_PAGE_WINDOW = 5;
let infoUpdatePage = 1;
function renderInfoUpdatePagination() {
  // Paginasi hanya menghitung entri yang lolos filter aktif, supaya halaman dan jumlahnya selalu sesuai dengan yang terlihat.
  const items = [...document.querySelectorAll('#infoupdate .info-update-item')].filter((item) => !item.classList.contains('is-filtered-out'));
  const pager = document.querySelector('#info-update-pagination');
  if (!pager) return;
  const pages = Math.max(1, Math.ceil(items.length / INFO_UPDATE_PAGE_SIZE));
  infoUpdatePage = Math.min(Math.max(1, infoUpdatePage), pages);
  items.forEach((item, index) => {
    item.classList.toggle('hidden', Math.floor(index / INFO_UPDATE_PAGE_SIZE) + 1 !== infoUpdatePage);
  });
  pager.innerHTML = '';
  const firstButton = document.createElement('button');
  firstButton.type = 'button';
  firstButton.className = 'info-page-button';
  firstButton.textContent = '«';
  firstButton.setAttribute('aria-label', 'Halaman pertama');
  firstButton.disabled = infoUpdatePage <= 1;
  firstButton.addEventListener('click', () => { infoUpdatePage = 1; renderInfoUpdatePagination(); });
  pager.append(firstButton);
  const prevButton = document.createElement('button');
  prevButton.type = 'button';
  prevButton.className = 'info-page-button';
  prevButton.textContent = '‹';
  prevButton.setAttribute('aria-label', 'Halaman sebelumnya');
  prevButton.disabled = infoUpdatePage <= 1;
  prevButton.addEventListener('click', () => { infoUpdatePage -= 1; renderInfoUpdatePagination(); });
  pager.append(prevButton);
  const addPageButton = (page) => {
    const pageButton = document.createElement('button');
    pageButton.type = 'button';
    pageButton.className = `info-page-button${page === infoUpdatePage ? ' is-active' : ''}`;
    pageButton.textContent = String(page);
    pageButton.setAttribute('aria-label', `Halaman ${page}`);
    pageButton.setAttribute('aria-current', page === infoUpdatePage ? 'page' : 'false');
    pageButton.disabled = page === infoUpdatePage;
    pageButton.addEventListener('click', () => { infoUpdatePage = page; renderInfoUpdatePagination(); });
    pager.append(pageButton);
  };
  const addEllipsis = () => {
    const ellipsis = document.createElement('span');
    ellipsis.className = 'info-page-ellipsis';
    ellipsis.textContent = '…';
    ellipsis.setAttribute('aria-hidden', 'true');
    pager.append(ellipsis);
  };
  const firstPage = Math.max(1, Math.min(infoUpdatePage - 2, pages - INFO_UPDATE_PAGE_WINDOW + 1));
  const lastPage = Math.min(pages, firstPage + INFO_UPDATE_PAGE_WINDOW - 1);
  if (firstPage > 1) addEllipsis();
  for (let page = firstPage; page <= lastPage; page += 1) addPageButton(page);
  if (lastPage < pages) addEllipsis();
  const nextButton = document.createElement('button');
  nextButton.type = 'button';
  nextButton.className = 'info-page-button';
  nextButton.textContent = '›';
  nextButton.setAttribute('aria-label', 'Halaman berikutnya');
  nextButton.disabled = infoUpdatePage >= pages;
  nextButton.addEventListener('click', () => { infoUpdatePage += 1; renderInfoUpdatePagination(); });
  pager.append(nextButton);
  const lastButton = document.createElement('button');
  lastButton.type = 'button';
  lastButton.className = 'info-page-button';
  lastButton.textContent = '»';
  lastButton.setAttribute('aria-label', 'Halaman terakhir');
  lastButton.disabled = infoUpdatePage >= pages;
  lastButton.addEventListener('click', () => { infoUpdatePage = pages; renderInfoUpdatePagination(); });
  pager.append(lastButton);
}
renderInfoUpdatePagination();
// Hitungan pil + filter langsung diterapkan ke daftar statis fallback, supaya pencarian dan kategori sudah bekerja sebelum file JSON selesai dimuat.
updateInfoUpdateFilterCounts();
applyInfoUpdateFilter({ resetPage: false });

// Info Update sebelum login: daftar yang sama dengan di dalam panel, dibaca dari
// file publik yang sama, tapi tanpa penanda sudah dibaca (butuh akun) dan dengan
// paginasi sendiri agar tidak mengganggu paginasi di dalam panel.
let mobileInfoUpdatePage = 1;
async function loadMobileInfoUpdates() {
  const list = document.querySelector('#mobile-info-update-list');
  if (!list) return;
  try {
    const response = await fetch('/info-updates.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const updates = Array.isArray(data?.updates) ? data.updates : [];
    if (!updates.length) throw new Error('empty');
    list.innerHTML = '';
    updates.forEach((update) => list.append(createInfoUpdateItem(update)));
  } catch {
    list.innerHTML = '<li class="info-update-item"><div class="info-update-body"><h4>Info Update belum bisa dimuat</h4><p class="info-update-meta">Coba buka lagi halaman ini.</p><p>Login untuk melihat Info Update di dalam panel.</p></div></li>';
  }
  mobileInfoUpdatePage = 1;
  renderMobileInfoUpdatePagination();
}
function renderMobileInfoUpdatePagination() {
  const items = [...document.querySelectorAll('#mobile-info-update-list .info-update-item')];
  const pager = document.querySelector('#mobile-info-update-pagination');
  if (!pager) return;
  const pages = Math.max(1, Math.ceil(items.length / INFO_UPDATE_PAGE_SIZE));
  mobileInfoUpdatePage = Math.min(Math.max(1, mobileInfoUpdatePage), pages);
  items.forEach((item, index) => {
    item.classList.toggle('hidden', Math.floor(index / INFO_UPDATE_PAGE_SIZE) + 1 !== mobileInfoUpdatePage);
  });
  pager.innerHTML = '';
  const makeButton = (label, ariaLabel, disabled, onClick, isActive = false) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `info-page-button${isActive ? ' is-active' : ''}`;
    button.textContent = label;
    button.setAttribute('aria-label', ariaLabel);
    if (isActive) button.setAttribute('aria-current', 'page');
    button.disabled = disabled;
    button.addEventListener('click', onClick);
    pager.append(button);
    return button;
  };
  makeButton('«', 'Halaman pertama', mobileInfoUpdatePage <= 1, () => { mobileInfoUpdatePage = 1; renderMobileInfoUpdatePagination(); });
  makeButton('‹', 'Halaman sebelumnya', mobileInfoUpdatePage <= 1, () => { mobileInfoUpdatePage -= 1; renderMobileInfoUpdatePagination(); });
  const firstPage = Math.max(1, Math.min(mobileInfoUpdatePage - 2, pages - INFO_UPDATE_PAGE_WINDOW + 1));
  const lastPage = Math.min(pages, firstPage + INFO_UPDATE_PAGE_WINDOW - 1);
  if (firstPage > 1) {
    const ellipsis = document.createElement('span');
    ellipsis.className = 'info-page-ellipsis';
    ellipsis.textContent = '…';
    ellipsis.setAttribute('aria-hidden', 'true');
    pager.append(ellipsis);
  }
  for (let page = firstPage; page <= lastPage; page += 1) {
    makeButton(String(page), `Halaman ${page}`, page === mobileInfoUpdatePage, () => { mobileInfoUpdatePage = page; renderMobileInfoUpdatePagination(); }, page === mobileInfoUpdatePage);
  }
  if (lastPage < pages) {
    const ellipsis = document.createElement('span');
    ellipsis.className = 'info-page-ellipsis';
    ellipsis.textContent = '…';
    ellipsis.setAttribute('aria-hidden', 'true');
    pager.append(ellipsis);
  }
  makeButton('›', 'Halaman berikutnya', mobileInfoUpdatePage >= pages, () => { mobileInfoUpdatePage += 1; renderMobileInfoUpdatePagination(); });
  makeButton('»', 'Halaman terakhir', mobileInfoUpdatePage >= pages, () => { mobileInfoUpdatePage = pages; renderMobileInfoUpdatePagination(); });
}

// Tombol kembali ke atas di pojok kanan bawah, muncul setelah halaman di-scroll ke bawah.
const backToTopButton = document.querySelector('#back-to-top');
let backToTopHideTimer = null;
function updateBackToTop() {
  const shouldShow = window.scrollY > 300;
  backToTopButton?.classList.toggle('is-visible', shouldShow);
  if (backToTopHideTimer) window.clearTimeout(backToTopHideTimer);
  backToTopHideTimer = null;
  // Saat pengguna berhenti scroll, tombol menghilang sendiri supaya tidak
  // menutupi isi kartu (mis. kartu fitur akun di List Pengguna); begitu
  // scroll lagi, tombol muncul kembali.
  if (shouldShow) {
    backToTopHideTimer = window.setTimeout(() => {
      backToTopButton?.classList.remove('is-visible');
    }, 2500);
  }
}
window.addEventListener('scroll', updateBackToTop, { passive: true });
updateBackToTop();
backToTopButton?.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
document.querySelectorAll('[data-open-private-log]').forEach((button) => {
  button.addEventListener('click', () => setWorkspacePage('activity'));
});
document.querySelector('#private-log-search')?.addEventListener('input', applyPrivateLogFilters);
document.querySelector('[data-private-log-filters]')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-log-filter]');
  if (!button) return;
  activePrivateLogFilter = button.dataset.logFilter || 'all';
  applyPrivateLogFilters();
});
document.querySelector('[data-refresh-private-log]')?.addEventListener('click', () => { void loadPairingLogs(); });

// --- Obrolan: kirim pesan, balas, emoji, indikator mengetik ---
document.querySelector('#chat-form')?.addEventListener('submit', (event) => {
  event.preventDefault();
  void sendChatMessage();
});
document.querySelector('#chat-input')?.addEventListener('input', (event) => {
  const input = document.querySelector('#chat-input');
  if (!input) return;
  // Keyboard HP tertentu tidak mengirim keydown untuk Enter — baris barunya
  // masuk lewat input event (insertLineBreak). Selama bukan Shift+Enter
  // (baris baru sengaja), Enter di situ berarti kirim.
  if (event.inputType === 'insertLineBreak' && !chatEnterWasShifted && input.value.endsWith('\n')) {
    input.value = input.value.slice(0, -1);
    void sendChatMessage();
    return;
  }
  chatEnterWasShifted = false;
  input.style.height = '';
  input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
  if (input.value.trim()) void sendChatTyping(true);
});
document.querySelector('#chat-input')?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    chatEnterWasShifted = event.shiftKey;
    if (!event.shiftKey) {
      event.preventDefault();
      void sendChatMessage();
    }
  }
});
document.querySelector('#chat-input')?.addEventListener('blur', () => { void sendChatTyping(false); window.setTimeout(() => fitChatPageToVisibleViewport(), 250); });
document.querySelector('#chat-input')?.addEventListener('focus', () => { window.setTimeout(() => fitChatPageToVisibleViewport(), 250); });
document.querySelector('#chat-emoji-toggle')?.addEventListener('click', () => {
  initChatEmojiPanel();
  const panel = document.querySelector('#chat-emoji-panel');
  const toggle = document.querySelector('#chat-emoji-toggle');
  const open = panel.hidden;
  panel.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
});
document.querySelector('#chat-mention-jump')?.addEventListener('click', () => jumpToNextChatMention());
document.querySelector('#chat-hero-toggle')?.addEventListener('click', () => toggleChatHeroCollapsed());
// Tombol kembali di Obrolan: dari dalam ruang kembali ke pemilih ruang.
// Di pemilih ruang tombolnya disembunyikan, jadi tidak ada jalan kembali
// ke dashboard dari sini.
document.querySelector('#chat-wa-back')?.addEventListener('click', () => {
  if (chatActiveRoom) showChatRooms();
});
// Menu avatar (chat private) menutup saat ketuk di luar menu atau tekan Esc.
document.addEventListener('click', (event) => {
  if (!chatAvatarMenuFor) return;
  const menu = document.querySelector('#chat-avatar-menu');
  if (menu && !menu.contains(event.target) && !event.target.closest?.('.chat-avatar.is-tappable, .chat-bubble-name.is-tappable, .user-popup-tappable')) closeChatAvatarMenu();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && chatAvatarMenuFor) closeChatAvatarMenu();
});
// Picker reaksi + popover nama menutup saat ketuk di luar atau tekan Esc.
// Klik yang mengikuti long-press (pointerup tepat setelah picker terbuka)
// diabaikan sebentar supaya picker tidak langsung tertutup lagi.
document.addEventListener('click', (event) => {
  if (!chatReactionPickerFor && !chatReactionWhoFor) return;
  if (Date.now() - chatReactionPickerOpenedAt < 700) return;
  if (event.target.closest?.('#chat-reaction-picker, #chat-reaction-who')) return;
  closeChatReactionPicker();
  closeChatReactionWho();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && (chatReactionPickerFor || chatReactionWhoFor)) {
    closeChatReactionPicker();
    closeChatReactionWho();
  }
});
// Tab/aplikasi yang kembali terlihat harus langsung poll: kalau tidak,
// indikator mengetik (yang hidupnya cuma 10 detik) sudah hilang sebelum
// poll 5 detik berikutnya jalan — persis yang terjadi saat pindah aplikasi
// lalu kembali untuk mengecek.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && currentUser) void loadChatMessages();
});
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => fitChatPageToVisibleViewport());
  window.visualViewport.addEventListener('scroll', () => fitChatPageToVisibleViewport());
}
// Layar HP berubah ukuran (toolbar browser muncul/hilang, putar layar):
// tinggi Obrolan harus ikut menyesuaikan, kalau tidak daftar jadi pendek
// dan muncul ruang kosong di bawah.
window.addEventListener('resize', () => fitChatPageToVisibleViewport());
window.addEventListener('orientationchange', () => window.setTimeout(() => fitChatPageToVisibleViewport(), 250));
document.querySelector('#chat-reply-cancel')?.addEventListener('click', () => setChatReply(null));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && activeWorkspacePage === 'activity') void loadPairingLogs();
});

// RONDE 40: pengguna bisa membuka Lupa sandi / Verifikasi / Akses admin
// sebelum boot() selesai (mis. /api/me lambat karena WiFi putus sesaat +
// retry 1500ms). Kalau boot tetap memanggil showAuth/showDashboard saat itu,
// pengguna dilempar kembali ke Masuk — persis bug "terpental" di halaman
// Reset kata sandi. Jadi boot tidak menimpa tampilan auth yang sudah dipilih.
function isAuthSubViewOpen() {
  return !forgotForm?.classList.contains('hidden')
    || !verificationForm?.classList.contains('hidden')
    || !adminAccessForm?.classList.contains('hidden');
}

// Boot: hanya 401 yang berarti benar-benar belum masuk. Error jaringan/5xx
// (panel sedang restart deploy, tunnel sesaat putus) BUKAN logout — cookie
// sesi masih valid, jadi /api/me dicoba lagi berkala sampai server menjawab
// (maks ~60 detik) dengan layar memuat, bukan terpental ke halaman Masuk.
function showBootLoading() {
  if (document.querySelector('#boot-loading')) return;
  const el = document.createElement('div');
  el.id = 'boot-loading';
  el.setAttribute('role', 'status');
  el.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;background:#07120c;color:#dff5e6;font:600 15px system-ui,sans-serif;text-align:center;padding:24px;z-index:9999';
  el.textContent = 'Memuat panel… server sedang dimulai ulang, sesimu tetap aman.';
  document.body.append(el);
}
function hideBootLoading() { document.querySelector('#boot-loading')?.remove(); }
(async function boot() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const result = await api('/api/me');
      hideBootLoading();
      if (isAuthSubViewOpen()) return;
      await showDashboard(result.user);
      return;
    } catch (error) {
      if (error?.status === 401) break;
      if (isAuthSubViewOpen()) return;
      showBootLoading();
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
  hideBootLoading();
  if (isAuthSubViewOpen()) return;
  showAuth(savedAuthMode());
})();

// Statistik publik hanya menampilkan agregat dan diperbarui berkala tanpa data pribadi.
const publicStatsTimer = setInterval(refreshPublicAccountStats, 15000);

async function refreshPublicAccountStats() {
  try {
    const stats = await api('/api/public/account-stats');
    const total = document.querySelector('#public-stat-total');
    const active = document.querySelector('#public-stat-active');
    const inactive = document.querySelector('#public-stat-inactive');
    const admin = document.querySelector('#public-stat-admin');
    const member = document.querySelector('#public-stat-member');
    const bot = document.querySelector('#public-stat-bot');
    const whatsapp = document.querySelector('#public-stat-whatsapp');
    const worker = document.querySelector('#public-stat-worker');
    const updated = document.querySelector('#public-stats-updated');
    if (total) total.textContent = Number(stats.total || 0).toLocaleString('id-ID');
    if (active) active.textContent = Number(stats.active || 0).toLocaleString('id-ID');
    if (inactive) inactive.textContent = Number(stats.inactive || 0).toLocaleString('id-ID');
    if (admin) admin.textContent = Number(stats.admin || 0).toLocaleString('id-ID');
    if (member) member.textContent = Number(stats.member || 0).toLocaleString('id-ID');
    if (bot) bot.textContent = Number(stats.botOnline || 0).toLocaleString('id-ID');
    if (whatsapp) whatsapp.textContent = Number(stats.whatsappConnected || 0).toLocaleString('id-ID');
    if (worker) worker.textContent = Number(stats.workersRunning || 0).toLocaleString('id-ID');
    const botOnlineCount = document.querySelector('#public-bot-online-count');
    const workerCount = document.querySelector('#public-worker-count');
    const botUpdated = document.querySelector('#mobile-bot-list-updated');
    if (botOnlineCount) botOnlineCount.textContent = Number(stats.botOnline || 0).toLocaleString('id-ID');
    if (workerCount) workerCount.textContent = Number(stats.workersRunning || 0).toLocaleString('id-ID');
    if (botUpdated) botUpdated.textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(stats.updatedAt))} WIB`;
    if (updated) updated.textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(stats.updatedAt))} WIB`;
    const workspaceTotal = document.querySelector('#workspace-public-stat-total');
    const workspaceActive = document.querySelector('#workspace-public-stat-active');
    const workspaceInactive = document.querySelector('#workspace-public-stat-inactive');
    const workspaceAdmin = document.querySelector('#workspace-public-stat-admin');
    const workspaceMember = document.querySelector('#workspace-public-stat-member');
    const workspaceBot = document.querySelector('#workspace-public-stat-bot');
    const workspaceWhatsapp = document.querySelector('#workspace-public-stat-whatsapp');
    const workspaceWorker = document.querySelector('#workspace-public-stat-worker');
    const workspaceUpdated = document.querySelector('#workspace-public-stats-updated');
    if (workspaceTotal) workspaceTotal.textContent = Number(stats.total || 0).toLocaleString('id-ID');
    if (workspaceActive) workspaceActive.textContent = Number(stats.active || 0).toLocaleString('id-ID');
    if (workspaceInactive) workspaceInactive.textContent = Number(stats.inactive || 0).toLocaleString('id-ID');
    if (workspaceAdmin) workspaceAdmin.textContent = Number(stats.admin || 0).toLocaleString('id-ID');
    if (workspaceMember) workspaceMember.textContent = Number(stats.member || 0).toLocaleString('id-ID');
    if (workspaceBot) workspaceBot.textContent = Number(stats.botOnline || 0).toLocaleString('id-ID');
    if (workspaceWhatsapp) workspaceWhatsapp.textContent = Number(stats.whatsappConnected || 0).toLocaleString('id-ID');
    if (workspaceWorker) workspaceWorker.textContent = Number(stats.workersRunning || 0).toLocaleString('id-ID');
    const workspaceBotOnlineCount = document.querySelector('#workspace-bot-online-count');
    const workspaceWorkerCount = document.querySelector('#workspace-worker-count');
    const workspaceBotUpdated = document.querySelector('#workspace-bot-list-updated');
    if (workspaceBotOnlineCount) workspaceBotOnlineCount.textContent = Number(stats.botOnline || 0).toLocaleString('id-ID');
    if (workspaceWorkerCount) workspaceWorkerCount.textContent = Number(stats.workersRunning || 0).toLocaleString('id-ID');
    if (workspaceBotUpdated) workspaceBotUpdated.textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(stats.updatedAt))} WIB`;
    if (workspaceUpdated) workspaceUpdated.textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(stats.updatedAt))} WIB`;
  } catch {
    const updated = document.querySelector('#public-stats-updated');
    if (updated) updated.textContent = 'Data realtime belum tersedia';
  }
}

void refreshPublicAccountStats();

// Versi panel di footer drawer + halaman Developer mengikuti package.json
// lewat /api/health; teks statis di HTML hanya cadangan akurat saat ini.
async function syncPanelVersion() {
  try {
    const res = await fetch('/api/health', { headers: { accept: 'application/json' } });
    if (!res.ok) return;
    const data = await res.json();
    if (typeof data?.version !== 'string' || !/^[0-9]+(\.[0-9]+){1,2}([-.+][0-9A-Za-z.-]+)?$/.test(data.version)) return;
    document.querySelectorAll('.js-panel-version').forEach((el) => { el.textContent = `v${data.version}`; });
  } catch { /* cadangan statis tetap tampil */ }
}
void syncPanelVersion();
