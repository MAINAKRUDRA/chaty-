# Chaty 2.0 — separate Web3 edition

Status: preparation; not released.

- Isolated branch: chaty-2-web3. Never deploy this branch to existing Chaty services.
- Android application ID: com.chaty.web3, allowing both editions to coexist.
- Wallet login: Sign-In with Ethereum using expiring server-generated, single-use challenges. No transactions, token approvals, seed phrases or gas fees.
- Chat encryption keys remain separate from wallet signatures. Wallet ownership cannot recover lost message keys.
- Encrypted messages and call signaling stay off-chain. No public IPFS uploads or on-chain contact graph.
- Wallet addresses and connection metadata are visible to the authentication service. This is wallet-authenticated messaging, not anonymous or fully decentralized storage.
- Reown project ID configured. Live mobile wallet pairing still requires testing on the final isolated deployment.
- Deployment uses separate free Render services in the existing workspace, as authorized. Free quotas are shared.
- Existing Chaty main branch, websites, database and APK remain unchanged.
