import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const [uid, rawRole] = process.argv.slice(2);
const role = String(rawRole || '').toLowerCase();
const allowed = new Set(['owner', 'admin', 'kitchen', 'delivery']);
if (!uid || !allowed.has(role)) {
  console.error('Usage: node set-staff-role.mjs <firebase-auth-uid> <owner|admin|kitchen|delivery>');
  process.exit(2);
}

// Run only in a trusted environment authenticated with Firebase Admin ADC.
// Never put service-account credentials in this repository or frontend.
initializeApp({ credential: applicationDefault(), projectId: process.env.GOOGLE_CLOUD_PROJECT || 'foodweb-application' });
const auth = getAuth();
const user = await auth.getUser(uid);
await auth.setCustomUserClaims(uid, { ...user.customClaims, role });
console.log(`Assigned the ${role} role to ${uid}. The user must sign out and back in to refresh the token.`);
