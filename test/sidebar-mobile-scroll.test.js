import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

function mobileSidebarRule() {
  const m = css.match(/\.sidebar\{position:fixed;top:0;left:0;bottom:0;[^}]*\}/);
  assert.ok(m, 'harus ada aturan drawer .sidebar (fixed kiri setinggi viewport)');
  return m[0];
}

function mobileSidebarBottomRule() {
  const m = css.match(/\.sidebar-bottom\{width:100%;display:block;margin-top:0;[^}]*\}/);
  assert.ok(m, 'harus ada aturan .sidebar-bottom drawer');
  return m[0];
}

test('drawer tingginya ikut layar yang terlihat (dvh), bukan hanya 100vh', () => {
  const rule = mobileSidebarRule();
  assert.ok(rule.includes('height:100vh'), 'fallback vh harus tetap ada');
  assert.ok(rule.includes('height:100dvh'), 'harus ada height dvh supaya drawer pas layar saat bilah alamat browser tampil');
  assert.ok(rule.includes('width:min(290px,88vw)'), 'lebar drawer 290px seperti referensi, tidak melebihi layar HP');
  assert.ok(rule.includes('transform:translateX(-105%)'), 'drawer tertutup bergeser keluar layar kiri');
});

test('swipe di menu samping tidak ikut menggeser halaman di belakang', () => {
  const rule = mobileSidebarRule();
  assert.ok(rule.includes('overscroll-behavior:contain'), 'harus ada overscroll-behavior:contain supaya scroll tidak diteruskan ke halaman');
});

test('tombol Keluar selalu terlihat di blok bawah drawer', () => {
  const rule = mobileSidebarBottomRule();
  assert.ok(rule.includes('flex:none'), 'sidebar-bottom tidak boleh ikut menyusut');
  assert.ok(rule.includes('background:inherit'), 'sidebar-bottom harus punya latar supaya menu yang bergeser tidak tembus');
  assert.ok(css.includes('.sidebar .sidebar-bottom .logout-button{width:100%;min-height:44px'), 'Keluar tombol CTA besar penuh 44px');
});
