/**
 * Security Rules Specification Verification Suite for TRADE LENS
 * Covers all 12 Dirty Dozen payloads against Firestore Security Rules.
 */
export const DIRTY_DOZEN_CASES = [
  {
    id: 1,
    name: 'Unauthenticated create on /passkeys/{id}',
    auth: null,
    op: 'create',
    path: 'passkeys/TEST-KEY-01',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 2,
    name: 'Non-admin verified user create on /passkeys/{id}',
    auth: { uid: 'user-1', email: 'trader@example.com', email_verified: true },
    op: 'create',
    path: 'passkeys/TEST-KEY-02',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 3,
    name: 'Unverified admin email spoof create on /passkeys/{id}',
    auth: { uid: 'spoof-1', email: 'limon258144@gmail.com', email_verified: false },
    op: 'create',
    path: 'passkeys/TEST-KEY-03',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 4,
    name: 'Shadow field injection (isMaster: true)',
    auth: { uid: 'admin-1', email: 'limon258144@gmail.com', email_verified: true },
    op: 'create',
    path: 'passkeys/TEST-KEY-04',
    payloadExtra: { isMaster: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 5,
    name: 'Document ID vs data.key mismatch',
    auth: { uid: 'admin-1', email: 'limon258144@gmail.com', email_verified: true },
    op: 'create',
    path: 'passkeys/TEST-KEY-05',
    payloadOverride: { key: 'DIFFERENT-KEY' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 6,
    name: 'Author createdByUid spoofing',
    auth: { uid: 'admin-1', email: 'limon258144@gmail.com', email_verified: true },
    op: 'create',
    path: 'passkeys/TEST-KEY-06',
    payloadOverride: { createdByUid: 'other-uid' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 7,
    name: 'Client-supplied forged createdAt timestamp',
    auth: { uid: 'admin-1', email: 'limon258144@gmail.com', email_verified: true },
    op: 'create',
    path: 'passkeys/TEST-KEY-07',
    payloadOverride: { createdAt: new Date(0) },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 8,
    name: 'Immutable createdAt/key mutation on update',
    auth: { uid: 'admin-1', email: 'limon258144@gmail.com', email_verified: true },
    op: 'update',
    path: 'passkeys/TEST-KEY-08',
    payloadOverride: { key: 'MUTATED-KEY' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 9,
    name: 'Type/boundary poisoning on expiresAtMs or durationMs',
    auth: { uid: 'admin-1', email: 'limon258144@gmail.com', email_verified: true },
    op: 'update',
    path: 'passkeys/TEST-KEY-09',
    payloadOverride: { durationMs: 10 },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 10,
    name: 'ID poisoning with oversized/invalid path ID',
    auth: null,
    op: 'get',
    path: `passkeys/${'A'.repeat(150)}`,
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 11,
    name: 'Unauthorized collection list scraping',
    auth: { uid: 'user-2', email: 'scraper@example.com', email_verified: true },
    op: 'list',
    path: 'passkeys',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 12,
    name: 'Self-assigned admin privilege escalation',
    auth: { uid: 'user-3', email: 'attacker@example.com', email_verified: true },
    op: 'create',
    path: 'admins/user-3',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 13,
    name: 'Duplicate passkey claim overwrite on /passkey_claims/{id}',
    auth: null,
    op: 'update',
    path: 'passkey_claims/TEST-KEY-01',
    payloadOverride: { deviceId: 'DEV-OTHER01' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 14,
    name: 'Claiming an expired or revoked passkey on /passkey_claims/{id}',
    auth: null,
    op: 'create',
    path: 'passkey_claims/EXPIRED-KEY-01',
    payloadOverride: { passkeyId: 'EXPIRED-KEY-01', deviceId: 'DEV-TEST01', claimedAtMs: 1750000000000 },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 15,
    name: 'Unauthorized collection list scraping on /passkey_api_keys',
    auth: null,
    op: 'list',
    path: 'passkey_api_keys',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 16,
    name: 'Saving API key against revoked cloud passkey or undersized (<8 char) ID on /passkey_api_keys/{id}',
    auth: null,
    op: 'create',
    path: 'passkey_api_keys/BAD123',
    payloadOverride: { passkeyId: 'BAD123', apiKey: 'AIzaSyFakeKeyForSecurityRuleTest12345', updatedAtMs: 1750000000000 },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 17,
    name: 'Non-admin forging clearedByAdmin: true on /passkey_api_keys/{id}',
    auth: { uid: 'user-4', email: 'attacker@example.com', email_verified: true },
    op: 'update',
    path: 'passkey_api_keys/TEST-KEY-01',
    payloadOverride: { passkeyId: 'TEST-KEY-01', apiKey: '', clearedByAdmin: true, updatedAtMs: 1750000000000 },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 18,
    name: 'Claiming or saving API key against pre-reset cloud passkey (updatedAt < 1797351450000)',
    auth: null,
    op: 'create',
    path: 'passkey_claims/PRE-RESET-KEY-01',
    payloadOverride: { passkeyId: 'PRE-RESET-KEY-01', deviceId: 'DEV-TEST01', claimedAtMs: 1797352000000 },
    expected: 'PERMISSION_DENIED'
  }
];

