import { doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  LICENSES_COLLECTION,
  OperationType,
} from '../config/firebaseConfig';

export interface StoredLicenseRecord {
  key: string;
  hardwareId: string;
  activatedAt: number;
  verifiedAt?: number;
}

export type LicenseActivationStatus =
  | 'activated'
  | 're_activated'
  | 'invalid_format'
  | 'not_found'
  | 'bound_other_device'
  | 'revoked'
  | 'network_error'
  | 'permission_error';

export interface LicenseActivationResult {
  valid: boolean;
  status: LicenseActivationStatus;
  record: StoredLicenseRecord | null;
  hardwareId: string;
}

export interface DeviceHardwareInfo {
  hardwareId: string;
  deviceLabel: string;
  isDesktop: boolean;
}

const LICENSE_SECRET = 'FARI_ZOOMIX_2026_SECRET';
const LOCAL_STORAGE_KEY = 'zoomix_studio_license_v2';
const WEB_DEVICE_STORAGE_KEY = 'zoomix_studio_web_device_id_v1';
const DB_NAME = 'kadr-studio-db';
const DB_VERSION = 2;
const STORE_LICENSE = 'license';
const LICENSE_RECORD_ID = 'active_v2';
const WEB_DEVICE_RECORD_ID = 'web_device_id';

const HARDWARE_ID_RE = /^(HW|WEB)-[A-Z0-9_-]{8,76}$/;

let cachedHardwareInfo: DeviceHardwareInfo | null = null;

function getTauriInvoke():
  | ((cmd: string, args?: Record<string, unknown>) => Promise<unknown>)
  | null {
  if (typeof window === 'undefined') return null;
  const invoke = (
    window as unknown as {
      __TAURI__?: {
        core?: { invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> };
      };
    }
  ).__TAURI__?.core?.invoke;
  return typeof invoke === 'function' ? invoke : null;
}

export function isTauriDesktop(): boolean {
  return getTauriInvoke() !== null;
}

export function normalizeLicenseInput(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (/^ZMX[A-Z0-9]{4}[0-9A-F]{2}$/.test(cleaned)) {
    return `${cleaned.slice(0, 3)}-${cleaned.slice(3, 7)}-${cleaned.slice(7, 9)}`;
  }
  return cleaned;
}

export function computeLicenseCheckHex(code4: string): string {
  const payload = `${code4.toUpperCase()}:${LICENSE_SECRET}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
    hash ^= hash >>> 13;
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash ^= hash >>> 13;
  return (hash & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

export function generateLicenseKey(code4: string): string {
  const upper = code4.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (!/^[A-Z0-9]{4}$/.test(upper)) {
    throw new Error('Code must be 4 uppercase alphanumeric characters');
  }
  return `ZMX-${upper}-${computeLicenseCheckHex(upper)}`;
}

export function validateLicenseKey(raw: string): { valid: boolean; normalizedKey: string } {
  const normalizedKey = normalizeLicenseInput(raw);
  const match = /^ZMX-([A-Z0-9]{4})-([0-9A-F]{2})$/.exec(normalizedKey);
  if (!match) {
    return { valid: false, normalizedKey };
  }
  const [, code4, checkHex] = match;
  const expected = computeLicenseCheckHex(code4);
  return {
    valid: checkHex === expected,
    normalizedKey,
  };
}

function openLicenseDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const dbRef = req.result;
      if (!dbRef.objectStoreNames.contains('projects')) {
        dbRef.createObjectStore('projects', { keyPath: 'id' });
      }
      if (!dbRef.objectStoreNames.contains('media')) {
        dbRef.createObjectStore('media', { keyPath: 'id' });
      }
      if (!dbRef.objectStoreNames.contains(STORE_LICENSE)) {
        dbRef.createObjectStore(STORE_LICENSE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function readIdbEntry<T>(id: string): Promise<T | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const dbRef = await openLicenseDB();
    const row = await new Promise<T | undefined>((resolve, reject) => {
      const tx = dbRef.transaction(STORE_LICENSE, 'readonly');
      const req = tx.objectStore(STORE_LICENSE).get(id);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
    return row ?? null;
  } catch {
    return null;
  }
}

async function writeIdbEntry(row: Record<string, unknown>): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const dbRef = await openLicenseDB();
    await new Promise<void>((resolve, reject) => {
      const tx = dbRef.transaction(STORE_LICENSE, 'readwrite');
      tx.objectStore(STORE_LICENSE).put(row);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save license entry'));
    });
  } catch {
    // Ignore IndexedDB quota/privacy blocks
  }
}

async function deleteIdbEntry(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const dbRef = await openLicenseDB();
    await new Promise<void>((resolve, reject) => {
      const tx = dbRef.transaction(STORE_LICENSE, 'readwrite');
      tx.objectStore(STORE_LICENSE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete license entry'));
    });
  } catch {
    // Ignore
  }
}

function generateRandomWebDeviceId(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `WEB-${hex}`;
}

async function getOrCreateWebDeviceId(): Promise<string> {
  let stored = '';
  try {
    stored = window.localStorage.getItem(WEB_DEVICE_STORAGE_KEY) || '';
  } catch {
    stored = '';
  }
  if (HARDWARE_ID_RE.test(stored)) {
    await writeIdbEntry({ id: WEB_DEVICE_RECORD_ID, hardwareId: stored });
    return stored;
  }

  const fromIdb = await readIdbEntry<{ id: string; hardwareId?: string }>(WEB_DEVICE_RECORD_ID);
  if (fromIdb?.hardwareId && HARDWARE_ID_RE.test(fromIdb.hardwareId)) {
    try {
      window.localStorage.setItem(WEB_DEVICE_STORAGE_KEY, fromIdb.hardwareId);
    } catch {
      // Ignore
    }
    return fromIdb.hardwareId;
  }

  const fresh = generateRandomWebDeviceId();
  try {
    window.localStorage.setItem(WEB_DEVICE_STORAGE_KEY, fresh);
  } catch {
    // Ignore
  }
  await writeIdbEntry({ id: WEB_DEVICE_RECORD_ID, hardwareId: fresh });
  return fresh;
}

export async function getDeviceHardwareInfo(): Promise<DeviceHardwareInfo> {
  if (cachedHardwareInfo) {
    return cachedHardwareInfo;
  }

  const invoke = getTauriInvoke();
  if (invoke) {
    try {
      const [hwRaw, platformRaw] = await Promise.all([
        invoke('get_hardware_id'),
        invoke('get_desktop_platform').catch(() => 'desktop'),
      ]);
      const hardwareId = typeof hwRaw === 'string' ? hwRaw.trim().toUpperCase() : '';
      if (HARDWARE_ID_RE.test(hardwareId)) {
        const platform = String(platformRaw || '').toLowerCase();
        const deviceLabel =
          platform === 'windows'
            ? 'Windows Desktop'
            : platform === 'macos'
            ? 'macOS Desktop'
            : 'Linux Desktop';
        cachedHardwareInfo = { hardwareId, deviceLabel, isDesktop: true };
        return cachedHardwareInfo;
      }
    } catch {
      // Fallback handled below if Tauri command unexpectedly unavailable
    }
  }

  const webId = await getOrCreateWebDeviceId();
  cachedHardwareInfo = {
    hardwareId: webId,
    deviceLabel: 'Web PWA',
    isDesktop: false,
  };
  return cachedHardwareInfo;
}

function readFromLocalStorage(): StoredLicenseRecord | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredLicenseRecord>;
    if (!parsed || typeof parsed.key !== 'string' || typeof parsed.hardwareId !== 'string') {
      return null;
    }
    const check = validateLicenseKey(parsed.key);
    if (!check.valid || !HARDWARE_ID_RE.test(parsed.hardwareId)) return null;
    if (isTauriDesktop() && !parsed.hardwareId.startsWith('HW-')) {
      return null;
    }
    return {
      key: check.normalizedKey,
      hardwareId: parsed.hardwareId,
      activatedAt: typeof parsed.activatedAt === 'number' ? parsed.activatedAt : Date.now(),
      verifiedAt: typeof parsed.verifiedAt === 'number' ? parsed.verifiedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function writeToLocalStorage(record: StoredLicenseRecord): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota / private mode error
  }
}

async function readFromIndexedDB(): Promise<StoredLicenseRecord | null> {
  const row = await readIdbEntry<{
    id: string;
    key?: string;
    hardwareId?: string;
    activatedAt?: number;
    verifiedAt?: number;
  }>(LICENSE_RECORD_ID);
  if (!row || typeof row.key !== 'string' || typeof row.hardwareId !== 'string') return null;
  const check = validateLicenseKey(row.key);
  if (!check.valid || !HARDWARE_ID_RE.test(row.hardwareId)) return null;
  if (isTauriDesktop() && !row.hardwareId.startsWith('HW-')) {
    return null;
  }
  return {
    key: check.normalizedKey,
    hardwareId: row.hardwareId,
    activatedAt: typeof row.activatedAt === 'number' ? row.activatedAt : Date.now(),
    verifiedAt: typeof row.verifiedAt === 'number' ? row.verifiedAt : Date.now(),
  };
}

async function writeToIndexedDB(record: StoredLicenseRecord): Promise<void> {
  await writeIdbEntry({
    id: LICENSE_RECORD_ID,
    key: record.key,
    hardwareId: record.hardwareId,
    activatedAt: record.activatedAt,
    verifiedAt: record.verifiedAt ?? Date.now(),
  });
}

export async function clearStoredLicense(): Promise<void> {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(LOCAL_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  await deleteIdbEntry(LICENSE_RECORD_ID);
}

export function readLicenseSync(): StoredLicenseRecord | null {
  return readFromLocalStorage();
}

function isFirestoreOfflineError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code || '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    msg.includes('client is offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch')
  );
}

function isFirestorePermissionError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code || '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return code === 'permission-denied' || msg.includes('missing or insufficient permissions');
}

export async function hydrateAndSyncLicense(): Promise<StoredLicenseRecord | null> {
  const device = await getDeviceHardwareInfo();
  const localRec = readFromLocalStorage();
  const idbRec = await readFromIndexedDB();
  let candidate = localRec || idbRec;

  if (!candidate) {
    return null;
  }

  // Enforce strict Hardware ID match locally so copied storage from another PC is rejected immediately.
  if (candidate.hardwareId !== device.hardwareId) {
    await clearStoredLicense();
    return null;
  }

  if (localRec && !idbRec) {
    await writeToIndexedDB(candidate);
  } else if (!localRec && idbRec) {
    writeToLocalStorage(candidate);
  }

  // Verify remotely against Firestore when online (detects revoked keys or mismatches).
  const docPath = `${LICENSES_COLLECTION}/${candidate.key}`;
  try {
    const snap = await getDocFromServer(doc(db, LICENSES_COLLECTION, candidate.key));
    if (!snap.exists()) {
      await clearStoredLicense();
      return null;
    }
    const data = snap.data() as {
      status?: string;
      hardwareId?: string | null;
    };
    if (
      data.status === 'revoked' ||
      data.status === 'unused' ||
      !data.hardwareId ||
      data.hardwareId !== device.hardwareId
    ) {
      await clearStoredLicense();
      return null;
    }

    candidate = { ...candidate, verifiedAt: Date.now() };
    writeToLocalStorage(candidate);
    await writeToIndexedDB(candidate);
    return candidate;
  } catch (error) {
    if (isFirestoreOfflineError(error)) {
      // Allow already-activated matching hardware to keep working offline.
      return candidate;
    }
    if (isFirestorePermissionError(error)) {
      handleFirestoreError(error, OperationType.GET, docPath);
    }
    return candidate;
  }
}

export async function activateLicenseKey(rawInput: string): Promise<LicenseActivationResult> {
  const device = await getDeviceHardwareInfo();
  const { valid, normalizedKey } = validateLicenseKey(rawInput);

  if (!valid) {
    return {
      valid: false,
      status: 'invalid_format',
      record: null,
      hardwareId: device.hardwareId,
    };
  }

  const docPath = `${LICENSES_COLLECTION}/${normalizedKey}`;
  const licenseRef = doc(db, LICENSES_COLLECTION, normalizedKey);

  try {
    const outcome = await runTransaction(db, async (tx) => {
      const snap = await tx.get(licenseRef);
      if (!snap.exists()) {
        return 'not_found' as const;
      }

      const data = snap.data() as {
        status?: string;
        hardwareId?: string | null;
      };

      if (data.status === 'revoked') {
        return 'revoked' as const;
      }

      if (data.status === 'unused' && !data.hardwareId) {
        tx.update(licenseRef, {
          status: 'active',
          hardwareId: device.hardwareId,
          deviceLabel: device.deviceLabel,
          activatedAt: serverTimestamp(),
        });
        return 'activated' as const;
      }

      if (data.status === 'active' && data.hardwareId === device.hardwareId) {
        return 're_activated' as const;
      }

      return 'bound_other_device' as const;
    });

    if (outcome === 'activated' || outcome === 're_activated') {
      const record: StoredLicenseRecord = {
        key: normalizedKey,
        hardwareId: device.hardwareId,
        activatedAt: Date.now(),
        verifiedAt: Date.now(),
      };
      writeToLocalStorage(record);
      await writeToIndexedDB(record);
      return {
        valid: true,
        status: outcome,
        record,
        hardwareId: device.hardwareId,
      };
    }

    return {
      valid: false,
      status: outcome,
      record: null,
      hardwareId: device.hardwareId,
    };
  } catch (error) {
    if (isFirestoreOfflineError(error)) {
      return {
        valid: false,
        status: 'network_error',
        record: null,
        hardwareId: device.hardwareId,
      };
    }
    if (isFirestorePermissionError(error)) {
      try {
        handleFirestoreError(error, OperationType.WRITE, docPath);
      } catch {
        return {
          valid: false,
          status: 'permission_error',
          record: null,
          hardwareId: device.hardwareId,
        };
      }
    }
    return {
      valid: false,
      status: 'network_error',
      record: null,
      hardwareId: device.hardwareId,
    };
  }
}
