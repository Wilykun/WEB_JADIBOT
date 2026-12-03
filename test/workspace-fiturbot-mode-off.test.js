import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function read(file) {
  return fs.readFile(path.join(ROOT, file), 'utf8');
}

test('saklar mode yang aktif bisa dimatikan; kartu mode tanpa daftar fitur', async () => {
  const js = await read('public/app.js');
  const css = await read('public/style.css');
  const server = await read('server/index.js');
  const html = await read('public/index.html');

  // Daftar fitur di dalam kartu mode sudah dihapus (desain switch card).
  for (const match of html.matchAll(/<article class="plan-card[\s\S]*?<\/article>/g)) {
    assert.ok(!match[0].includes('<ul>'), 'no feature list may remain inside a mode card');
  }
  assert.ok(!css.includes('.plan-grid[data-page-view="mode"] .plan-card ul{'), 'no feature list styling may remain');

  // Server menerima mode kosong (null) sebagai "tidak ada mode".
  assert.ok(server.includes("const mode = legacyOnline24 ? 'readonly' : requestedMode === '' ? null : requestedMode;"), 'the server must accept an empty mode as null');
  assert.ok(server.includes("if (mode !== null && !['readonly', 'readonly_readsw'].includes(mode))"), 'the server must still reject unknown modes');

  // Klien: mengetuk saklar mode yang aktif mematikan mode itu.
  assert.ok(js.includes('const turningOff = mode === selectedMode;'), 'clicking the active mode must be detected as turning off');
  assert.ok(js.includes('const nextMode = turningOff ? null : mode;'), 'turning off must send a null mode');
  assert.ok(js.includes('mode: nextMode,'), 'the mode PUT must send the resolved next mode');
  assert.ok(js.includes('`${modeNames[mode]} dimatikan; tidak ada mode yang aktif.`'), 'turning off must toast that the mode is off');
  assert.ok(js.includes("if (!turningOff && mode !== 'online24' && result.pairing?.status === 'linked')"), 'turning off must not start the bot');

  // Saklar Online 24 Jam tidak boleh menghidupkan lagi mode yang sudah dimatikan.
  assert.ok(!js.includes("mode: selectedMode || 'readonly'"), 'no fallback may resurrect a mode that was turned off');
  assert.ok(js.includes('mode: selectedMode,'), 'the Online 24 Jam toggle must preserve the current mode, including null');
});
