#!/usr/bin/env bash
# Builds and signs the Navitune TV APK without Gradle (aapt2 + javac + d8 + apksigner).
#
# Requirements: JDK 17+, Python 3 and the Android SDK with build-tools 35.0.0 and platforms;android-35.
# Works on Linux, macOS and Windows (Git Bash).
#
# Signing key: $NAVITUNE_KEYSTORE (default ~/.android/navitune-tv.keystore) with its password in
# $NAVITUNE_KEYSTORE.pass. Both are created on the first run and must never be committed.
# Updates must be signed with the same key, otherwise Android refuses to install them over the old app.
#
# Usage: ./build.sh   ->   build/navitune-tv.apk
set -euo pipefail
cd "$(dirname "$0")"

case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) WIN=1; EXE=.exe; BAT=.bat ;; *) WIN=0; EXE=; BAT= ;; esac
if [ -z "${ANDROID_HOME:-}" ]; then
    if [ "$WIN" = 1 ]; then ANDROID_HOME="$LOCALAPPDATA/Android/Sdk"; else ANDROID_HOME="$HOME/Android/Sdk"; fi
fi
BT="$ANDROID_HOME/build-tools/${BUILD_TOOLS:-35.0.0}"
JAR="$ANDROID_HOME/platforms/android-35/android.jar"
PY="$(command -v python3 || command -v python)"
KS="${NAVITUNE_KEYSTORE:-$HOME/.android/navitune-tv.keystore}"
PASS="$KS.pass"

# Native paths for Windows tools; a no-op elsewhere.
p() { if [ "$WIN" = 1 ]; then cygpath -w "$1"; else printf '%s' "$1"; fi; }
run_bat() { if [ "$WIN" = 1 ]; then cmd //c "$@"; else "$@"; fi; }

rm -rf build && mkdir -p build/gen build/classes build/dex

"$BT/aapt2$EXE" compile --dir res -o build/res.zip
"$BT/aapt2$EXE" link -o build/base.apk -I "$(p "$JAR")" --manifest AndroidManifest.xml \
    --java build/gen build/res.zip

javac -source 8 -target 8 -Xlint:-options -encoding UTF-8 -bootclasspath "$(p "$JAR")" \
    -d build/classes $(find src build/gen -name '*.java')

run_bat "$(p "$BT/d8$BAT")" --release --min-api 21 --lib "$(p "$JAR")" \
    --output "$(p build/dex)" $(find build/classes -name '*.class' | while read -r f; do p "$f"; done)

"$PY" - <<'PYEOF'
import shutil, zipfile
shutil.copy('build/base.apk', 'build/unsigned.apk')
with zipfile.ZipFile('build/unsigned.apk', 'a', zipfile.ZIP_DEFLATED) as z:
    z.write('build/dex/classes.dex', 'classes.dex')
PYEOF

"$BT/zipalign$EXE" -f 4 build/unsigned.apk build/aligned.apk

if [ ! -f "$KS" ]; then
    mkdir -p "$(dirname "$KS")"
    "$PY" -c "import secrets; print(secrets.token_urlsafe(24))" > "$PASS"
    keytool -genkeypair -keystore "$(p "$KS")" -alias navitune-tv -keyalg RSA -keysize 2048 -validity 36500 \
        -storepass "$(cat "$PASS")" -keypass "$(cat "$PASS")" -dname "CN=Navitune TV" >/dev/null
fi
run_bat "$(p "$BT/apksigner$BAT")" sign --ks "$(p "$KS")" --ks-key-alias navitune-tv \
    --ks-pass "file:$(p "$PASS")" --out "$(p build/navitune-tv.apk)" "$(p build/aligned.apk)"
run_bat "$(p "$BT/apksigner$BAT")" verify "$(p build/navitune-tv.apk)"
ls -la build/navitune-tv.apk
