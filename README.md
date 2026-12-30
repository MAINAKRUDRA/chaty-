# Chaty

Private-ID messaging web app. No phone number or email signup. **Experimental 0.1 preview, not an audited or untraceable WhatsApp replacement.**

## Implemented

- Random client-generated identities with full, public-key-bound IDs. Requests must be accepted before messaging or calls.
- Browser-side encryption for one-to-one messages, small attachments and WebRTC signaling; server stores ciphertext.
- Locally encrypted identity vault and encrypted recovery-file export/import. The vault passphrase never goes to the server.
- Mobile-friendly interface, contact filtering, blocking, logout and account deletion.
- Message expiry after 1 hour, 1 day or 7 days; 384 KB attachment limit and 20 MB per-sender ciphertext quota.
- Voice/video calling using WebRTC and encrypted signaling. **Direct connections are enabled** with public STUN discovery; TURN is optional fallback for restrictive networks.
- SQLite storage, parameterized queries, secure production cookies, origin validation, CSP and request limits. No application access logging, external fonts, ad trackers or analytics.

## Run locally

Requires Node.js 24.

```sh
npm ci
npm start
# Open http://localhost:3000
npm test
npx playwright install --with-deps chromium
npm run test:browser
```

Two browser profiles represent two users. Create an identity in each, save both recovery files, copy one full ID into the other's request dialog, accept, then chat. To use an existing local Chromium: `CHROMIUM_PATH=/usr/bin/chromium npm run test:browser`.

No bundler or CDN scripts are required. The server listens on `0.0.0.0:$PORT`. Health: `/healthz`. Environment settings are in `.env.example`; use your host's environment settings, or `node --env-file=.env server.js` locally. Do not commit credentials.

## Free Render preview

Use a **free Node web service**, branch `main`, build `npm ci --omit=dev`, start `npm start`, health path `/healthz`, region Singapore. Set `NODE_ENV=production`, `NODE_VERSION=24`, `PREVIEW_MODE=true`. The app uses Render's `RENDER_EXTERNAL_URL` for the allowed origin. A custom domain needs an explicit matching `APP_ORIGIN`.

**Render's free local filesystem is ephemeral. Accounts, contact requests and messages can disappear on redeploy/restart.** The UI displays this limitation. Your recovery file retains your keys, but it cannot restore deleted server accounts or history. After a reset, this preview requires a new identity and new requests. Free services also sleep and are not suitable for reliable incoming/background calls. No paid service, disk, database or relay is required to run this demo.

For durable operation, use a persistent host/disk or implement and connect an external database. This repository does not mislabel ephemeral storage as permanent. No always-free durable database or TURN allocation has been provisioned.

## Calling

Direct calling is enabled by default (`CALL_CONNECTION_MODE=direct`). Both web and Android clients receive `iceTransportPolicy: all` and public STUN discovery servers. Your contact can learn your public IP address, and STUN/network providers observe connection metadata. Media remains encrypted by WebRTC DTLS-SRTP and application signaling remains encrypted. STUN does not guarantee connectivity through every NAT/firewall.

`STUN_URLS` accepts comma-separated STUN URLs. To add relay fallback, configure `TURN_URLS` (comma-separated `turn:` / `turns:` URLs) and `TURN_SECRET` for a coturn-compatible REST credential service. Credentials expire after one hour. The shared TURN secret never goes to the client. No paid relay has been provisioned. To disallow direct connections again, set `CALL_CONNECTION_MODE=relay`; this mode refuses calls without a configured relay. Test media on two real devices and networks before relying on calls.

## Security and scope

Read [SECURITY.md](SECURITY.md) before real use. Encryption uses standard Web Crypto primitives, but this application's messaging construction has not received an independent audit. It does **not** implement Signal's Double Ratchet, forward secrecy, post-compromise recovery, key rotation or post-quantum protection. Full ID verification is necessary; display names are not verified identities.

The server and hosting/network providers can observe metadata. The server serves the JavaScript and must be trusted not to replace it. Expiry/deletion cannot erase recipient copies or backups. This is a centralized preview: no blockchain, wallet, Tor integration, decentralized routing, groups, status stories, push notifications, native iOS app, multi-device sync or complete WhatsApp feature parity is claimed.

## Validation

`npm test`: identity recovery, encrypted message round trips, identity binding, contact consent, mailbox isolation, stored ciphertext, expiry, blocking, CSRF origin checks, login/logout/deletion and local database persistence. Browser tests cover two independent users, requests, text, attachment, recovery download, logout/unlock and mobile layout. Real-device and cross-network media tests remain pending.

## Android and iPhone installation (0.1.0)

A separate download website is maintained in `download-site/`. The signed Android preview APK, its SHA-256 and signing certificate fingerprint are published there. Native Android source is in [android/](android/README.md). It uses the existing online backend; installing the APK does not remove preview limitations. No automatic Android update installer is included.

For iPhone, open the Chaty web app in Safari, choose **Share → Add to Home Screen**, enable **Open as Web App** if offered, and tap **Add**. This is a free installed web app, not an IPA or App Store release. A web manifest, app icons and a non-sensitive offline fallback are included. API responses and messages are never cached by the service worker. Save your recovery file before switching browser contexts.
