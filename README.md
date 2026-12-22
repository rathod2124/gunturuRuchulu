# Gunturu Ruchulu

The customer storefront and kitchen admin are separate Vite/React applications. Both use the same Firebase project; the customer website has no admin login or dashboard link.

```text
food/
â”œâ”€â”€ index.html, signin.html, public/    Customer storefront and sign-in
â”œâ”€â”€ admin-app/                          Independent kitchen admin project
â”œâ”€â”€ functions/src/index.ts              Shared trusted order backend
â”œâ”€â”€ firestore.rules                     Shared database access rules
â””â”€â”€ firebase.json                       Shared Firebase project config
```

## Customer app

```powershell
npm install
npm run dev
npm run build
```

The customer app uses the root `.env.local` Firebase web configuration. Phone authentication requires the deployed site's domain to be authorized in Firebase Authentication.

## Separate admin app

```powershell
Copy-Item admin-app/.env.example admin-app/.env.local
# Fill in the same Firebase web configuration values used by the customer app.
npm install --prefix admin-app
npm --prefix admin-app run dev
npm --prefix admin-app run build
```

The admin app has its own HTML entry, Vite config, package manifest, environment configuration, build output and email/password login. For Netlify, set the base directory to `admin-app`, build command to `npm run build`, and publish directory to `dist`. For Vercel, set the project root to `admin-app`, build command to `npm run build`, and output directory to `dist`. Build output is `admin-app/dist`. No hosting site or domain was created or deployed. Add the chosen admin hostname to Firebase Authentication's authorized domains before using it.

Create staff email/password users in Firebase Console â†’ Authentication â†’ Users. Admin users must also have a trusted Firebase custom claim with the role `owner`, `admin`, `kitchen` or `delivery`. From a trusted environment with Firebase Admin Application Default Credentials configured, run:

```powershell
node functions/set-staff-role.mjs <firebase-auth-uid> <owner|admin|kitchen|delivery>
```

The staff member must sign out and in again to refresh the token. Never assign roles from frontend code or commit service-account credentials.

## Shared order backend

Customer order creation and admin status changes use the Netlify Functions in netlify/functions/. The API verifies Firebase ID tokens, checks owner/staff custom claims for admin updates, validates catalog prices, computes totals, uses an idempotency key and transaction, and stores orders in orders/{uid}_{idempotencyKey}. Customer order reads and staff order reads continue through Firestore listeners and Firestore security rules. Cash on delivery is the only enabled payment method.

The Netlify setup, environment variables, two-site deployment flow and local development notes are in NETLIFY-DEPLOY.md. Netlify Functions replace the customer/admin callable-function requests; they do not require deploying the Firebase Cloud Functions under functions/. Recipe-based stock deduction and online payments are not implemented.
Firebase web configuration is client configuration and is stored in ignored `.env.local` files. Never put private service-account keys or payment secrets in `VITE_` variables.
