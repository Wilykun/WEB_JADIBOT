// Donasi panel: utilitas QRIS murni (tanpa dependensi panel).
// Dipakai server untuk membuat payload QRIS dinamis dari QRIS statis DANA
// Wily, dan dipakai tes untuk memverifikasi CRC + struktur payload.

// QRIS statis DANA Wily (merchant "Wily Kun", NMID ID1025463009916,
// kota "Kabupaten Suban"). CRC tag 63 payload ini = 2F93 (terverifikasi).
export const DONASI_STATIC_QRIS = '00020101021126570011ID.DANA.WWW011893600915300009592302090000959230303UMI51440014ID.CO.QRIS.WWW0215ID10254630099160303UMI5204581253033605802ID5908Wily Kun6015Kabupaten Suban61054121163042F93';

// CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, tanpa xorout, tanpa refleksi.
// Hasil: 4 karakter hex HURUF BESAR.
export function crc16Ccitt(str) {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i += 1) {
    crc ^= str.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
      crc &= 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

// Urai payload QRIS jadi tag top-level [{id, value}] dalam urutan asli.
// Format TLV: id 2 digit, length 2 digit, value sepanjang length.
// Tag yang rusak/terpotong menghentikan penguraian (bukan throw).
export function parseQrisTlv(payload) {
  const tags = [];
  const text = String(payload || '');
  let index = 0;
  while (index + 4 <= text.length) {
    const id = text.slice(index, index + 2);
    const length = Number.parseInt(text.slice(index + 2, index + 4), 10);
    if (!/^\d{2}$/.test(id) || !Number.isSafeInteger(length) || length < 0) break;
    const value = text.slice(index + 4, index + 4 + length);
    if (value.length !== length) break;
    tags.push({ id, value });
    index += 4 + length;
  }
  return tags;
}

function serializeQrisTlv(tags) {
  return tags.map((tag) => `${tag.id}${String(tag.value.length).padStart(2, '0')}${tag.value}`).join('');
}

// Buat payload QRIS dinamis dari payload statis untuk satu jumlah (rupiah):
// tag '01' '11' -> '12' (dinamis), tag '54' = jumlah tepat setelah tag '53',
// tag '63' lama dibuang lalu dihitung ulang ('6304' + CRC).
export function buildDynamicQrisPayload(staticPayload, amount) {
  const amountText = String(amount);
  const tags = parseQrisTlv(staticPayload).filter((tag) => tag.id !== '63');
  // Tag 01 '11' -> '12' (dinamis); tag 54 diganti nilainya bila ada,
  // kalau tidak ada disisipkan tepat setelah tag 53.
  const rebuilt = [];
  let inserted = false;
  for (const tag of tags) {
    if (tag.id === '01' && tag.value === '11') {
      rebuilt.push({ id: '01', value: '12' });
      continue;
    }
    if (tag.id === '54') {
      rebuilt.push({ id: '54', value: amountText });
      inserted = true;
      continue;
    }
    rebuilt.push(tag);
    if (tag.id === '53' && !inserted) {
      rebuilt.push({ id: '54', value: amountText });
      inserted = true;
    }
  }
  if (!inserted) rebuilt.push({ id: '54', value: amountText });
  const serialized = serializeQrisTlv(rebuilt);
  const withCrcTag = `${serialized}6304`;
  return `${withCrcTag}${crc16Ccitt(withCrcTag)}`;
}

// Benar bila 4 karakter terakhir payload sama dengan CRC dari sisanya.
export function verifyQrisCrc(payload) {
  const text = String(payload || '');
  if (text.length < 4) return false;
  return crc16Ccitt(text.slice(0, -4)) === text.slice(-4);
}
