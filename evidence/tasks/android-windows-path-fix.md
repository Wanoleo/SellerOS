# Android Windows path-limit repair

- Trigger: Ninja 3.22.1 SDK tool rejected gesture-handler's native object path over 260 characters.
- Root cause: installed Expo root plugin sets `CMAKE_OBJECT_PATH_MAX=1024` by default.
- Fix: builder passes `-Pexpo.android.cmakeObjectPathMax=250`; current generated Gradle properties and the Expo config plugin preserve the same limit. CMake hashes long object paths.
- Kept dependency versions, both ARM architectures, release signing, SDK caches and application behavior unchanged.
- Added an optional `-Offline` builder flag for explicit cache-only builds.

## Verification

- Native config regression checks passed: setting preservation, idempotence and internal release signing.
- Existing proxy regression checks passed. Plugin ESLint and `git diff --check` passed.
- Offline Gradle native configuration succeeded. CMake regeneration with the final 250 limit succeeded without the path-budget warning produced by the preliminary 240 setting.
- Final ARM64 graph: 71 object paths, longest 236 characters, zero at or above 260. Former failing object is now 227 characters; machine-readable evidence: `evidence/audit/android-native-path-check.json`.
- Invoked the installed Ninja directly on the formerly failing object. Its C++ compilation completed successfully (exit 0).
- Full offline assembly progressed through native library builds, then stopped because `androidx.collection:collection-ktx:1.1.0` and `androidx.resourceinspection:resourceinspection-annotation:1.0.1` were not cached. No missing dependencies were fetched through an alternate route.
- No APK exists yet. Full assembly, signature verification and authenticated device acceptance remain pending. Resume the normal-terminal build without `-Offline`; do not clean caches.
