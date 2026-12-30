# Chaty Android preview

This is an Android WebView client for https://chaty-private.onrender.com, not a separate offline backend. Package: `com.chaty.privatechat`. Version 0.1.0 / code 1. Android 8.0+; target SDK 35. Requires an up-to-date Android System WebView.

The app restricts navigation to the Chaty HTTPS origin. It denies invalid TLS certificates and mixed content, disables file URL access, third-party cookies, debugging and Android backup. Native file export is exposed only through an AndroidX origin-scoped, main-frame-only message listener. File import/export uses Android's user-selected document picker without broad storage permissions. Microphone and camera permissions are requested only for a selected call. No phone, email, SMS or contacts permissions exist. Screenshots are disabled by FLAG_SECURE. Backgrounding ends current calls; background incoming-call delivery is not implemented.

## Build

Use JDK 17, Gradle 8.11.1, Android SDK platform 35 and build tools 35.0.0. From this directory:

```sh
gradle --no-daemon :app:assembleRelease :app:lintRelease
```

Signing is read only from environment variables:

- `CHATY_KEYSTORE`: absolute path to the private signing keystore
- `CHATY_STORE_PASSWORD`
- `CHATY_KEY_ALIAS`
- `CHATY_KEY_PASSWORD`

Without those variables, Gradle can build an unsigned release for inspection, but it cannot be installed as a signed release. Never publish an unsigned output or silently replace the release key with a debug key. Keep the original private signing backup safe: future Android updates require the same key.

The published APK and its SHA-256 are in `../download-site/`. Check its signature with `apksigner verify --verbose --print-certs FILE.apk`. The download-site build refuses to publish if the file's size or checksum doesn't match release.json.

## Test status

Compilation, Android lint, APK signature verification and package inspection are required for the preview. Physical-device file picker, recovery export/import, microphone/camera and cross-network calling still need device testing. The backend's free-host storage limits also apply to the APK. Direct calls are enabled by the remotely loaded client; they may expose public IP addresses to contacts and still need TURN on restrictive networks. Read the root SECURITY.md.
