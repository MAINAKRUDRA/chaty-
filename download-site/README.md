# Chaty download site

Static HTML/CSS/JavaScript served separately from the Chaty backend. The publish directory is `download-site`; the build command is `node scripts/verify-downloads.mjs` from the repository root. There are no build-time dependencies or external analytics scripts.

The download button reads `release.json`, checks for a released Android entry, and verifies that the referenced same-origin APK exists and has the expected content length before displaying. Full SHA-256 validation runs at build time; the displayed checksum lets users verify their downloaded file independently. The APK is signed with Chaty's private release key, which is not stored in this public repository.

The iPhone card links to Safari Add to Home Screen instructions. It does not claim to provide a signed IPA or an App Store release.

To publish an update: use the same Android signing key, increment versionCode/versionName, build and verify with apksigner, add the versioned APK, update size/hash/certificate fields in release.json, run the verification script, then commit those changes together. Retain old APKs only when needed; do not publish the signing keystore or password.
