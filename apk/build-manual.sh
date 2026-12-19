#!/bin/bash
# Build APK ReactionSw tanpa Gradle: aapt2 + javac + d8 + zipalign + apksigner
# dari Android SDK build-tools 34.0.0, compile terhadap android.jar API 34,
# minSdk 21, targetSdk 28 (HP Wily Android 10).
#
# Jalan di dua tempat:
# - Lokal (VM): toolchain dari ~/workspace/muse-multi/tools, keystore lokal
#   keystore/readsw-release.keystore + password keystore/keystore-pass.env.
# - GitHub Actions: JDK + Android SDK dari runner (ANDROID_HOME/ANDROID_SDK_ROOT),
#   keystore hasil dekripsi apk/keystore.enc.b64 oleh workflow ke file
#   sementara, password dari environment KS_PASS/KEY_PASS. Keystore asli
#   TIDAK PERNAH masuk repo — hanya bentuk terenkripsinya.
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/workspace/muse-multi/tools/android-sdk}}"
BT="$SDK/build-tools/34.0.0"
if [ -z "$JAVA_HOME" ] && [ -d "$HOME/workspace/muse-multi/tools/jdk-17.0.21.1+2" ]; then
  JAVA_HOME="$HOME/workspace/muse-multi/tools/jdk-17.0.21.1+2"
fi
export JAVA_HOME PATH="$JAVA_HOME/bin:$PATH"
ANDROID_JAR="$SDK/platforms/android-34/android.jar"
BUILD_DIR="$ROOT/build-manual"
VERSION_CODE="${VERSION_CODE:-2}"
VERSION_NAME="${VERSION_NAME:-1.1}"
OUT="$ROOT/output/ReactionSw-v$VERSION_NAME.apk"
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex" "$ROOT/output"

echo "== 0. ikon PNG dari assets/icon.svg (bila belum ada) =="
# Repo hanya menyimpan SVG sumber (teks); PNG ikon di-render saat build.
render_icon() { # <ukuran> <tujuan>
  if [ ! -f "$2" ]; then
    mkdir -p "$(dirname "$2")"
    rsvg-convert -w "$1" -h "$1" "$ROOT/assets/icon.svg" -o "$2"
  fi
}
if [ ! -f "$ROOT/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" ]; then
  if ! command -v rsvg-convert >/dev/null 2>&1; then
    echo "ERROR: ikon PNG belum ada dan rsvg-convert tidak ditemukan."
    echo "Install librsvg2-bin (Actions melakukannya otomatis), lalu ulangi."
    exit 1
  fi
  RES="$ROOT/app/src/main/res"
  for spec in "mdpi 48" "hdpi 72" "xhdpi 96" "xxhdpi 144" "xxxhdpi 192"; do
    set -- $spec
    render_icon "$2" "$RES/mipmap-$1/ic_launcher.png"
    render_icon "$2" "$RES/mipmap-$1/ic_launcher_round.png"
  done
  render_icon 432 "$RES/drawable/ic_launcher_foreground.png"
  render_icon 240 "$RES/drawable-nodpi/splash_logo.png"
fi

echo "== 1. aapt2 compile resources =="
"$BT/aapt2" compile --dir "$ROOT/app/src/main/res" -o "$BUILD_DIR/compiled.zip"

echo "== 2. aapt2 link (minSdk 21, targetSdk 28, v$VERSION_NAME) =="
"$BT/aapt2" link -o "$BUILD_DIR/app-unaligned.apk" \
  --manifest "$ROOT/app/src/main/AndroidManifest.xml" \
  -I "$ANDROID_JAR" \
  --java "$BUILD_DIR/gen" \
  --auto-add-overlay \
  --min-sdk-version 21 --target-sdk-version 28 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  "$BUILD_DIR/compiled.zip"

echo "== 3. javac =="
find "$BUILD_DIR/gen" -name '*.java' > "$BUILD_DIR/sources.txt"
javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$ANDROID_JAR" \
  -cp "$ANDROID_JAR" \
  -d "$BUILD_DIR/classes" \
  @"$BUILD_DIR/sources.txt" \
  "$ROOT/app/src/main/java/my/id/readsw/app/MainActivity.java"

echo "== 4. d8 -> classes.dex =="
cd "$BUILD_DIR/classes" && jar cf "$BUILD_DIR/classes.jar" . && cd "$BUILD_DIR"
"$BT/d8" --release --lib "$ANDROID_JAR" --output "$BUILD_DIR/dex" "$BUILD_DIR/classes.jar"

echo "== 5. tambah classes.dex ke APK =="
python3 - "$BUILD_DIR/app-unaligned.apk" "$BUILD_DIR/dex/classes.dex" <<'EOF'
import sys, zipfile
apk, dex = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk, 'a', zipfile.ZIP_DEFLATED) as z:
    z.write(dex, 'classes.dex', compress_type=zipfile.ZIP_STORED)
print("classes.dex ditambahkan")
EOF

echo "== 6. zipalign =="
"$BT/zipalign" -f 4 "$BUILD_DIR/app-unaligned.apk" "$BUILD_DIR/app-aligned.apk"

echo "== 7. apksigner sign =="
KS="${KEYSTORE_PATH:-$ROOT/keystore/readsw-release.keystore}"
# Salinan lokal di repo panel: keystore asli tetap di ~/workspace/readsw-apk.
if [ ! -f "$KS" ] && [ -f "$HOME/workspace/readsw-apk/keystore/readsw-release.keystore" ]; then
  KS="$HOME/workspace/readsw-apk/keystore/readsw-release.keystore"
fi
if [ ! -f "$KS" ]; then
  echo "ERROR: keystore belum ada: $KS"
  echo "Di GitHub Actions, workflow mendekripsi apk/keystore.enc.b64 memakai secret KEYSTORE_PASSWORD."
  echo "Tanpa keystore yang sama, APK tidak bisa install menimpa versi lama."
  exit 1
fi
PASS_ENV="$ROOT/keystore/keystore-pass.env"
[ -f "$PASS_ENV" ] || PASS_ENV="$HOME/workspace/readsw-apk/keystore/keystore-pass.env"
if [ -z "$KS_PASS" ] && [ -f "$PASS_ENV" ]; then
  # shellcheck disable=SC1091
  source "$PASS_ENV"
fi
if [ -z "$KS_PASS" ] || [ -z "$KEY_PASS" ]; then
  echo "ERROR: password keystore kosong (KS_PASS/KEY_PASS)."
  echo "Di GitHub Actions, isi secret KEYSTORE_PASSWORD dan KEY_PASSWORD."
  exit 1
fi
"$BT/apksigner" sign --ks "$KS" --ks-pass "pass:$KS_PASS" --key-pass "pass:$KEY_PASS" \
  --ks-key-alias "${KEY_ALIAS:-readsw}" \
  --out "$OUT" "$BUILD_DIR/app-aligned.apk"

echo "== 8. verifikasi =="
"$BT/apksigner" verify --verbose --print-certs "$OUT"
"$BT/aapt2" dump badging "$OUT"
ls -lh "$OUT"
sha256sum "$OUT"
echo "BUILD OK: $OUT"
