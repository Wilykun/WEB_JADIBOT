// Mode aktivasi emoji reaksi per akun: 'single' (hanya entri Single),
// 'gabung' (hanya entri Gabung), atau 'both' (keduanya). Kategori entri
// ditentukan dari jumlah grapheme, sama seperti ReadSwEsm_V1: Single =
// satu grapheme, Gabung = beberapa grapheme dalam satu string.
export const EMOJI_MODES = ['single', 'gabung', 'both'];

export function normalizeEmojiMode(value) {
  return EMOJI_MODES.includes(value) ? value : 'both';
}

const emojiGraphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

export function emojiClusterCount(value) {
  return [...emojiGraphemes.segment(String(value))]
    .filter((part) => part.segment.trim()).length;
}

export function isGabungEmojiEntry(value) {
  return typeof value === 'string' && emojiClusterCount(value) > 1;
}

// Pool reaksi worker hanya dari kategori yang aktif menurut mode.
// Kategori terpilih kosong berarti pool kosong — bot tidak mengirim
// reaksi dan tidak diam-diam fallback ke kategori lain.
export function filterEmojiPoolByMode(pool, emojiMode) {
  const entries = (Array.isArray(pool) ? pool : [])
    .filter((emoji) => typeof emoji === 'string' && emoji.length > 0);
  const mode = normalizeEmojiMode(emojiMode);
  if (mode === 'single') return entries.filter((emoji) => !isGabungEmojiEntry(emoji));
  if (mode === 'gabung') return entries.filter((emoji) => isGabungEmojiEntry(emoji));
  return entries;
}
