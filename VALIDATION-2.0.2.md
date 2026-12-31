# Chaty 2.0.2 candidate validation — 31 December 2026

Status: NOT RELEASED. The separate download website remains on 2.0.1.

## Scope and isolation
Changes are confined to branch chaty-2-web3 and the Chaty 2.0 services.
Original main remains at 7f78d8aca4fefbacf395b95e0da6c3731a243dfc.
No paid services were added.

## Implemented fixes
- Explicit installed MetaMask routing with browser fallback.
- Wallet bundle compatibility with Chrome 83 and compatible base64url conversion.
- Allow the WalletConnect verification iframe in the content security policy.
- Android MODIFY_AUDIO_SETTINGS and ACCESS_NETWORK_STATE permissions.
- ICE candidate pooling, native media instrumentation, official MetaMask UI tests.
- Emulator KVM setup and bounded dependency retries with branch cache writes.

## Evidence
- Android release build and lint passed: https://github.com/MAINAKRUDRA/chaty-/actions/runs/52960965939
- Backend/browser tests passed: https://github.com/MAINAKRUDRA/chaty-/actions/runs/52962191927
- Android 11/API 30: https://github.com/MAINAKRUDRA/chaty-/actions/runs/52960965920
  - Three device/security checks passed.
  - Real official MetaMask 8.23.0 pairing, SIWE signature and account creation passed using a disposable empty wallet.
  - Native media loopback failed: ICE remained new, inbound media bytes and decoded video widths were zero.
- Android 15/API 35: https://github.com/MAINAKRUDRA/chaty-/actions/runs/52962755334
  - Five tests completed; one failure, no skips.
  - Device/security tests and native media loopback passed.
  - Native media asserts actual camera/microphone capture, inbound audio/video bytes on both peer connections and decoded video on both views.
  - Real MetaMask test failed waiting for connect-button. Cause remains unresolved.
  - Earlier Android 15 run stopped on Maven HTTP 429; bounded build retry/cache changes allowed the next run to reach tests.

## Limits and release blockers
The native media test uses two peer connections inside one actual Android WebView, with a test-only HTTPS fixture and production permission handling. It does not establish successful calling between two physical phones or across cellular/restrictive NAT networks. Browser media tests use synthetic media.
No TURN relay is configured; direct connectivity is not guaranteed on every network.
The mixed Android results do not justify claiming complete wallet/call compatibility.
The signing workspace went offline. The latest unsigned APK has not been signed and published. Earlier locally signed candidates omit later changes and must not be published as this candidate.
Next work: inspect Android 15 wallet failure artifacts, resolve compatibility failures, rerun affected tests, sign the final build with the existing release certificate, update only the separate download site's APK and checksum, and verify the deployed download.
