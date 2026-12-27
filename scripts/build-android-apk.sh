#!/usr/bin/env bash
set -euo pipefail

# mad studio — Offline Capacitor Android APK Build Script
# Run on a workstation with Node.js 22+, JDK 21, and Android SDK installed.

echo "[1/5] Verifying web suite & building dist/..."
npm run verify
npm run build

echo "[2/5] Installing Capacitor packages locally (pinned outside lockfile)..."
npm install --no-save @capacitor/core @capacitor/cli @capacitor/android

echo "[3/5] Initializing / syncing Android project..."
if [ ! -d "android" ]; then
  npx cap add android
fi
npx cap copy android

echo "[4/5] Applying zero-egress network_security_config..."
mkdir -p android/app/src/main/res/xml
cat <<'EOF' > android/app/src/main/res/xml/network_security_config.xml
<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
</network-security-config>
EOF
sed -i.bak '/android.permission.INTERNET/d' android/app/src/main/AndroidManifest.xml && rm -f android/app/src/main/AndroidManifest.xml.bak || true

echo "[5/5] Compiling Android Debug APK..."
(cd android && chmod +x gradlew && ./gradlew assembleDebug)

APK_OUT="android/app/build/outputs/apk/debug/app-debug.apk"
echo "Done! Installable APK ready at: ${APK_OUT}"
sha256sum "${APK_OUT}" || shasum -a 256 "${APK_OUT}"
