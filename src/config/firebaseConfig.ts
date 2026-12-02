import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';

/**
 * ============================================================================
 * Zoomix Studio — Firebase Configuration (Easy-to-Edit Central Settings)
 * ============================================================================
 * Default values are loaded automatically from `/firebase-applet-config.json`.
 * To switch to a different Firebase project later, you can either:
 *   1) Update `/firebase-applet-config.json`, OR
 *   2) Set VITE_FIREBASE_* variables in `.env`, OR
 *   3) Replace the values inside `CUSTOM_FIREBASE_OVERRIDE` below.
 */
const CUSTOM_FIREBASE_OVERRIDE = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
  firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID || '',
};

export const FIREBASE_CONFIG = {
  apiKey: CUSTOM_FIREBASE_OVERRIDE.apiKey || firebaseAppletConfig.apiKey,
  authDomain: CUSTOM_FIREBASE_OVERRIDE.authDomain || firebaseAppletConfig.authDomain,
  projectId: CUSTOM_FIREBASE_OVERRIDE.projectId || firebaseAppletConfig.projectId,
  storageBucket: CUSTOM_FIREBASE_OVERRIDE.storageBucket || firebaseAppletConfig.storageBucket,
  messagingSenderId:
    CUSTOM_FIREBASE_OVERRIDE.messagingSenderId || firebaseAppletConfig.messagingSenderId,
  appId: CUSTOM_FIREBASE_OVERRIDE.appId || firebaseAppletConfig.appId,
};

export const FIRESTORE_DATABASE_ID =
  CUSTOM_FIREBASE_OVERRIDE.firestoreDatabaseId || firebaseAppletConfig.firestoreDatabaseId;

/** Firestore collection storing single-device license keys */
export const LICENSES_COLLECTION = 'licenses';

const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(FIREBASE_CONFIG);

export const app = firebaseApp;
export const db = FIRESTORE_DATABASE_ID
  ? getFirestore(firebaseApp, FIRESTORE_DATABASE_ID)
  : getFirestore(firebaseApp);
export const auth = getAuth(firebaseApp);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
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
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: client is offline.');
      return false;
    }
    // Permission denied on default-deny test doc still proves live server reachability.
    return true;
  }
}

void testFirestoreConnection();
