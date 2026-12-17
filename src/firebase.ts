import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { PassKeyRecord } from './types/trading';
import { PASSKEY_RESET_CUTOFF_MS } from './utils/passkeyStorage';

export const ADMIN_BOOTSTRAP_EMAIL = 'limon258144@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PUBLIC_CONFIG = {
  projectId: firebaseConfig.projectId,
  databaseId: firebaseConfig.firestoreDatabaseId,
  apiKey: firebaseConfig.apiKey
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function normalizePasskeyId(rawKey: string): string {
  return rawKey
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

export function isValidPasskeyId(id: string): boolean {
  return /^[A-Z0-9_-]{4,64}$/.test(id);
}

export function isAuthorizedAdminUser(user: User | null): boolean {
  if (!user) return false;
  return Boolean(
    user.emailVerified && user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()
  );
}

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInAdminWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutAdminGoogle(): Promise<void> {
  await signOut(auth);
}

function clampString(value: string, fallback: string, maxLength: number): string {
  const trimmed = value.trim();
  const safe = trimmed.length > 0 ? trimmed : fallback;
  return safe.slice(0, maxLength);
}

function clampDurationMs(ms: number): number {
  const rounded = Math.round(Number(ms) || 60_000);
  return Math.max(60_000, Math.min(315_360_000_000, rounded));
}

function clampExpiresAtMs(ts: number, durationMs: number): number {
  const fallback = Date.now() + durationMs;
  const rounded = Math.round(Number(ts) || fallback);
  return Math.max(1_700_000_000_001, Math.min(4_102_444_800_000, rounded));
}

function docToPassKeyRecord(id: string, data: Record<string, unknown>): PassKeyRecord {
  const createdRaw = data.createdAt;
  const createdAt =
    createdRaw instanceof Timestamp
      ? createdRaw.toMillis()
      : typeof createdRaw === 'number'
      ? createdRaw
      : Date.now();
  const updatedRaw = data.updatedAt;
  const updatedAt =
    updatedRaw instanceof Timestamp
      ? updatedRaw.toMillis()
      : typeof updatedRaw === 'number'
      ? updatedRaw
      : createdAt;
  const durationMs = typeof data.durationMs === 'number' ? data.durationMs : 24 * 60 * 60 * 1000;
  const expiresAt =
    typeof data.expiresAtMs === 'number' ? data.expiresAtMs : createdAt + durationMs;

  return {
    id,
    key: typeof data.key === 'string' ? data.key : id,
    label: typeof data.label === 'string' ? data.label : 'Standard Trader',
    durationLabel: typeof data.durationLabel === 'string' ? data.durationLabel : '1 Day',
    durationMs,
    createdAt,
    updatedAt,
    expiresAt,
    revoked: Boolean(data.revoked),
    deletedByAdmin: Boolean(data.deletedByAdmin)
  };
}

export async function savePassKeyToFirestore(record: PassKeyRecord): Promise<boolean> {
  const user = auth.currentUser;
  if (!isAuthorizedAdminUser(user) || !user) return false;

  const keyId = normalizePasskeyId(record.key);
  if (!isValidPasskeyId(keyId)) return false;

  const durationMs = clampDurationMs(record.durationMs);
  const expiresAtMs = clampExpiresAtMs(record.expiresAt, durationMs);
  const path = `passkeys/${keyId}`;

  const docRef = doc(db, 'passkeys', keyId);

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        label: clampString(record.label, 'Standard Trader', 80),
        durationLabel: clampString(record.durationLabel, '1 Day', 40),
        durationMs,
        expiresAtMs,
        revoked: Boolean(record.revoked),
        deletedByAdmin: false,
        updatedAt: serverTimestamp()
      });
      return true;
    }

    await setDoc(docRef, {
      key: keyId,
      label: clampString(record.label, 'Standard Trader', 80),
      durationLabel: clampString(record.durationLabel, '1 Day', 40),
      durationMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      expiresAtMs,
      revoked: Boolean(record.revoked),
      deletedByAdmin: false,
      createdByUid: user.uid
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function renewPassKeyInFirestore(
  oldKey: string,
  nextRecord: PassKeyRecord
): Promise<boolean> {
  const user = auth.currentUser;
  if (!isAuthorizedAdminUser(user) || !user) return false;

  const oldId = normalizePasskeyId(oldKey);
  const nextId = normalizePasskeyId(nextRecord.key);
  if (!isValidPasskeyId(nextId)) return false;

  const durationMs = clampDurationMs(nextRecord.durationMs);
  const expiresAtMs = clampExpiresAtMs(nextRecord.expiresAt, durationMs);

  if (oldId === nextId) {
    const path = `passkeys/${nextId}`;
    try {
      const existingSnap = await getDoc(doc(db, 'passkeys', nextId));
      if (!existingSnap.exists()) {
        return await savePassKeyToFirestore(nextRecord);
      }
      await updateDoc(docRefSafe(nextId), {
        durationLabel: clampString(nextRecord.durationLabel, '1 Day', 40),
        durationMs,
        expiresAtMs,
        revoked: false,
        deletedByAdmin: false,
        updatedAt: serverTimestamp()
      });
      await deleteDoc(doc(db, 'passkey_claims', nextId)).catch(() => {});
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    await savePassKeyToFirestore(nextRecord);
    if (isValidPasskeyId(oldId)) {
      const oldPath = `passkeys/${oldId}`;
      try {
        const oldSnap = await getDoc(doc(db, 'passkeys', oldId));
        if (oldSnap.exists()) {
          await updateDoc(doc(db, 'passkeys', oldId), {
            revoked: true,
            deletedByAdmin: true,
            updatedAt: serverTimestamp()
          });
        }
        await deleteDoc(doc(db, 'passkey_claims', oldId)).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, oldPath);
      }
    }
    return true;
  }
}

function docRefSafe(keyId: string) {
  return doc(db, 'passkeys', keyId);
}

export async function revokePassKeyInFirestore(keyStr: string): Promise<boolean> {
  const user = auth.currentUser;
  if (!isAuthorizedAdminUser(user) || !user) return false;

  const keyId = normalizePasskeyId(keyStr);
  if (!isValidPasskeyId(keyId)) return false;
  const path = `passkeys/${keyId}`;

  try {
    const snap = await getDoc(doc(db, 'passkeys', keyId));
    if (!snap.exists()) return false;
    await updateDoc(doc(db, 'passkeys', keyId), {
      revoked: true,
      updatedAt: serverTimestamp()
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePassKeyFromFirestore(keyStr: string): Promise<boolean> {
  const user = auth.currentUser;
  if (!isAuthorizedAdminUser(user) || !user) return false;

  const keyId = normalizePasskeyId(keyStr);
  if (!isValidPasskeyId(keyId)) return false;
  const path = `passkeys/${keyId}`;

  try {
    const snap = await getDoc(doc(db, 'passkeys', keyId));
    if (snap.exists()) {
      await updateDoc(doc(db, 'passkeys', keyId), {
        revoked: true,
        deletedByAdmin: true,
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(doc(db, 'passkeys', keyId), {
        key: keyId,
        label: 'Removed Key',
        durationLabel: 'Removed',
        durationMs: 60_000,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        expiresAtMs: Date.now() + 60_000,
        revoked: true,
        deletedByAdmin: true,
        createdByUid: user.uid
      }).catch(() => {});
    }
    await deleteDoc(doc(db, 'passkey_claims', keyId)).catch(() => {});
    await adminClearPasskeyApiKeyInFirestore(keyId, true).catch(() => {});
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetPassKeyClaimInFirestore(keyStr: string): Promise<boolean> {
  const user = auth.currentUser;
  if (!isAuthorizedAdminUser(user) || !user) return false;

  const keyId = normalizePasskeyId(keyStr);
  if (!isValidPasskeyId(keyId)) return false;
  const path = `passkey_claims/${keyId}`;

  try {
    await deleteDoc(doc(db, 'passkey_claims', keyId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface PassKeyVerificationResult {
  status: 'FOUND' | 'NOT_FOUND' | 'ERROR';
  record?: PassKeyRecord;
}

export async function verifyPassKeyInFirestore(
  rawKey: string
): Promise<PassKeyVerificationResult> {
  const keyId = normalizePasskeyId(rawKey);
  if (!isValidPasskeyId(keyId)) return { status: 'NOT_FOUND' };
  const path = `passkeys/${keyId}`;

  try {
    const snap = await getDocFromServer(doc(db, 'passkeys', keyId));
    if (!snap.exists()) return { status: 'NOT_FOUND' };
    const rec = docToPassKeyRecord(snap.id, snap.data() as Record<string, unknown>);
    if (Math.max(rec.updatedAt || 0, rec.createdAt || 0) < PASSKEY_RESET_CUTOFF_MS) {
      rec.deletedByAdmin = true;
      rec.revoked = true;
    }
    return {
      status: 'FOUND',
      record: rec
    };
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.GET, path);
    }
    return { status: 'ERROR' };
  }
}

export interface PassKeyClaimInfo {
  passkeyId: string;
  deviceId: string;
  claimedAtMs: number;
}

export async function checkPassKeyClaimInFirestore(
  rawKey: string
): Promise<PassKeyClaimInfo | null> {
  const keyId = normalizePasskeyId(rawKey);
  if (!isValidPasskeyId(keyId)) return null;
  try {
    const snap = await getDocFromServer(doc(db, 'passkey_claims', keyId));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    return {
      passkeyId: typeof d.passkeyId === 'string' ? d.passkeyId : keyId,
      deviceId: typeof d.deviceId === 'string' ? d.deviceId : 'UNKNOWN',
      claimedAtMs: typeof d.claimedAtMs === 'number' ? d.claimedAtMs : Date.now()
    };
  } catch {
    return null;
  }
}

export async function claimPassKeyInFirestore(
  rawKey: string,
  deviceId: string
): Promise<'CLAIMED' | 'ALREADY_CLAIMED' | 'NOT_IN_CLOUD' | 'ERROR'> {
  const keyId = normalizePasskeyId(rawKey);
  if (!isValidPasskeyId(keyId)) return 'ERROR';
  const safeDeviceId = /^[A-Z0-9_-]{6,64}$/.test(deviceId) ? deviceId : 'DEV-BROWSER01';

  try {
    const existingClaim = await getDocFromServer(doc(db, 'passkey_claims', keyId));
    if (existingClaim.exists()) {
      return 'ALREADY_CLAIMED';
    }

    const keySnap = await getDocFromServer(doc(db, 'passkeys', keyId));
    if (!keySnap.exists()) {
      return 'NOT_IN_CLOUD';
    }
    const keyRec = docToPassKeyRecord(keySnap.id, keySnap.data() as Record<string, unknown>);
    if (
      keyRec.deletedByAdmin ||
      keyRec.revoked ||
      Date.now() >= keyRec.expiresAt ||
      Math.max(keyRec.updatedAt || 0, keyRec.createdAt || 0) < PASSKEY_RESET_CUTOFF_MS
    ) {
      return 'ERROR';
    }

    await setDoc(doc(db, 'passkey_claims', keyId), {
      passkeyId: keyId,
      deviceId: safeDeviceId,
      claimedAt: serverTimestamp(),
      claimedAtMs: Date.now()
    });
    return 'CLAIMED';
  } catch {
    try {
      const recheck = await getDocFromServer(doc(db, 'passkey_claims', keyId));
      if (recheck.exists()) return 'ALREADY_CLAIMED';
    } catch {
      // Ignore recheck failure
    }
    return 'ERROR';
  }
}

export function subscribeAdminPassKeys(
  userUid: string,
  onKeys: (
    records: PassKeyRecord[],
    deletedIds?: Set<string>,
    legacyCutoffIds?: Set<string>
  ) => void
): () => void {
  const path = 'passkeys';
  const q = query(collection(db, path), where('createdByUid', '==', userUid));
  return onSnapshot(
    q,
    (snapshot) => {
      const deletedIds = new Set<string>();
      const legacyCutoffIds = new Set<string>();
      const items: PassKeyRecord[] = [];
      for (const d of snapshot.docs) {
        const rec = docToPassKeyRecord(d.id, d.data() as Record<string, unknown>);
        const isPreCutoff =
          Math.max(rec.updatedAt || 0, rec.createdAt || 0) < PASSKEY_RESET_CUTOFF_MS;
        if (rec.deletedByAdmin || isPreCutoff) {
          const nid = normalizePasskeyId(rec.key);
          deletedIds.add(nid);
          if (!rec.deletedByAdmin && isPreCutoff) {
            legacyCutoffIds.add(nid);
          }
        } else {
          items.push(rec);
        }
      }
      items.sort((a, b) => b.createdAt - a.createdAt);
      onKeys(items, deletedIds, legacyCutoffIds);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribePasskeyClaimsByIds(
  rawKeyIds: string[],
  onClaims: (claims: Record<string, PassKeyClaimInfo>) => void
): () => void {
  const validIds = Array.from(
    new Set(rawKeyIds.map((k) => normalizePasskeyId(k)).filter((id) => isValidPasskeyId(id)))
  );
  if (validIds.length === 0) {
    onClaims({});
    return () => {};
  }

  const currentMap: Record<string, PassKeyClaimInfo> = {};
  const unsubs = validIds.map((keyId) => {
    const path = `passkey_claims/${keyId}`;
    return onSnapshot(
      doc(db, 'passkey_claims', keyId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          currentMap[keyId] = {
            passkeyId: typeof data.passkeyId === 'string' ? data.passkeyId : keyId,
            deviceId: typeof data.deviceId === 'string' ? data.deviceId : 'UNKNOWN',
            claimedAtMs: typeof data.claimedAtMs === 'number' ? data.claimedAtMs : 0
          };
        } else {
          delete currentMap[keyId];
        }
        onClaims({ ...currentMap });
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
  });

  return () => {
    unsubs.forEach((unsub) => unsub());
  };
}

export interface PasskeySavedApiKeyInfo {
  apiKey: string;
  updatedAtMs: number;
  clearedByAdmin: boolean;
}

export function subscribePasskeyApiKeysByIds(
  rawKeyIds: string[],
  onApiKeys: (apiKeys: Record<string, PasskeySavedApiKeyInfo>) => void
): () => void {
  const validIds = Array.from(
    new Set(rawKeyIds.map((k) => normalizePasskeyId(k)).filter((id) => isValidPasskeyId(id)))
  );
  if (validIds.length === 0) {
    onApiKeys({});
    return () => {};
  }

  const currentMap: Record<string, PasskeySavedApiKeyInfo> = {};
  const unsubs = validIds.map((keyId) => {
    const path = `passkey_api_keys/${keyId}`;
    return onSnapshot(
      doc(db, 'passkey_api_keys', keyId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          currentMap[keyId] = {
            apiKey: typeof data.apiKey === 'string' ? data.apiKey.trim() : '',
            updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : 0,
            clearedByAdmin: Boolean(data.clearedByAdmin)
          };
        } else {
          delete currentMap[keyId];
        }
        onApiKeys({ ...currentMap });
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
  });

  return () => {
    unsubs.forEach((unsub) => unsub());
  };
}

export async function fetchPasskeyApiKeyFromFirestore(
  rawPasskey: string
): Promise<PasskeySavedApiKeyInfo | null> {
  const keyId = normalizePasskeyId(rawPasskey);
  if (!isValidPasskeyId(keyId)) return null;
  const path = `passkey_api_keys/${keyId}`;

  try {
    const snap = await getDocFromServer(doc(db, 'passkey_api_keys', keyId));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const apiKey = typeof data.apiKey === 'string' ? data.apiKey.trim() : '';
    const clearedByAdmin = Boolean(data.clearedByAdmin);
    if (!clearedByAdmin && apiKey.length < 16) return null;
    const updatedAtMs = typeof data.updatedAtMs === 'number' ? data.updatedAtMs : 0;
    return { apiKey, updatedAtMs, clearedByAdmin };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('the client is offline') ||
        error.message.includes('Failed to get document because the client is offline'))
    ) {
      return null;
    }
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.GET, path);
    }
    return null;
  }
}

export async function savePasskeyApiKeyToFirestore(
  rawPasskey: string,
  apiKeyStr: string,
  updatedAtMs?: number
): Promise<boolean> {
  const keyId = normalizePasskeyId(rawPasskey);
  const cleanApiKey = apiKeyStr.trim().slice(0, 512);
  if (!isValidPasskeyId(keyId) || cleanApiKey.length < 16) return false;
  const path = `passkey_api_keys/${keyId}`;

  try {
    const passkeySnap = await getDocFromServer(doc(db, 'passkeys', keyId));
    if (passkeySnap.exists()) {
      const pkData = passkeySnap.data() as Record<string, unknown>;
      const pkRec = docToPassKeyRecord(passkeySnap.id, pkData);
      if (
        pkRec.revoked ||
        pkRec.deletedByAdmin ||
        Date.now() >= pkRec.expiresAt ||
        Math.max(pkRec.updatedAt || 0, pkRec.createdAt || 0) < PASSKEY_RESET_CUTOFF_MS
      ) {
        return false;
      }
    } else if (keyId.length < 8) {
      return false;
    }

    const apiDocRef = doc(db, 'passkey_api_keys', keyId);
    const existingSnap = await getDocFromServer(apiDocRef);
    const existingUpdatedAtMs =
      existingSnap.exists() && typeof existingSnap.data()?.updatedAtMs === 'number'
        ? (existingSnap.data().updatedAtMs as number)
        : 0;
    const nowMs = Math.max(
      1_700_000_000_001,
      Math.min(
        4_102_444_800_000,
        Math.max(Math.round(updatedAtMs || Date.now()), existingUpdatedAtMs + 1)
      )
    );

    if (existingSnap.exists()) {
      await updateDoc(apiDocRef, {
        apiKey: cleanApiKey,
        clearedByAdmin: false,
        updatedAt: serverTimestamp(),
        updatedAtMs: nowMs
      });
    } else {
      await setDoc(apiDocRef, {
        passkeyId: keyId,
        apiKey: cleanApiKey,
        clearedByAdmin: false,
        updatedAt: serverTimestamp(),
        updatedAtMs: nowMs
      });
    }
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('the client is offline') ||
        error.message.includes('Failed to get document because the client is offline'))
    ) {
      return false;
    }
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
    return false;
  }
}

export async function adminClearPasskeyApiKeyInFirestore(
  rawPasskey: string,
  onlyIfExists: boolean = false
): Promise<boolean> {
  const user = auth.currentUser;
  if (!isAuthorizedAdminUser(user) || !user) return false;

  const keyId = normalizePasskeyId(rawPasskey);
  if (!isValidPasskeyId(keyId)) return false;
  const path = `passkey_api_keys/${keyId}`;
  const apiDocRef = doc(db, 'passkey_api_keys', keyId);

  try {
    const existingSnap = await getDocFromServer(apiDocRef);
    if (onlyIfExists && !existingSnap.exists()) return true;
    const existingUpdatedAtMs =
      existingSnap.exists() && typeof existingSnap.data()?.updatedAtMs === 'number'
        ? (existingSnap.data().updatedAtMs as number)
        : 0;
    const clearedAtMs = Math.max(
      1_700_000_000_001,
      Math.min(4_102_444_800_000, Math.max(Date.now(), existingUpdatedAtMs + 1000))
    );

    if (existingSnap.exists()) {
      await updateDoc(apiDocRef, {
        apiKey: '',
        clearedByAdmin: true,
        updatedAt: serverTimestamp(),
        updatedAtMs: clearedAtMs
      });
    } else {
      await setDoc(apiDocRef, {
        passkeyId: keyId,
        apiKey: '',
        clearedByAdmin: true,
        updatedAt: serverTimestamp(),
        updatedAtMs: clearedAtMs
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePasskeyApiKeyFromFirestore(
  rawPasskey: string
): Promise<boolean> {
  const keyId = normalizePasskeyId(rawPasskey);
  if (!isValidPasskeyId(keyId)) return false;
  const path = `passkey_api_keys/${keyId}`;

  try {
    if (!isAuthorizedAdminUser(auth.currentUser)) {
      const passkeySnap = await getDocFromServer(doc(db, 'passkeys', keyId));
      if (passkeySnap.exists()) {
        const pkData = passkeySnap.data() as Record<string, unknown>;
        const pkRec = docToPassKeyRecord(passkeySnap.id, pkData);
        if (
          pkRec.revoked ||
          pkRec.deletedByAdmin ||
          Date.now() >= pkRec.expiresAt ||
          Math.max(pkRec.updatedAt || 0, pkRec.createdAt || 0) < PASSKEY_RESET_CUTOFF_MS
        ) {
          return false;
        }
      } else if (keyId.length < 8) {
        return false;
      }
    }
    await deleteDoc(doc(db, 'passkey_api_keys', keyId));
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('the client is offline') ||
        error.message.includes('Failed to get document because the client is offline'))
    ) {
      return false;
    }
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
    return false;
  }
}
