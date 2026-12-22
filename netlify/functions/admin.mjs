import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
let app;
export function services() {
  if (!app) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) throw new Error("Missing FIREBASE_SERVICE_ACCOUNT.");
    const account = JSON.parse(raw);
    account.private_key = String(account.private_key || "").replace(/\\n/g, "\n");
    app = getApps()[0] || initializeApp({ credential: cert(account), projectId: process.env.FIREBASE_PROJECT_ID || account.project_id });
  }
  return { auth: getAuth(app), db: getFirestore(app), FieldValue };
}
export class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
export function response(event, statusCode, body) {
  const origin = event.headers?.origin || event.headers?.Origin || "";
  const allowed = (process.env.ALLOWED_ORIGINS || "").split(",").map(v => v.trim()).filter(Boolean);
  if (origin && allowed.length && !allowed.includes(origin) && origin !== "http://localhost:5174" && origin !== "http://127.0.0.1:5174") return { statusCode: 403, body: JSON.stringify({ error: "Origin is not allowed." }) };
  return { statusCode, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": origin || "*", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" }, body: body === null ? "" : JSON.stringify(body) };
}
export function parseBody(event) { try { return JSON.parse(event.body || "{}"); } catch { throw new ApiError(400, "Invalid request body."); } }
export async function verifyUser(event) {
  const header = event.headers?.authorization || event.headers?.Authorization || "";
  const match = /^Bearer (.+)$/i.exec(header);
  if (!match) throw new ApiError(401, "Sign in before ordering.");
  try { return await services().auth.verifyIdToken(match[1]); } catch { throw new ApiError(401, "Sign in again and retry."); }
}
export function handleError(event, error) { const status = error instanceof ApiError ? error.status : 500; if (status === 500) console.error(error); return response(event, status, { error: status === 500 ? "Order service is temporarily unavailable." : error.message }); }
