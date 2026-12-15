# Security Specification: TRADE LENS Firestore Rules

## 1. Data Invariants
1. **Default Deny**: All unmatched paths in Firestore are denied (`allow read, write: if false;`).
2. **PassKey Identity & Key Integrity**: Every `/passkeys/{passkeyId}` document must have `passkeyId` matching `^[A-Z0-9_-]{4,64}$`, `data.key == passkeyId`, and `data.createdByUid == request.auth.uid` on creation.
3. **Strict Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on create; `createdAt` is immutable on update and `updatedAt == request.time`.
4. **Zero-Enumeration Privacy**: `allow list` on `/passkeys` is restricted exclusively to verified administrators (`isAdmin()`), and `allow list` on `/passkey_claims` is strictly disabled (`allow list: if false;`). Clients and admins only inspect claims via exact known `passkeyId` `get` lookups.
5. **No Client Admin Escalation**: `/admins/{uid}` cannot be created, updated, or deleted from any client SDK.
6. **Single-Device One-Time Passkey Claim**: `/passkey_claims/{passkeyId}` enforces strict create-once semantics (`!exists(/passkey_claims/$(passkeyId))`, `allow update: if false;`), requires an active non-revoked non-deleted unexpired post-reset parent passkey (`updatedAt.toMillis() >= 1797351450000`), and locks `claimedAt == request.time`. Only admins may delete a claim (e.g., on renewal or deletion).
7. **Per-PassKey User API Key Storage & Admin Revocation**: `/passkey_api_keys/{passkeyId}` stores each user's own Gemini API key(s) strictly scoped to their PassKey (requiring an active non-revoked non-deleted unexpired post-reset cloud passkey if present in `/passkeys`, or a >=8 char valid PassKey ID for offline keys), with `allow list: if false` (no scraping), strict field/size checks (`16 <= apiKey.size() <= 512` when active, or `clearedByAdmin == true && apiKey == ''` strictly limited to `isAdmin()`), and server-verified `updatedAt == request.time`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Create**: Unauthenticated user calls `setDoc(doc(db, 'passkeys', 'HACK-1234'), validPayload)`.
2. **Non-Admin Verified User Create**: Authenticated verified user whose email is `attacker@example.com` and not in `/admins` creates `/passkeys/HACK-1234`.
3. **Unverified Admin Email Spoof**: Authenticated user with `email: 'limon258144@gmail.com'` and `email_verified: false` attempts write/list on `/passkeys`.
4. **Shadow / Ghost Field Injection**: Admin creates `/passkeys/KEY-1111` with an extra field `{ isMaster: true }`.
5. **Key-ID Mismatch**: Admin creates `/passkeys/KEY-1111` with `{ key: 'KEY-2222', ... }`.
6. **Author UID Spoofing**: Admin creates `/passkeys/KEY-1111` with `createdByUid: 'someone-else'`.
7. **Forged Timestamp on Create**: Admin creates `/passkeys/KEY-1111` with client-forged `createdAt` not matching `request.time`.
8. **Immutable Field Mutation on Update**: Admin updates `createdAt` or `key` or `createdByUid` on an existing passkey.
9. **Value / Type Poisoning**: Admin updates `expiresAtMs` to a string `"never"` or `durationMs` to `10` (below 60000ms minimum).
10. **ID Poisoning / DoW String**: Anyone performs `get` or `create` with a 200-char ID or invalid characters `../admin`.
11. **Collection Enumeration / Scraping**: Unauthenticated user or non-admin calls `getDocs(collection(db, 'passkeys'))` (`list`).
12. **Privilege Escalation**: Verified user creates `/admins/{uid}` with `{ uid, role: 'admin', createdAt: serverTimestamp() }`, or a non-admin attempts to write `clearedByAdmin: true` on `/passkey_api_keys/{passkeyId}`.

