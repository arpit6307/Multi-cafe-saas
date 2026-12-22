import { createVerify } from "node:crypto";
import {
  fromFirestoreDocument,
  toFirestoreFields,
  toFirestoreValue,
  type FirestoreRestDocument,
} from "./firestore-rest";

function cleanServerEnv(value: string | undefined, fallback: string): string {
  const cleaned = (value ?? "")
    .replace(/\\n|\\r/g, "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();
  return cleaned || fallback;
}

const PROJECT_ID = cleanServerEnv(
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  "cafe-ordering-system-7bf6e"
);
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

function hasAdminCredentials(): boolean {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim() ||
      (process.env.FIREBASE_CLIENT_EMAIL?.trim() &&
        process.env.FIREBASE_PRIVATE_KEY?.trim()) ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()
  );
}

interface AdminSdkHandle {
  app: import("firebase-admin/app").App;
  getAuth: typeof import("firebase-admin/auth").getAuth;
  getFirestore: typeof import("firebase-admin/firestore").getFirestore;
}

let cachedAdminSdk: AdminSdkHandle | null | undefined = undefined;

async function getAdminSdkSafe(): Promise<AdminSdkHandle | null> {
  if (cachedAdminSdk !== undefined) return cachedAdminSdk;
  if (!hasAdminCredentials()) {
    cachedAdminSdk = null;
    return null;
  }

  try {
    const [{ cert, getApps, initializeApp, applicationDefault }, { getAuth }, { getFirestore }] =
      await Promise.all([
        import("firebase-admin/app"),
        import("firebase-admin/auth"),
        import("firebase-admin/firestore"),
      ]);

    let app: import("firebase-admin/app").App;
    if (getApps().length > 0) {
      app = getApps()[0];
    } else if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim()) {
      const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY.trim();
      const parsed = JSON.parse(raw);
      app = initializeApp({ credential: cert(parsed), projectId: PROJECT_ID });
    } else if (
      process.env.FIREBASE_CLIENT_EMAIL?.trim() &&
      process.env.FIREBASE_PRIVATE_KEY?.trim()
    ) {
      app = initializeApp({
        credential: cert({
          projectId: PROJECT_ID,
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL.trim(),
          privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
        }),
        projectId: PROJECT_ID,
      });
    } else {
      app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
    }

    cachedAdminSdk = { app, getAuth, getFirestore };
    return cachedAdminSdk;
  } catch (err) {
    console.warn(
      "[firebase-server] Admin SDK unavailable; falling back to REST/JWT verifier:",
      err instanceof Error ? err.message : err
    );
    cachedAdminSdk = null;
    return null;
  }
}

export interface VerifiedCaller {
  uid: string;
  email: string | null;
  name: string | null;
  picture: string | null;
  emailVerified: boolean;
  isAnonymous: boolean;
  idToken: string;
}

function decodeBase64Url(input: string): string {
  const pad = input.length % 4 === 0 ? "" : "=".repeat(4 - (input.length % 4));
  return Buffer.from(input.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64").toString(
    "utf8"
  );
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }
  const res = await fetch(
    "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
  );
  if (!res.ok) {
    throw new Error("Unable to fetch Firebase public certificates");
  }
  const cacheControl = res.headers.get("cache-control") || "";
  const match = cacheControl.match(/max-age=(\d+)/);
  const maxAgeMs = match ? Number(match[1]) * 1000 : 3600_000;
  const certs = (await res.json()) as Record<string, string>;
  cachedCerts = { certs, expiresAt: now + maxAgeMs };
  return certs;
}

export async function verifyCallerToken(
  request: Request
): Promise<VerifiedCaller> {
  const authHeader = request.headers.get("authorization") || "";
  const idToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  if (!idToken) {
    throw new AuthError("Missing Authorization Bearer token", 401);
  }

  const adminSdk = await getAdminSdkSafe();
  if (adminSdk) {
    const decoded = await adminSdk.getAuth(adminSdk.app).verifyIdToken(idToken);
    const isAnonymous = decoded.firebase?.sign_in_provider === "anonymous";
    if (isAnonymous) {
      throw new AuthError("Please sign in with Email/Password or Google", 401);
    }
    return {
      uid: decoded.uid,
      email: decoded.email ?? null,
      name: (decoded.name as string | undefined) ?? null,
      picture: (decoded.picture as string | undefined) ?? null,
      emailVerified: decoded.email_verified === true,
      isAnonymous: false,
      idToken,
    };
  }

  // Verify RS256 Firebase ID token locally using Google's official public x509 certs
  const parts = idToken.split(".");
  if (parts.length !== 3) {
    throw new AuthError("Invalid ID token format", 401);
  }

  const header = JSON.parse(decodeBase64Url(parts[0])) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(decodeBase64Url(parts[1])) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    email?: string;
    name?: string;
    picture?: string;
    email_verified?: boolean;
    firebase?: { sign_in_provider?: string };
  };

  if (header.alg !== "RS256" || !header.kid) {
    throw new AuthError("Unsupported token algorithm", 401);
  }
  if (payload.aud !== PROJECT_ID) {
    throw new AuthError("Token audience mismatch", 401);
  }
  if (payload.iss !== `https://securetoken.google.com/${PROJECT_ID}`) {
    throw new AuthError("Token issuer mismatch", 401);
  }
  if (!payload.sub || !payload.exp || payload.exp * 1000 < Date.now()) {
    throw new AuthError("Token expired or missing subject", 401);
  }

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new AuthError("Unknown token key ID", 401);
  }

  const verifier = createVerify("RSA-SHA256");
  verifier.update(`${parts[0]}.${parts[1]}`);
  const signatureValid = verifier.verify(certPem, parts[2], "base64url");
  if (!signatureValid) {
    throw new AuthError("Invalid token signature", 401);
  }

  const isAnonymous = payload.firebase?.sign_in_provider === "anonymous";
  if (isAnonymous) {
    throw new AuthError("Please sign in with Email/Password or Google", 401);
  }

  return {
    uid: payload.sub,
    email: payload.email ?? null,
    name: payload.name ?? null,
    picture: payload.picture ?? null,
    emailVerified: payload.email_verified === true,
    isAnonymous: false,
    idToken,
  };
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

export class FirestoreServerClient {
  private idToken: string;

  constructor(idToken: string) {
    this.idToken = idToken;
  }

  private async restFetch(url: string, init?: RequestInit): Promise<Response> {
    return fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.idToken}`,
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });
  }

  async getDoc<T = Record<string, unknown>>(
    collectionName: string,
    docId: string
  ): Promise<(T & { id: string }) | null> {
    const adminSdk = await getAdminSdkSafe();
    if (adminSdk) {
      const snap = await adminSdk.getFirestore(adminSdk.app)
        .collection(collectionName)
        .doc(docId)
        .get();
      if (!snap.exists) return null;
      return { id: snap.id, ...(snap.data() as T) };
    }

    const res = await this.restFetch(`${FIRESTORE_BASE}/${collectionName}/${docId}`);
    if (res.status === 404) return null;
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore getDoc failed (${res.status}): ${errText}`);
    }
    const doc = (await res.json()) as FirestoreRestDocument;
    return fromFirestoreDocument<T>(doc);
  }

  async listCollection<T = Record<string, unknown>>(
    collectionName: string,
    pageSize = 300
  ): Promise<Array<T & { id: string }>> {
    const adminSdk = await getAdminSdkSafe();
    if (adminSdk) {
      const snap = await adminSdk.getFirestore(adminSdk.app)
        .collection(collectionName)
        .limit(pageSize)
        .get();
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }));
    }

    const res = await this.restFetch(
      `${FIRESTORE_BASE}/${collectionName}?pageSize=${pageSize}`
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore listCollection failed (${res.status}): ${errText}`);
    }
    const json = (await res.json()) as { documents?: FirestoreRestDocument[] };
    return (json.documents ?? []).map((doc) => fromFirestoreDocument<T>(doc));
  }

  async queryEqual<T = Record<string, unknown>>(
    collectionName: string,
    fieldPath: string,
    value: string | number | boolean,
    limitCount = 50
  ): Promise<Array<T & { id: string }>> {
    const adminSdk = await getAdminSdkSafe();
    if (adminSdk) {
      const snap = await adminSdk.getFirestore(adminSdk.app)
        .collection(collectionName)
        .where(fieldPath, "==", value)
        .limit(limitCount)
        .get();
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }));
    }

    const res = await this.restFetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:runQuery`,
      {
        method: "POST",
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: collectionName }],
            where: {
              fieldFilter: {
                field: { fieldPath },
                op: "EQUAL",
                value: toFirestoreValue(value),
              },
            },
            limit: limitCount,
          },
        }),
      }
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore queryEqual failed (${res.status}): ${errText}`);
    }
    const rows = (await res.json()) as Array<{ document?: FirestoreRestDocument }>;
    return rows
      .filter((r) => Boolean(r.document))
      .map((r) => fromFirestoreDocument<T>(r.document!));
  }

  async queryEqualFilters<T = Record<string, unknown>>(
    collectionName: string,
    filters: Array<{ fieldPath: string; value: string | number | boolean }>,
    limitCount = 50
  ): Promise<Array<T & { id: string }>> {
    const adminSdk = await getAdminSdkSafe();
    if (adminSdk) {
      let q: FirebaseFirestore.Query = adminSdk.getFirestore(adminSdk.app).collection(
        collectionName
      );
      for (const f of filters) {
        q = q.where(f.fieldPath, "==", f.value);
      }
      const snap = await q.limit(limitCount).get();
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }));
    }

    const res = await this.restFetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:runQuery`,
      {
        method: "POST",
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: collectionName }],
            where: {
              compositeFilter: {
                op: "AND",
                filters: filters.map((f) => ({
                  fieldFilter: {
                    field: { fieldPath: f.fieldPath },
                    op: "EQUAL",
                    value: toFirestoreValue(f.value),
                  },
                })),
              },
            },
            limit: limitCount,
          },
        }),
      }
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore queryEqualFilters failed (${res.status}): ${errText}`);
    }
    const rows = (await res.json()) as Array<{ document?: FirestoreRestDocument }>;
    return rows
      .filter((r) => Boolean(r.document))
      .map((r) => fromFirestoreDocument<T>(r.document!));
  }

  async setDoc(
    collectionName: string,
    docId: string,
    data: Record<string, unknown>,
    precondition?: { exists: boolean }
  ): Promise<void> {
    const adminSdk = await getAdminSdkSafe();
    if (adminSdk) {
      const ref = adminSdk.getFirestore(adminSdk.app).collection(collectionName).doc(docId);
      if (precondition?.exists === false) {
        await ref.create(data);
      } else {
        await ref.set(data, { merge: true });
      }
      return;
    }

    const docName = `projects/${PROJECT_ID}/databases/(default)/documents/${collectionName}/${docId}`;
    const res = await this.restFetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:commit`,
      {
        method: "POST",
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: docName,
                fields: toFirestoreFields(data),
              },
              ...(precondition ? { currentDocument: precondition } : {}),
            },
          ],
        }),
      }
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore setDoc failed (${res.status}): ${errText}`);
    }
  }

  async updateFields(
    collectionName: string,
    docId: string,
    updates: Record<string, unknown>
  ): Promise<void> {
    const adminSdk = await getAdminSdkSafe();
    if (adminSdk) {
      await adminSdk.getFirestore(adminSdk.app)
        .collection(collectionName)
        .doc(docId)
        .update(updates);
      return;
    }

    const fieldPaths = Object.keys(updates).filter((k) => updates[k] !== undefined);
    const params = fieldPaths
      .map((f) => `updateMask.fieldPaths=${encodeURIComponent(f)}`)
      .join("&");

    const res = await this.restFetch(
      `${FIRESTORE_BASE}/${collectionName}/${docId}?${params}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          fields: toFirestoreFields(updates),
        }),
      }
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore updateFields failed (${res.status}): ${errText}`);
    }
  }

  async deleteDoc(collectionName: string, docId: string): Promise<void> {
    const adminSdk = await getAdminSdkSafe();
    if (adminSdk) {
      await adminSdk.getFirestore(adminSdk.app).collection(collectionName).doc(docId).delete();
      return;
    }

    const res = await this.restFetch(`${FIRESTORE_BASE}/${collectionName}/${docId}`, {
      method: "DELETE",
    });
    if (!res.ok && res.status !== 404) {
      const errText = await res.text();
      throw new Error(`Firestore deleteDoc failed (${res.status}): ${errText}`);
    }
  }

  async commitWrites(
    writes: Array<{
      collection: string;
      docId: string;
      data: Record<string, unknown>;
      existsPrecondition?: boolean;
      updateMask?: string[];
    }>
  ): Promise<void> {
    const adminSdk = await getAdminSdkSafe();
    if (adminSdk) {
      const db = adminSdk.getFirestore(adminSdk.app);
      await db.runTransaction(async (tx) => {
        for (const w of writes) {
          const ref = db.collection(w.collection).doc(w.docId);
          if (w.existsPrecondition === false) {
            tx.create(ref, w.data);
          } else if (w.updateMask) {
            tx.update(ref, w.data);
          } else {
            tx.set(ref, w.data, { merge: true });
          }
        }
      });
      return;
    }

    const restWrites = writes.map((w) => ({
      update: {
        name: `projects/${PROJECT_ID}/databases/(default)/documents/${w.collection}/${w.docId}`,
        fields: toFirestoreFields(w.data),
      },
      ...(w.updateMask
        ? { updateMask: { fieldPaths: w.updateMask } }
        : {}),
      ...(w.existsPrecondition !== undefined
        ? { currentDocument: { exists: w.existsPrecondition } }
        : {}),
    }));

    const res = await this.restFetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:commit`,
      {
        method: "POST",
        body: JSON.stringify({ writes: restWrites }),
      }
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore commitWrites failed (${res.status}): ${errText}`);
    }
  }
}
