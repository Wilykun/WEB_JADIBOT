# ReactionSw APK

APK Android pembungkus web panel **ReactionSw** (https://readsw.my.id/),
panel akun dan preferensi bot ReadSW milik Wilykun. Dibuat 19 Des 2026
atas permintaan Wily.

**Unduh APK:** buka tab **Releases** di repo WEB_JADIBOT ini, ambil file
`ReactionSw-v<versi>.apk` versi terbaru. APK di-build oleh GitHub Actions
dari kode di repo ini.

- Nama aplikasi: **ReactionSw**
- Package: `my.id.readsw.app`
- minSdk 21, targetSdk 28 (jalan di Android 10 ke atas)
- Ikon: maskot panel, sumbernya `assets/icon.svg` (PNG ikon di-render
  saat build)

## Fitur

- Panel readsw.my.id full-screen dari ikon HP, JavaScript + DOM storage
  aktif, cookie persisten — login tersimpan, tidak login berulang.
- Upload file dari web jalan lewat file chooser Android (mis. ganti avatar).
- Unduhan panel masuk folder Download: unduhan HTTP lewat DownloadManager
  (cookie login ikut), unduhan blob (backup ZIP, QRIS PNG, file akun)
  lewat jembatan JS.
- Tombol Back menavigasi riwayat halaman dulu, baru keluar.
- Tautan readsw.my.id tetap di dalam APK; tautan eksternal (wa.me
  Hubungi Admin, t.me, facebook.com, faq.whatsapp.com, tel/mailto)
  dibuka di aplikasi luar.
- Tema gelap mengikuti panel, splash maskot, halaman error native dengan
  tombol "Coba lagi" bila panel gagal dimuat, rotasi layar tidak
  me-reload halaman.
- Tanpa pull-to-refresh (panel punya scroll sendiri).

## Cara install

1. Unduh `ReactionSw-v<versi>.apk` dari Releases.
2. Buka file-nya di HP Android; izinkan install dari sumber ini bila diminta.
3. Versi baru bisa install menimpa versi lama tanpa uninstall — login
   tetap tersimpan.

Catatan Play Protect: karena APK ini di luar Play Store, Play Protect
biasanya memindai dan bisa menampilkan peringatan "aplikasi tidak dikenal"
saat install. Itu wajar untuk semua APK sideload — ketuk detail lainnya
lalu install tetap. APK ini hanya membuka web panel ReactionSw dan tidak
meminta izin aneh-aneh.

## Build di GitHub Actions

Workflow `.github/workflows/build-apk.yml` di akar repo WEB_JADIBOT
mem-build APK dari folder `apk/` ini tanpa Gradle
(aapt2 + javac + d8 + zipalign + apksigner, build-tools 34.0.0):

- Push tag `apk-v<versi>` (mis. `apk-v1.2`) → APK ter-build dan jadi
  aset Release tag itu. versionCode diturunkan dari versi (1.2 → 10200).
  Push panel biasa tidak memicu workflow ini.
- Atau jalankan manual dari tab Actions (workflow_dispatch), isi
  version_name/version_code → APK jadi artifact, dan Release bila dipilih.

Tanda tangan memakai kunci rilis yang sama supaya update bisa menimpa
versi lama. Keystore ada di repo hanya dalam bentuk **terenkripsi**
(`apk/keystore.enc.b64`, AES-256-CBC + PBKDF2); workflow mendekripsinya
memakai GitHub Secrets yang pendek saja:

| Secret | Isi |
| --- | --- |
| `KEYSTORE_PASSWORD` | password keystore (sekaligus passphrase dekripsi) |
| `KEY_PASSWORD` | password kunci alias `readsw` |

Tanpa secret itu build gagal jelas — tidak diam-diam memakai kunci lain.
File terenkripsi itu aman di repo publik selama password-nya hanya ada di
Secrets.

## Build lokal

```bash
cd apk
bash build-manual.sh
# versi berikutnya:
VERSION_CODE=10200 VERSION_NAME=1.2 bash build-manual.sh
```

Butuh JDK 17, Android SDK build-tools 34.0.0 + platform android-34,
`rsvg-convert` (paket librsvg2-bin) untuk me-render ikon dari
`assets/icon.svg`, dan keystore lokal di `apk/keystore/readsw-release.keystore`
(password di `apk/keystore/keystore-pass.env`). Folder `keystore/` dan hasil
build tidak pernah ikut ter-upload — tanpa keystore itu APK update tidak
bisa dipasang menimpa versi lama, jadi jangan sampai hilang/dibagikan.

## Riwayat versi

- **v1.1** (19 Des 2026) — fix macet saat dibuka: splash memakai PNG
  biasa (`drawable-nodpi/splash_logo.png`), bukan `<bitmap>` dari ikon
  adaptive yang di Android 8+ bukan bitmap; inisialisasi WebView dibuat
  defensif. Bisa install menimpa v1.0.
- **v1.0** (19 Des 2026) — rilis awal.
