/**
 * Standalone Security Invariant & Dirty Dozen Payload Spec Verification
 * Matches DRAFT_firestore.rules / firestore.rules logic without requiring external test-runner packages.
 */

export interface LicenseDocState {
  key: string;
  status: 'unused' | 'active' | 'revoked';
  hardwareId: string | null;
  deviceLabel: string | null;
  activatedAt: number | 'SERVER_TIME' | null;
  createdAt: number | 'SERVER_TIME';
  [extraKey: string]: unknown;
}

interface RequestCtx {
  uid: string | null;
  email: string | null;
  emailVerified: boolean;
  isAdminDoc: boolean;
  now: number;
}

const LICENSE_ID_RE = /^ZMX-[A-Z0-9]{4}-[0-9A-F]{2}$/;
const HARDWARE_ID_RE = /^(HW|WEB)-[A-Z0-9_-]+$/;
const ALLOWED_KEYS = new Set(['key', 'status', 'hardwareId', 'deviceLabel', 'activatedAt', 'createdAt']);

function isAdmin(ctx: RequestCtx): boolean {
  return (
    ctx.uid !== null &&
    ctx.emailVerified === true &&
    (ctx.email === 'mohmelal82@gmail.com' || ctx.isAdminDoc)
  );
}

function isValidLicensePayload(data: Record<string, unknown>, docId: string): boolean {
  const keys = Object.keys(data);
  if (![...ALLOWED_KEYS].every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => ALLOWED_KEYS.has(k))) return false;
  if (typeof data.key !== 'string' || data.key !== docId || data.key.length < 10 || data.key.length > 32) {
    return false;
  }
  if (typeof data.status !== 'string' || !['unused', 'active', 'revoked'].includes(data.status)) {
    return false;
  }
  if (
    data.hardwareId !== null &&
    (typeof data.hardwareId !== 'string' ||
      data.hardwareId.length < 12 ||
      data.hardwareId.length > 80 ||
      !HARDWARE_ID_RE.test(data.hardwareId))
  ) {
    return false;
  }
  if (
    data.deviceLabel !== null &&
    (typeof data.deviceLabel !== 'string' || data.deviceLabel.length < 1 || data.deviceLabel.length > 32)
  ) {
    return false;
  }
  if (data.activatedAt !== null && typeof data.activatedAt !== 'number' && data.activatedAt !== 'SERVER_TIME') {
    return false;
  }
  return typeof data.createdAt === 'number' || data.createdAt === 'SERVER_TIME';
}

export function canUpdateLicense(
  ctx: RequestCtx,
  docId: string,
  existing: LicenseDocState,
  incoming: Record<string, unknown>
): boolean {
  if (!LICENSE_ID_RE.test(docId)) return false;
  if (!isValidLicensePayload(incoming, docId)) return false;
  if (isAdmin(ctx)) {
    return incoming.key === existing.key && incoming.createdAt === existing.createdAt;
  }
  const affected = Object.keys(incoming).filter((k) => incoming[k] !== existing[k]);
  const onlyAllowedDiff = affected.every((k) =>
    ['status', 'hardwareId', 'deviceLabel', 'activatedAt'].includes(k)
  );
  return (
    existing.status === 'unused' &&
    existing.hardwareId === null &&
    incoming.status === 'active' &&
    typeof incoming.hardwareId === 'string' &&
    incoming.key === existing.key &&
    incoming.createdAt === existing.createdAt &&
    incoming.activatedAt === 'SERVER_TIME' &&
    onlyAllowedDiff
  );
}

const anonCtx: RequestCtx = { uid: null, email: null, emailVerified: false, isAdminDoc: false, now: 1000 };
const unusedDoc: LicenseDocState = {
  key: 'ZMX-AB12-CD',
  status: 'unused',
  hardwareId: null,
  deviceLabel: null,
  activatedAt: null,
  createdAt: 500,
};
const activeDoc: LicenseDocState = {
  ...unusedDoc,
  status: 'active',
  hardwareId: 'HW-11112222333344445555666677778888',
  deviceLabel: 'Windows',
  activatedAt: 900,
};

const assertions: Array<[string, boolean]> = [
  [
    'First device binds unused key',
    canUpdateLicense(anonCtx, 'ZMX-AB12-CD', unusedDoc, {
      ...unusedDoc,
      status: 'active',
      hardwareId: 'HW-AAAABBBBCCCCDDDDEEEEFFFF11112222',
      deviceLabel: 'Windows',
      activatedAt: 'SERVER_TIME',
    }) === true,
  ],
  [
    'Second device hijack rejected',
    canUpdateLicense(anonCtx, 'ZMX-AB12-CD', activeDoc, {
      ...activeDoc,
      hardwareId: 'HW-99998888777766665555444433332222',
      activatedAt: 'SERVER_TIME',
    }) === false,
  ],
  [
    'Shadow field injection rejected',
    canUpdateLicense(anonCtx, 'ZMX-AB12-CD', unusedDoc, {
      ...unusedDoc,
      status: 'active',
      hardwareId: 'HW-AAAABBBBCCCCDDDDEEEEFFFF11112222',
      activatedAt: 'SERVER_TIME',
      extra: true,
    }) === false,
  ],
  [
    'Spoofed non-server activatedAt rejected',
    canUpdateLicense(anonCtx, 'ZMX-AB12-CD', unusedDoc, {
      ...unusedDoc,
      status: 'active',
      hardwareId: 'HW-AAAABBBBCCCCDDDDEEEEFFFF11112222',
      activatedAt: 12345,
    }) === false,
  ],
  [
    'Unverified admin spoof rejected',
    isAdmin({ uid: 'u1', email: 'mohmelal82@gmail.com', emailVerified: false, isAdminDoc: false, now: 1000 }) ===
      false,
  ],
];

for (const [name, ok] of assertions) {
  if (!ok) {
    throw new Error(`Security invariant failed: ${name}`);
  }
}
