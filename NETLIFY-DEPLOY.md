# Free Netlify order backend setup

The customer site and the two authenticated order endpoints can run on Netlify's Free plan. Firebase Authentication and Firestore remain the identity and shared order database. The Firebase Cloud Functions source remains in functions/ but is no longer called by the customer or admin apps.

## 1. Deploy the customer site and API

Create a Netlify site from this repository. Use the repository root as the base directory; netlify.toml builds the Vite customer app and packages netlify/functions.

In the Netlify site environment variables, set:
- VITE_FIREBASE_API_KEY
- VITE_FIREBASE_AUTH_DOMAIN
- VITE_FIREBASE_PROJECT_ID = foodweb-application
- VITE_FIREBASE_STORAGE_BUCKET
- VITE_FIREBASE_MESSAGING_SENDER_ID
- VITE_FIREBASE_APP_ID
- VITE_FIREBASE_MEASUREMENT_ID
- FIREBASE_PROJECT_ID = foodweb-application
- FIREBASE_SERVICE_ACCOUNT = the complete JSON for a dedicated service account key. Store the JSON only in Netlify's secret environment variable UI. Do not commit it or paste it into chat.
- ALLOWED_ORIGINS = the exact customer and admin site origins, comma separated, for example https://customer-name.netlify.app,https://admin-name.netlify.app

Create a dedicated Google Cloud service account for the backend and grant it only the Firestore data access needed for orders (Cloud Datastore User). The Netlify functions verify Firebase ID tokens and use this account only on the server.

The public customer app calls /api/create-order. The function verifies the Firebase user, recalculates prices from the server catalogue, uses a transaction and idempotency key, and writes the order. The API is available at /.netlify/functions/create-order as well.

## 2. Deploy the admin app separately

Create a second Netlify site from the same repository. Set its base directory to admin-app, build command to npm run build, publish directory to dist. Set the VITE_FIREBASE_* variables there and set VITE_ORDER_API_BASE_URL to the full customer Netlify URL, without a trailing slash. Add the admin site origin to the customer site's ALLOWED_ORIGINS.

Add both Netlify hostnames to Firebase Authentication's authorized domains. Then sign into the admin site using the account with the owner custom claim. Order status changes call the customer site's /api/update-order-status function, which verifies the ID token and role before updating Firestore.

## 3. Local development

Customer order API requests need Netlify Dev; plain vite does not run Netlify Functions. Use Netlify CLI (npx netlify-cli dev) from the repository root and supply the same server-only credentials through untracked local environment variables. Do not put service-account JSON in Vite variables (names beginning VITE_) because those are bundled into browser code.

## Free-plan limits

Netlify Free has usage limits and can pause functions after the included quota is reached. Firestore and Authentication also remain subject to Firebase Spark quotas. Phone sign-in SMS limits still apply. COD only is supported; payment processing is not enabled.
