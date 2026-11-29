export interface StoredLicenseRecord {
  key: string;
  activatedAt: number;
}

const LICENSE_SECRET = 'FARI_ZOOMIX_2026_SECRET';
const LOCAL_STORAGE_KEY = 'zoomix_studio_license_v1';
const DB_NAME = 'kadr-studio-db';
const DB_VERSION = 2;
const STORE_LICENSE = 'license';
const LICENSE_RECORD_ID = 'active';

let hasLoggedDevSampleKeys = false;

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

export function generateSampleLicenseKeys(count = 10): string[] {
  const seeds = [
    'ZM26',
    'PRO1',
    'K9X4',
    'D7M2',
    'W8R5',
    'F4Q9',
    'V3N7',
    'H6T2',
    'C5J8',
    'X9P4',
    'B2L6',
    'A7Y3',
  ];
  const keys: string[] = [];
  for (let i = 0; i < count; i++) {
    const code4 = seeds[i] || `Z${String(i).padStart(3, '0')}`;
    keys.push(generateLicenseKey(code4));
  }
  return keys;
}

export function logDevSampleLicenseKeys(): void {
  if (!import.meta.env.DEV || hasLoggedDevSampleKeys) return;
  hasLoggedDevSampleKeys = true;
  const keys = generateSampleLicenseKeys(10);
  console.groupCollapsed(
    '%c[Zoomix Studio DEV] 10 Valid Offline License Keys (ZMX-XXXX-YY)',
    'color:#4F6EF7;font-weight:bold;'
  );
  keys.forEach((k, idx) => console.log(`${idx + 1}. ${k}`));
  console.groupEnd();
}

function readFromLocalStorage(): StoredLicenseRecord | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredLicenseRecord>;
    if (!parsed || typeof parsed.key !== 'string') return null;
    const check = validateLicenseKey(parsed.key);
    if (!check.valid) return null;
    return {
      key: check.normalizedKey,
      activatedAt: typeof parsed.activatedAt === 'number' ? parsed.activatedAt : Date.now(),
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

function openLicenseDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('media')) {
        db.createObjectStore('media', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_LICENSE)) {
        db.createObjectStore(STORE_LICENSE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function readFromIndexedDB(): Promise<StoredLicenseRecord | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openLicenseDB();
    const row = await new Promise<{ id: string; key: string; activatedAt: number } | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_LICENSE, 'readonly');
        const req = tx.objectStore(STORE_LICENSE).get(LICENSE_RECORD_ID);
        req.onsuccess = () =>
          resolve(req.result as { id: string; key: string; activatedAt: number } | undefined);
        req.onerror = () => reject(req.error);
      }
    );
    if (!row || typeof row.key !== 'string') return null;
    const check = validateLicenseKey(row.key);
    if (!check.valid) return null;
    return {
      key: check.normalizedKey,
      activatedAt: typeof row.activatedAt === 'number' ? row.activatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

async function writeToIndexedDB(record: StoredLicenseRecord): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openLicenseDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_LICENSE, 'readwrite');
      tx.objectStore(STORE_LICENSE).put({
        id: LICENSE_RECORD_ID,
        key: record.key,
        activatedAt: record.activatedAt,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save license'));
    });
  } catch {
    // Ignore IndexedDB error if blocked
  }
}

export function readLicenseSync(): StoredLicenseRecord | null {
  return readFromLocalStorage();
}

export async function hydrateAndSyncLicense(): Promise<StoredLicenseRecord | null> {
  const localRec = readFromLocalStorage();
  const idbRec = await readFromIndexedDB();

  if (localRec && !idbRec) {
    await writeToIndexedDB(localRec);
    return localRec;
  }
  if (!localRec && idbRec) {
    writeToLocalStorage(idbRec);
    return idbRec;
  }
  return localRec || idbRec;
}

export async function activateLicenseKey(
  rawInput: string
): Promise<{ valid: boolean; record: StoredLicenseRecord | null }> {
  const { valid, normalizedKey } = validateLicenseKey(rawInput);
  if (!valid) {
    return { valid: false, record: null };
  }
  const record: StoredLicenseRecord = {
    key: normalizedKey,
    activatedAt: Date.now(),
  };
  writeToLocalStorage(record);
  await writeToIndexedDB(record);
  return { valid: true, record };
}
