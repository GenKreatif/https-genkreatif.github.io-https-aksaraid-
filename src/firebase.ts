import { initializeApp } from 'firebase/app';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import {
  getAuth,
  GoogleAuthProvider,
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'agusstnrider@gmail.com';

const app = initializeApp(firebaseConfig);

// CRITICAL: Always pass the provisioned named database ID
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export { firebaseConfig };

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
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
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
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function extractFriendlyError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const rawMsg = err.message || '';
  const code = (err as { code?: string }).code || '';
  const combined = `${code} ${rawMsg}`.toLowerCase();

  if (combined.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
    return `Domain "${host}" belum diizinkan untuk login Google. Tambahkan "${host}" di Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (combined.includes('auth/popup-blocked')) {
    return 'Pop-up login Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.';
  }
  if (combined.includes('auth/popup-closed-by-user')) {
    return 'Jendela login Google ditutup sebelum selesai. Silakan klik tombol login lagi.';
  }
  if (combined.includes('auth/operation-not-allowed')) {
    return 'Login Google belum diaktifkan di Firebase Console → Authentication → Sign-in method.';
  }

  try {
    const parsed = JSON.parse(rawMsg) as Partial<FirestoreErrorInfo>;
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      if (parsed.error.toLowerCase().includes('permission')) {
        const who = parsed.authInfo?.email || 'belum login';
        const where = parsed.path ? ` (${parsed.operationType ?? 'akses'} ${parsed.path})` : '';
        return `Akses ditolak untuk akun ${who}${where}. Pastikan login memakai email admin ${BOOTSTRAPPED_ADMIN_EMAIL}.`;
      }
      if (parsed.error.toLowerCase().includes('offline')) {
        return 'Tidak dapat terhubung ke server Firebase. Periksa koneksi internet Anda.';
      }
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  return rawMsg || fallback;
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
