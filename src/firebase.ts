import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber, updateProfile } from 'firebase/auth';
import type { ConfirmationResult, User } from 'firebase/auth';
import { doc, getFirestore, serverTimestamp, collection, query, where, orderBy, onSnapshot, setDoc } from 'firebase/firestore';
import type { Unsubscribe } from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

const configured = Object.values(config).every(Boolean);
export const firebaseApp = configured ? (getApps().length ? getApp() : initializeApp(config)) : null;
export const auth = firebaseApp ? getAuth(firebaseApp) : null;
export const db = firebaseApp ? getFirestore(firebaseApp) : null;
export const storage = firebaseApp ? getStorage(firebaseApp) : null;
export const firebaseReady = Boolean(firebaseApp && auth && db);

if (firebaseApp && typeof window !== 'undefined') {
  void isSupported().then((supported) => { if (supported) getAnalytics(firebaseApp); }).catch(() => undefined);
}

export type PhoneChallenge = { verifier: RecaptchaVerifier; confirmation: ConfirmationResult };

export async function sendPhoneCode(phone: string): Promise<PhoneChallenge> {
  if (!auth) throw new Error('Firebase is not configured. Check the VITE_FIREBASE values in .env.local.');
  const verifier = new RecaptchaVerifier(auth, 'recaptcha-container', { size: 'normal' });
  try {
    const confirmation = await signInWithPhoneNumber(auth, phone, verifier);
    return { verifier, confirmation };
  } catch (error) {
    verifier.clear();
    throw error;
  }
}

export async function confirmPhoneCode(challenge: PhoneChallenge, code: string): Promise<User> {
  const result = await challenge.confirmation.confirm(code);
  return result.user;
}

export async function saveCustomerProfile(user: User, displayName: string, details?: { firstName?: string; lastName?: string; phoneNumber?: string }) {
  if (!db) throw new Error('Firebase is not configured.');
  const cleanName = displayName.trim();
  // Firestore is the profile source used by the app. Save it first so a
  // transient Firebase Auth profile-update timeout cannot block signup.
  await setDoc(doc(db, 'customers', user.uid), {
    uid: user.uid,
    displayName: cleanName,
    ...(details ?? {}),
    phoneNumber: details?.phoneNumber ?? user.phoneNumber ?? null,
    updatedAt: serverTimestamp(),
  }, { merge: true });
  try {
    await updateProfile(user, { displayName: cleanName });
  } catch (error) {
    // Auth's displayName is a convenience copy; the saved Firestore profile
    // remains authoritative and signup can still complete on Auth timeouts.
    console.warn('Customer profile saved; Firebase Auth display name sync deferred.', error);
  }
}

export type NewOrder = {
  idempotencyKey: string;
  customerName: string;
  phone: string;
  address: string;
  landmark?: string;
  instructions?: string;
  paymentMethod: 'UPI' | 'Card' | 'Cash on delivery';
  items: { dishId: number; name: string; variant?: string; quantity: number; unitPrice: number; spice: string }[];
};

export async function createOrder(order: NewOrder): Promise<{ orderId: string; subtotal: number; deliveryFee: number; total: number }> {
  const user = auth?.currentUser;
  if (!user) throw new Error('Sign in before placing an order.');
  const token = await user.getIdToken();
  const response = await fetch('/api/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(order),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Could not place your order.');
  return data;
}

export function watchCustomerOrders(uid: string, next: (orders: Record<string, unknown>[]) => void, fail: (error: Error) => void): Unsubscribe {
  if (!db) throw new Error('Firebase is not configured.');
  const ordersQuery = query(collection(db, 'orders'), where('customerId', '==', uid), orderBy('createdAt', 'desc'));
  return onSnapshot(ordersQuery, snapshot => next(snapshot.docs.map(item => ({ id: item.id, ...item.data() }))), fail);
}

export async function uploadCustomerFile(uid: string, file: File, folder = 'profile') {
  if (!storage) throw new Error('Firebase is not configured.');
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fileRef = ref(storage, `customers/${uid}/${folder}/${Date.now()}-${safeName}`);
  await uploadBytes(fileRef, file, { contentType: file.type });
  return getDownloadURL(fileRef);
}
