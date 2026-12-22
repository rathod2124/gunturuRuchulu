import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { collection, getFirestore, onSnapshot, orderBy, query } from 'firebase/firestore';
import type { Unsubscribe } from 'firebase/firestore';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
const configured = Object.values(config).every(Boolean);
export const firebaseApp = configured ? (getApps().length ? getApp() : initializeApp(config)) : null;
export const auth = firebaseApp ? getAuth(firebaseApp) : null;
export const db = firebaseApp ? getFirestore(firebaseApp) : null;
export const firebaseReady = Boolean(firebaseApp && auth && db);

export type CloudOrder = Record<string, any> & { id: string; status?: string; total?: number; createdAt?: any };
export function watchAdminOrders(next: (orders: CloudOrder[]) => void, fail: (error: Error) => void): Unsubscribe {
  if (!db) throw new Error('Firebase is not configured.');
  return onSnapshot(query(collection(db, 'orders'), orderBy('createdAt', 'desc')),
    snapshot => next(snapshot.docs.map(item => ({ id: item.id, ...item.data() }) as CloudOrder)), fail);
}
export async function updateOrderStatus(orderId: string, status: string, reason = ''): Promise<void> {
  const user = auth?.currentUser;
  if (!user) throw new Error('Sign in before managing orders.');
  const token = await user.getIdToken();
  const base = (import.meta.env.VITE_ORDER_API_BASE_URL || '').replace(/\/$/, '');
  const response = await fetch(base + '/api/update-order-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ orderId, status, reason }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Could not update the order.');
}
