# mad studio — Capacitor Android APK Companion Spec (Offline)

**Verification Status**: **`UNVERIFIED / NOT_FOUND`** *(Android SDK, JDK, Gradle, and signing keystore are not present in this Linux web container. Do not treat the APK binary as built or signed until executed on an operator workstation with recorded outputs and date.)*

## 1. Runtime & Transfer Posture

- **Zero Runtime Egress**: Target app runs offline without `android.permission.INTERNET` in production manifests.
- **No Ambient LAN / mTLS Sync**: Companion device transfer defaults strictly to **local-only / USB / manual file import & export** via Android Storage Access Framework (SAF) on explicit user action. Zero open ports, zero mDNS listeners.
- **Hardened WebView Config (`capacitor.config.json`)**:
  - `appId`: `app.madstudio.atelier`
  - `server.cleartext`: `false`
  - `server.allowNavigation`: `[]`
  - `android.allowMixedContent`: `false`
  - `android.webContentsDebuggingEnabled`: `false`

## 2. Minimal `AndroidManifest.xml` Baseline (External Workstation)

Omit `INTERNET`, `ACCESS_FINE_LOCATION`, `RECORD_AUDIO`, `CAMERA`, `READ_CONTACTS`, and broad storage permissions (`READ_EXTERNAL_STORAGE` / `MANAGE_EXTERNAL_STORAGE`). Rely solely on user-initiated SAF pickers. Set:

```xml
<application
  android:allowBackup="false"
  android:debuggable="false"
  android:usesCleartextTraffic="false"
  android:networkSecurityConfig="@xml/network_security_config">
```

## 3. Minimal `res/xml/network_security_config.xml`

```xml
<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
</network-security-config>
```

## 4. Operator Workstation Build & Signing Procedure

Run outside this web container on a secured developer workstation with Node/Bun, JDK, and Android SDK installed:

1. Verify web bundle & tests first: `npm run verify && npm run build`.
2. Add Capacitor core/CLI/Android packages (pin exact versions in lockfile; run `bun audit` immediately afterward).
3. Sync web output: `npx cap add android && npx cap copy android`.
4. Apply the minimal `AndroidManifest.xml` and `network_security_config.xml` above.
5. Configure Keystore AES-256-GCM wrapping for local snapshots inside app-private storage (verify at rest).
6. Build & sign release APK using APK Signature Scheme v2/v3 with a keystore stored **outside VCS** (never hardcode passwords or commit `.jks`/`.keystore` files).
7. Record `apksigner verify --verbose`, `sha256sum app-release.apk`, manifest permission dump (`aapt dump permissions`), and verification date before distributing.
