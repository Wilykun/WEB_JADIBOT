import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function read(file) {
  return fs.readFile(path.join(ROOT, file), 'utf8');
}

test('kartu mode Fitur Bot adalah switch card tanpa spoiler', async () => {
  const html = await read('public/index.html');
  const js = await read('public/app.js');
  const css = await read('public/style.css');

  // Tiga kartu mode, masing-masing lengkap tanpa bagian yang bisa dibuka-tutup.
  const cards = [...html.matchAll(/<article class="plan-card[^"]*" data-(?:plan-card="([^"]+)"|online-addon="true")/g)];
  assert.equal(cards.length, 3, 'there must be exactly three mode cards');
  assert.ok(html.includes('data-plan-card="readonly"'), 'Read Only mode card must exist');
  assert.ok(html.includes('data-plan-card="readonly_readsw"'), 'Read Only + ReadSW mode card must exist');
  assert.ok(html.includes('data-online-addon="true"'), 'Online 24 Jam addon card must exist');

  // Spoiler/accordion sudah tidak ada di mana pun.
  assert.ok(!html.includes('plan-card-toggle'), 'no card header toggle button may remain in the page');
  assert.ok(!html.includes('plan-chevron'), 'no chevron may remain in the page');
  assert.ok(!html.includes('plan-card-body'), 'no collapsible card body may remain in the page');
  assert.ok(!html.includes('is-collapsed'), 'no card may start collapsed');
  assert.ok(!css.includes('.plan-card-toggle'), 'no toggle styling may remain');
  assert.ok(!css.includes('.plan-chevron'), 'no chevron styling may remain');
  assert.ok(!css.includes('.plan-card-body'), 'no collapsible body styling may remain');
  assert.ok(!css.includes('.plan-card.is-collapsed'), 'no collapsed card styling may remain');
  assert.ok(!js.includes('setPlanCardOpen'), 'no accordion open/close helper may remain in JS');
  assert.ok(!js.includes('syncPlanAccordionDefault'), 'no accordion default sync may remain in JS');
  assert.ok(!js.includes('planAccordionUserTouched'), 'no accordion touch flag may remain in JS');
  assert.ok(!js.includes("closest('.plan-card-toggle')"), 'the toggle must not be handled in the click delegation');

  // Daftar fitur di dalam kartu sudah dihapus: tidak ada <ul> di dalam kartu mode.
  for (const match of html.matchAll(/<article class="plan-card[\s\S]*?<\/article>/g)) {
    assert.ok(!match[0].includes('<ul>'), 'no feature list may remain inside a mode card');
  }
  assert.ok(!css.includes('.plan-grid[data-page-view="mode"] .plan-card ul{'), 'no feature list styling may remain');

  // Tiap kartu: ikon SVG, judul, lencana konteks, deskripsi satu baris, pil status, saklar.
  assert.ok(html.includes('<span class="plan-icon icon-book"'), 'Read Only must have its own icon tile');
  assert.ok(html.includes('<span class="plan-icon icon-spark"'), 'Read Only + ReadSW must have its own icon tile');
  assert.ok(html.includes('<span class="plan-icon icon-clock"'), 'Online 24 Jam must have its own icon tile');
  assert.equal((html.match(/<span class="plan-icon[^>]*><svg/g) || []).length, 3, 'all three mode icons must be inline SVG, not text glyphs');
  assert.ok(html.includes('<span class="plan-card-title">Read Only</span>'), 'Read Only title must exist');
  assert.ok(html.includes('<span class="plan-card-title">Read Only + ReadSW</span>'), 'Read Only + ReadSW title must exist');
  assert.ok(html.includes('<span class="plan-card-title">Online 24 Jam</span>'), 'Online 24 Jam title must exist');
  assert.ok(html.includes('<span class="plan-tag">DASAR</span>'), 'Read Only context tag must exist');
  assert.ok(html.includes('<span class="plan-tag">READSW</span>'), 'Read Only + ReadSW context tag must exist');
  assert.ok(html.includes('<span class="plan-tag">ALWAYS-ON</span>'), 'Online 24 Jam context tag must exist');
  const pills = [...html.matchAll(/<span class="plan-status" data-plan-status>/g)];
  assert.equal(pills.length, 3, 'each mode card must carry a status pill');
  assert.ok(html.includes('<span class="plan-copy">Mode baca saja untuk preferensi penggunaan sederhana.</span>'), 'Read Only must keep its one-line description');
  assert.ok(html.includes('<span class="plan-copy">Tandai story sebagai dilihat, lalu kirim reaksi emoji pilihan setelah delay acak.</span>'), 'Read Only + ReadSW must keep its one-line description');
  assert.ok(html.includes('<span class="plan-copy">Kirim presence available berkala agar akun terlihat online selama host persisten aktif.</span>'), 'Online 24 Jam must keep its one-line description');
  assert.ok(html.includes('<div class="featured-ribbon">PILIHAN POPULER</div>'), 'the popular ribbon must stay on the Read Only + ReadSW card');

  // Warna aksen mengikuti konteks tiap mode: lencana, kartu aktif, dan saklar.
  assert.ok(css.includes('.plan-card[data-plan-card="readonly"] .plan-tag { color: #8dbbec;'), 'Read Only tag must be blue');
  assert.ok(css.includes('.plan-card[data-plan-card="readonly_readsw"] .plan-tag { color: #70e4a0;'), 'Read Only + ReadSW tag must be green');
  assert.ok(css.includes('.plan-card[data-online-addon] .plan-tag { color: #bea3fa;'), 'Online 24 Jam tag must be purple');
  assert.ok(css.includes('.plan-card[data-plan-card="readonly"].selected'), 'the active Read Only card must have its own blue border');
  assert.ok(css.includes('.plan-card[data-online-addon].selected'), 'the active Online 24 Jam card must have its own purple border');
  assert.ok(css.includes('.plan-card[data-plan-card="readonly"] .fitur-toggle-btn.is-on .fitur-toggle-track'), 'the Read Only switch track must turn blue when on');
  assert.ok(css.includes('.plan-card[data-online-addon] .fitur-toggle-btn.is-on .fitur-toggle-track'), 'the Online 24 Jam switch track must turn purple when on');

  // Seluruh kartu bisa diketuk: kartu membawa data-plan / data-online24-toggle
  // yang sama dengan saklarnya, jadi delegasi klik yang sama yang menanganinya.
  assert.ok(html.includes('<article class="plan-card" data-plan-card="readonly" data-plan="readonly"'), 'tapping the Read Only card must select the mode');
  assert.ok(html.includes('<article class="plan-card plan-featured" data-plan-card="readonly_readsw" data-plan="readonly_readsw"'), 'tapping the Read Only + ReadSW card must select the mode');
  assert.ok(html.includes('<article class="plan-card plan-card-addon" data-online-addon="true" data-online24-toggle'), 'tapping the Online 24 Jam card must toggle it');
  assert.ok(js.includes("const mode = event.target.closest('[data-plan]')?.dataset.plan;"), 'the mode handler must resolve the mode from the card or its switch');
  assert.ok(js.includes("if (document.querySelector('.select-plan:disabled')) return;"), 'card taps must be ignored while a mode save is in flight');

  // Pil status tetap dibaca dari state mode yang sama dengan saklar.
  assert.ok(js.includes('function renderPlanCardStatuses'), 'status pills must be rendered from one function');
  assert.ok(js.includes("const active = card.classList.contains('selected')"), 'the pill must read the same selected class the activation button uses');
  assert.ok(js.includes("status.textContent = active ? '✓ Aktif' : 'Tidak aktif'"), 'the pill must say Aktif when the mode is active and Tidak aktif otherwise');
  assert.ok(css.includes('.plan-status.is-active'), 'the active pill must have its own green style');

  // Saklar tetap ada di dalam kartu, dan seksi Delay & emoji tidak ikut berubah.
  assert.ok(html.includes('data-plan="readonly"'), 'Read Only activation switch must stay inside the card');
  assert.ok(html.includes('data-plan="readonly_readsw"'), 'Read Only + ReadSW activation switch must stay inside the card');
  assert.ok(html.includes('data-online24-toggle'), 'Online 24 Jam toggle must stay inside the card');
  assert.ok(html.includes('id="story-settings-title">Delay &amp; emoji ReadSW</h2>'), 'the Delay & emoji section must still exist unchanged');
});
