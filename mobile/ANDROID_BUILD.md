# Connected Android build

The Android project is generated from Expo and uses package ID `com.selleros.mobile`.
The connected build opens the mobile sign-in screen. Preview remains an explicit,
labeled option and uses synthetic data.

The production profile targets:

- API: `https://selleros-api-179372533510.asia-south1.run.app`
- Firebase project: `calcium-petal-480717-v4`
- Default workspace: `selleros-demo`
- Firebase emulator: disabled

Public Firebase configuration is fetched from this project's Firebase Hosting
`/__/firebase/init.json` and checked against the expected project and auth domain.
No account password, service-account file or model key is embedded in the app.
Use an existing Firebase email/password account with seller membership.

The local `mobile/.env.production.local` profile contains only:

```dotenv
EXPO_PUBLIC_APP_MODE=api
EXPO_PUBLIC_API_BASE_URL=https://selleros-api-179372533510.asia-south1.run.app
EXPO_PUBLIC_DEFAULT_SELLER_ID=selleros-demo
EXPO_PUBLIC_FIREBASE_PROJECT_ID=calcium-petal-480717-v4
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=calcium-petal-480717-v4.firebaseapp.com
EXPO_PUBLIC_FIREBASE_USE_EMULATOR=false
```

The profile is ignored by git. A fresh checkout needs that file before building.

## Build on Windows

From `D:\SellerOS`, in a normal PowerShell / Cloud SDK terminal:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-mobile-apk.ps1
```

The script requires Node dependencies, JDK 21, the Android SDK and network access
for Gradle/Android dependencies. It runs mobile verification, validates the
Gradle wrapper and creates a standalone signed **internal release APK** with its
JavaScript bundled. Metro is not needed to use that APK.

Output after a successful build: `.local/artifacts/SellerOS-internal.apk`.
No file at that path should be called a completed APK until the build succeeds.

Private signing material is created under `%LOCALAPPDATA%\SellerOS\signing`,
outside the repository. Back up that directory privately to preserve update
compatibility. It is not a Play Store upload credential or store submission.

Build credentials are passed by environment variables rather than committed
Gradle passwords. The config plugin preserves release signing when Android
sources are regenerated. Release cleartext network traffic and Android backups
are disabled. Unused audio-recording and overlay permissions are removed.

## Verification limits

### Windows native object paths

The installed Expo root plugin defaults `CMAKE_OBJECT_PATH_MAX` to 1024, while
SDK CMake 3.22.1's Ninja rejects long Windows paths. The APK builder now passes
`-Pexpo.android.cmakeObjectPathMax=250`. The Expo config plugin writes the same
setting when native sources are regenerated. CMake can then hash long source
paths without disabling the native architecture or changing dependencies.

The generated ARM64 app graph was checked: 71 object paths, maximum 236
characters, with the formerly failing gesture-handler path reduced to 227.
Plugin preservation/idempotence and release-signing regression checks passed.
The installed Ninja also compiled the exact formerly failing C++ object
successfully using its shortened name.
An offline build progressed through native library compilation but stopped on
uncached `androidx.collection:collection-ktx:1.1.0` and
`androidx.resourceinspection:resourceinspection-annotation:1.0.1` artifacts.
Use the normal-terminal command above without `-Offline` to download missing
dependencies. Existing SDK and Gradle caches are retained; do not run `clean`.

Gradle 9.4.1 downloaded successfully after using the environment's standard HTTPS
proxy; TLS verification stayed enabled. Shared React Native/Expo build modules
compiled. The build then stopped because network policy blocked
`https://dl.google.com:443`. No installable APK was produced.

The SDK was staged at `D:\SellerOS\.local\android-sdk`. An internal signing key
and its metadata were backed up outside git at
`C:\Users\KKT\AppData\Local\Temp\SellerOS-private-signing`. Move that directory
to a private permanent backup before clearing temporary files. Do not share its
contents or commit them. Reuse this key for compatible app updates.

Resume from a normal terminal using the prepared SDK and signing key:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-mobile-apk.ps1 -SdkPath "D:\SellerOS\.local\android-sdk" -SigningDirectory "C:\Users\KKT\AppData\Local\Temp\SellerOS-private-signing"
```

Downloaded Gradle dependencies are cached under `.local/gradle`. The script removes
the exact legacy loopback proxy block left by the old builder while preserving
unrelated settings. An existing unauthenticated HTTP `HTTPS_PROXY`, if supplied,
is used only for that invocation through JVM/Gradle flags; no proxy address is
saved to `gradle.properties`. Without it, the builder adds no proxy override.
It never disables TLS verification. A normal terminal must reach official Android/Maven
dependency servers. The final APK must still pass signature and device checks.

Backend health is checked separately from authentication. A successful health
response does not prove a real account login, physical-device image upload,
payment matching or dispatch approval. Those need authenticated device acceptance.
