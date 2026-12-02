# Zoomix Studio — Firestore Security Specification

## 1. Data Invariants
1. **Strict Document IDs**: Every document in `/licenses/{licenseKey}` must use an ID matching `^ZMX-[A-Z0-9]{4}-[0-9A-F]{2}$` (`10..32` chars). No arbitrary keys or oversized IDs are permitted.
2. **No Enumeration / List Scraping**: Public/unauthenticated clients may NEVER `list` `/licenses` or `/admins`. Only an authenticated, email-verified admin (`mohmelal82@gmail.com` or `/admins/{uid}`) can list keys.
3. **First-Device Atomic Binding (Terminal Lock)**: A non-admin client can only update `/licenses/{licenseKey}` when `existing.status == 'unused'` AND `existing.hardwareId == null`, transitioning strictly to `status == 'active'` with a valid non-null `hardwareId` (`^(HW|WEB)-[A-Z0-9_-]+$`), `activatedAt == request.time`, and immutable `key` and `createdAt`.
4. **Second-Device Rejection**: Once `status` becomes `'active'` or `'revoked'`, non-admin updates are permanently rejected by Firestore security rules—even if a modified client attempts to overwrite `hardwareId`.
5. **No Shadow Fields**: Strict `keys().hasAll(...)` + `keys().hasOnly(...)` + `affectedKeys().hasOnly(...)` block arbitrary extra fields.

## 2. "Dirty Dozen" Adversarial Payloads
1. **List Scraping**: Unauthenticated `list('/licenses')` -> `PERMISSION_DENIED`.
2. **Arbitrary Key Creation**: Unauthenticated `create('/licenses/ZMX-HACK-FF')` -> `PERMISSION_DENIED`.
3. **Second-Device Hijack**: Non-admin `update` changing `hardwareId` when `existing.status == 'active'` -> `PERMISSION_DENIED`.
4. **Revoked Key Resurrection**: Non-admin `update` changing `status` from `'revoked'` to `'active'` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: `update` with extra field `{ isAdminOverride: true }` -> `PERMISSION_DENIED`.
6. **Spoofed Timestamp**: First activation sending client-forged `activatedAt` instead of `request.time` -> `PERMISSION_DENIED`.
7. **Key Mismatch Poisoning**: `update` mutating `key` field away from `{licenseKey}` -> `PERMISSION_DENIED`.
8. **Invalid Hardware ID Format**: `update` setting `hardwareId: ""` or `hardwareId: "invalid"` -> `PERMISSION_DENIED`.
9. **Immutable `createdAt` Tampering**: `update` modifying `createdAt` -> `PERMISSION_DENIED`.
10. **Oversized `deviceLabel` DoS**: `update` with 10KB `deviceLabel` string -> `PERMISSION_DENIED`.
11. **Unverified Admin Email Spoof**: Signed-in user with `email == 'mohmelal82@gmail.com'` and `email_verified == false` attempting `create` -> `PERMISSION_DENIED`.
12. **Self-Promotion to Admin**: Non-admin attempting `create('/admins/attackerUid')` -> `PERMISSION_DENIED`.
