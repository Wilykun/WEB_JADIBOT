import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

function mobileSidebarRule() {
  const m = css.match(/\.sidebar\{[^}]*top:76px[^}]*\}/);
  assert.ok(m, 'harus ada aturan .sidebar HP (top:76px)');
  return m[0];
}

function mobileSidebarBottomRule() {
  const m = css.match(/\.sidebar-bottom\{width:100%;display:block;margin-top:14px[^}]*\}/);
  assert.ok(m, 'harus ada aturan .sidebar-bottom HP');
  return m[0];
}

test('menu samping HP tingginya ikut layar yang terlihat (dvh), bukan 100vh', () => {
  const rule = mobileSidebarRule();
  assert.ok(rule.includes('max-height:calc(100vh - 92px)'), 'fallback vh harus tetap ada');
  assert.ok(rule.includes('max-height:calc(100dvh - 92px)'), 'harus ada max-height dvh supaya panel tidak lebih tinggi dari layar saat bilah alamat browser tampil');
});

test('swipe di menu samping tidak ikut menggeser halaman di belakang', () => {
  const rule = mobileSidebarRule();
  assert.ok(rule.includes('overscroll-behavior:contain'), 'harus ada overscroll-behavior:contain supaya scroll tidak diteruskan ke halaman');
});

test('tombol Keluar selalu terlihat di bawah menu samping HP', () => {
  const rule = mobileSidebarBottomRule();
  assert.ok(rule.includes('position:sticky'), 'sidebar-bottom harus sticky');
  assert.ok(rule.includes('bottom:0'), 'sidebar-bottom harus menempel di bawah panel');
  assert.ok(rule.includes('background:inherit'), 'sidebar-bottom harus punya latar supaya menu yang bergeser tidak tembus');
});
