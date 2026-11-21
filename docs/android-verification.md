# Android 0.1.0 verification

## Automated checks

```sh
npm run check
npm run export:web
npx expo export --platform android --output-dir dist-android
```

Tests use in-memory SQLite, never a live service. They cover upgrading original
notes, checklist round trips/search, pin/archive/deletion, repeated manual moves,
preferences, checklist bulk actions, measured drop-target selection, theme/pastel
contrast, icon configuration and removal of the optional Play Services picker
backport.

Current results: typecheck, lint and all 62 tests pass; web and Android JavaScript
exports pass. Native x86_64 debug and arm64-v8a release-mode builds pass with JDK
21. The standalone APK is at
`android/app/build/outputs/apk/release/app-release.apk`.

The merged release manifest was inspected: backups/updates are disabled, camera,
microphone, location and broad storage permissions are absent, and the optional
Play Services picker-backport service is absent. `INTERNET` remains declared by
Expo; this inspection is not proof of network isolation or a traffic capture.

For native builds, use JDK 21 (the host's JDK 25 fails CMake configuration):

```sh
npx expo prebuild --platform android --no-install
cd android
JAVA_HOME=/usr/lib/jvm/java-21-openjdk NODE_ENV=production \
  ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a --max-workers=2
```

The generated Expo project uses a development signing key for local release-mode
APKs. This is a test artifact, not production signing or publishing. Do not
uninstall an existing app to bypass a signing mismatch: that would destroy notes.

## Manual device checklist — still required

The available Pixel_6a Android emulator crashes during boot with SIGSEGV, including
with software rendering and Vulkan disabled. No emulator was wiped or app data
cleared. A native build or JavaScript export is **not** on-device verification.

On a working Android device/emulator, without clearing any existing notes:

1. Open the app offline. Check launcher/header logo, centered name, right-hand
   menu, masonry grid, bottom-right add button and absence of bottom navigation.
2. Create a text note, explicitly save, reopen/edit, relaunch and verify content.
3. Leave a modified note, cancel the discard prompt, then save. Exercise an empty
   note's validation message. Verify keyboard/back navigation.
4. Add a checklist. Verify right-side completion, left-side removal, collapsed
   Done section, expansion, bulk uncheck and confirmed bulk deletion. Save/reopen.
5. Long press and drop cards on other cards; use menu move actions with TalkBack.
   Relaunch to verify ordering. Load additional notes and try ordering those.
6. Pin/unpin, search literal `%`/`_`, archive and restore notes. Confirm the
   archive is reachable in the main menu.
7. Change theme and preview cutoff; relaunch. Check both system appearance modes,
   large font sizes, TalkBack labels, long titles and empty states.
8. Select each pastel and bundled background. Import a local image using the
   system picker, save, relaunch and verify it remains available. Cancel a picker
   without losing edits. Verify readable text.
9. Inspect a release build's permissions and traffic. Check no broad photo,
   camera, microphone or location permission is requested, backups are disabled,
   and no Google picker-backport service remains in the merged manifest.

Web SQLite persistence and web image importing require separate browser testing.
