#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
ROOT_DIR="$(cd .. && pwd)"
SDK_DIR="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
BUILD_TOOLS="$SDK_DIR/build-tools/35.0.0"
PLATFORM_JAR="$SDK_DIR/platforms/android-35/android.jar"

BUILD_DIR="$PWD/build"
GEN_DIR="$BUILD_DIR/gen"
OBJ_DIR="$BUILD_DIR/obj"
RES_ZIP="$BUILD_DIR/res.zip"
UNALIGNED_APK="$BUILD_DIR/app-unaligned.apk"
ALIGNED_APK="$BUILD_DIR/app-aligned.apk"
OUT_APK="$ROOT_DIR/SquadWar-v1.0.0.apk"
KEYSTORE="$PWD/squadwar-release.keystore"

rm -rf "$BUILD_DIR"
mkdir -p "$GEN_DIR" "$OBJ_DIR" "$PWD/res/mipmap-hdpi" "$PWD/res/mipmap-xhdpi" "$PWD/res/mipmap-xxhdpi" "$PWD/res/mipmap-xxxhdpi"

cp "$ROOT_DIR/public/icons/icon-192.png" "$PWD/res/mipmap-hdpi/ic_launcher.png"
cp "$ROOT_DIR/public/icons/icon-192.png" "$PWD/res/mipmap-xhdpi/ic_launcher.png"
cp "$ROOT_DIR/public/icons/icon-512.png" "$PWD/res/mipmap-xxhdpi/ic_launcher.png"
cp "$ROOT_DIR/public/icons/icon-512.png" "$PWD/res/mipmap-xxxhdpi/ic_launcher.png"

echo "1/6 Compiling Android resources..."
"$BUILD_TOOLS/aapt2" compile --dir "$PWD/res" -o "$RES_ZIP"

echo "2/6 Linking resources & generating R.java..."
"$BUILD_TOOLS/aapt2" link \
  -o "$UNALIGNED_APK" \
  -I "$PLATFORM_JAR" \
  --manifest "$PWD/AndroidManifest.xml" \
  --java "$GEN_DIR" \
  "$RES_ZIP"

echo "3/6 Compiling Java source..."
javac --release 11 \
  -classpath "$PLATFORM_JAR" \
  -d "$OBJ_DIR" \
  $(find "$GEN_DIR" "$PWD/src" -name '*.java')

echo "4/6 Dexing bytecode with d8..."
"$BUILD_TOOLS/d8" \
  --release \
  --min-api 24 \
  --lib "$PLATFORM_JAR" \
  --output "$BUILD_DIR" \
  $(find "$OBJ_DIR" -name '*.class')

echo "5/6 Packaging & zipaligning APK..."
python3 - "$UNALIGNED_APK" "$BUILD_DIR/classes.dex" <<'PY'
import sys, zipfile
apk_path, dex_path = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk_path, 'a', compression=zipfile.ZIP_DEFLATED) as zf:
    zf.write(dex_path, 'classes.dex')
PY

"$BUILD_TOOLS/zipalign" -f -p 4 "$UNALIGNED_APK" "$ALIGNED_APK"

if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair \
    -v \
    -keystore "$KEYSTORE" \
    -alias squadwar \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass squadwar2026 \
    -keypass squadwar2026 \
    -dname "CN=Squad War, OU=Esports, O=Squad War, L=Mumbai, S=Maharashtra, C=IN" >/dev/null 2>&1
fi

echo "6/6 Signing & verifying APK..."
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias squadwar \
  --ks-pass pass:squadwar2026 \
  --key-pass pass:squadwar2026 \
  --out "$OUT_APK" \
  "$ALIGNED_APK"

"$BUILD_TOOLS/apksigner" verify --verbose "$OUT_APK"
ls -lh "$OUT_APK"
