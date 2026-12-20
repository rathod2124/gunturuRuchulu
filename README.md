# Gunturu Ruchulu

React storefront and kitchen dashboard with Firebase phone authentication, customer profile writes, Firebase Storage upload helpers, and callable Firestore order creation.

## Run locally

1. Copy `.env.example` to `.env.local` and add the Firebase web app values.
2. Enable **Phone** in Firebase Authentication and create a Firestore database and Storage bucket.
3. Run `npm install` then `npm run dev`.

Phone sign-in needs an authorized domain in Firebase Authentication. For local testing, add `localhost` and use Firebase phone test numbers to avoid real SMS charges.

## Firebase deployment

The Firebase CLI project alias points to `foodweb-application`. From this folder, run `firebase deploy --only firestore:rules,firestore:indexes,storage,functions` after signing in to the Firebase CLI. The starter Firestore and Storage rules are in `firestore.rules` and `storage.rules`.

Kitchen roles are read from Firebase custom claims (`owner`, `admin`, `kitchen`, `delivery`). Assign these only from a trusted Admin SDK environment. The dashboard link checks claims before opening the kitchen app.

## Order handling

Order creation runs through the `createOrder` callable function. It validates the signed-in phone, address, item IDs and quantities, calculates the total from a server-side sample catalogue, and uses an idempotency key. Firestore rules reject direct client order creation. Update the sample catalogue in `functions/src/index.ts` together with the storefront menu before using real menu data.

Only cash on delivery is enabled in this starter. Card and UPI are rejected by the callable until a Razorpay order and payment verification flow is implemented with server-held credentials. Recipe-based stock deductions are not enabled yet; this avoids client-side stock changes.

The Firebase web configuration in `.env.local` is public client configuration. The file is ignored by Git. Do not put service account credentials or Razorpay secrets in any `VITE_` variable.
