# Security model and release limits

This is an experimental application, not an independently audited secure messenger. Do not use it for high-risk communications.

## Identity and encryption

A browser generates an ECDH P-256 keypair through Web Crypto. A full ID is `ct_` followed by the base64url SHA-256 of the raw public key. The client verifies this binding when encrypting and decrypting. Share and compare full IDs through an authenticated independent channel; names are editable descriptions with no assurance.

One-to-one messages use a static ECDH-derived AES-256-GCM key and a fresh 96-bit random nonce for each envelope. The authenticated data binds the protocol version, message UUID, sender, recipient, kind and requested TTL. The server assigns receipt/expiry timestamps and sequential inbox cursors. It does not validate plaintext or possess decryption keys. This is standard API integration, not a new cryptographic primitive, and is not equivalent to an audited messaging protocol. Static keys mean **no forward secrecy or post-compromise security**. Compromised private keys expose retained past and future ciphertext. Migration to a maintained, reviewed messaging protocol is a prerequisite for a high-security release.

Private keys and a separate random 256-bit account authentication secret are sealed in a local vault using AES-256-GCM. The wrapping key uses PBKDF2-SHA-256 with 600,000 iterations and a random 128-bit salt. The passphrase stays on the device. Keys are exportable for encrypted recovery, so unlocked browser memory is sensitive. The server receives the random authentication secret over HTTPS at registration/login and stores only its SHA-256 hash. Password guessing does not recover that random server-side secret; weak vault passphrases still weaken stolen backup protection. No email/password-reset mechanism exists.

A stolen server authentication secret/session permits account impersonation to the API and destructive account actions, although it does not itself disclose the private ECDH key. Client compromise, malicious extensions, endpoint malware and a malicious server serving changed JavaScript can defeat confidentiality. CSP and safe text rendering reduce browser risk but cannot remove the web-delivery trust assumption.

## Metadata and availability

The server knows public IDs, display names, contact relationships, message sizes, times and sender/recipient relationships. Infrastructure providers may log IP addresses even though the application has no access logger. Rate limiting temporarily tracks network identifiers in process memory. TLS protects transport but does not provide anonymity. No promise of being untraceable is made.

The service has in-process IP limits, a per-account outgoing storage quota and a contact limit. These are preview protections, not distributed abuse prevention or DDoS protection. SQLite is single-instance. Backup/restore operational procedures, monitoring and a durable database are not deployed in the zero-cost preview. All free-render server data can be lost on restart. Device vaults do not recreate those records. Empty databases also remove ID ownership registrations; use new identities after preview resets.

## Calls

Calls use WebRTC DTLS-SRTP plus encrypted application signaling. Direct calling is enabled by default (`iceTransportPolicy: all`) with STUN discovery; contacts can see each other's public IP addresses, and STUN/network providers see connection metadata. Media encryption is unchanged. Some NATs/firewalls require a TURN relay, so enabling direct calls does not guarantee connectivity. Optional TURN configuration provides fallback. Setting `CALL_CONNECTION_MODE=relay` restricts all calls to relays and fails closed when no TURN configuration exists.

The remote contact can record media. The code has not completed real-device/cross-network media testing and has no native background call wake-up. TURN credentials, when configured, expire after one hour and can limit long calls/reconnections.

## Expiry, deletion and recovery

Ciphertext is logically removed after expiry (cleanup every minute) and no longer returned by the API. Signal envelopes expire after two minutes. Deleting an account cascades server rows and clears the local vault through this UI. SQLite WAL files, hosting backups and recipient devices can retain copies. These controls are not guaranteed forensic erasure. A recipient can save plaintext/screenshots. Recovery files contain encrypted keys and account authentication material; store them privately. There is no server key escrow. Multiple browsers can import a vault but coordinated device management/synchronization is not implemented.

## Release prerequisites

Independent security review; adoption of a maintained audited messaging protocol; durable storage and tested recovery; abuse controls; authenticated device management/key rotation; real cross-network call tests; accessibility and load testing; appropriate privacy and retention disclosures. Group messaging, decentralization and fully native messaging clients require separate implementation.

Report suspected vulnerabilities privately to the repository owner; do not put private keys, recovery files, passphrases or message contents in public issues.

## Android preview and installed web app

The Android wrapper serves the same remote application, so its web-delivery trust assumption is unchanged. The native app rejects invalid TLS certificates and cleartext traffic, disables backup and debugging, scopes its download bridge to the exact HTTPS origin/main frame, and only exports to user-selected documents. The signing key is kept outside the repository; only the signed APK and public certificate fingerprint are published. Update trust depends on preserving that private signing key. FLAG_SECURE prevents normal Android screenshots but does not protect a compromised device or external photography. Physical-device behavior still requires validation. The iPhone option is an installed Safari web app with no native IPA distribution; its service worker caches only the public offline page and stylesheet.
