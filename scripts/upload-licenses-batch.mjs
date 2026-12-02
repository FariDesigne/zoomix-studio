/**
 * Batch-upload the 50 Zoomix Studio license keys into Firestore in a single WriteBatch.
 *
 * Usage (requires a Firebase Service Account JSON from Project Settings -> Service Accounts):
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/upload-licenses-batch.mjs /path/to/licenses.json
 *
 * Note: Already-existing keys (e.g. already activated by a customer) are skipped automatically.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'firebase-applet-config.json'), 'utf8')
);
const licensesPath = process.argv[2] || process.env.LICENSES_FILE;
if (!licensesPath || !fs.existsSync(licensesPath)) {
  console.error(
    'Provide a valid JSON array file path via CLI argument or LICENSES_FILE environment variable.'
  );
  process.exit(1);
}
const keys = JSON.parse(fs.readFileSync(path.resolve(licensesPath), 'utf8'));

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore, FieldValue } = await import('firebase-admin/firestore');

const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (!credPath || !fs.existsSync(credPath)) {
  console.error(
    'Missing GOOGLE_APPLICATION_CREDENTIALS pointing to your Firebase service account JSON file.'
  );
  process.exit(1);
}

const serviceAccount = JSON.parse(fs.readFileSync(credPath, 'utf8'));
const app = initializeApp({
  credential: cert(serviceAccount),
  projectId: firebaseConfig.projectId,
});

const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);

const col = db.collection('licenses');
const existingSnaps = await db.getAll(...keys.map((k) => col.doc(k)));

const batch = db.batch();
let added = 0;

keys.forEach((key, idx) => {
  if (existingSnaps[idx]?.exists) {
    return;
  }
  batch.set(col.doc(key), {
    key,
    status: 'unused',
    hardwareId: null,
    deviceLabel: null,
    activatedAt: null,
    createdAt: FieldValue.serverTimestamp(),
  });
  added += 1;
});

if (added > 0) {
  await batch.commit();
}

console.log(`Done: ${added} new licenses uploaded (${keys.length - added} already existed).`);
