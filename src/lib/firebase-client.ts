"use client";

import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  signOut,
  onAuthStateChanged,
  type Auth,
  type User,
} from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";

function cleanEnv(value: string | undefined, fallback: string): string {
  const cleaned = (value ?? "")
    .replace(/\\n|\\r/g, "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();
  return cleaned || fallback;
}

export const firebaseConfig = {
  apiKey: cleanEnv(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    "AIzaSyBx4xkW0HK4isFNAhddw8JKzYZrxVU53ck"
  ),
  authDomain: cleanEnv(
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    "cafe-ordering-system-7bf6e.firebaseapp.com"
  ),
  projectId: cleanEnv(
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    "cafe-ordering-system-7bf6e"
  ),
  storageBucket: cleanEnv(
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    "cafe-ordering-system-7bf6e.firebasestorage.app"
  ),
  messagingSenderId: cleanEnv(
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    "300054891936"
  ),
  appId: cleanEnv(
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    "1:300054891936:web:68a285d683a10aff3ce8c5"
  ),
};

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let cachedStorage: FirebaseStorage | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (cachedApp) return cachedApp;
  cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  return cachedApp;
}

export function getFirebaseAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  cachedAuth = getAuth(getFirebaseApp());
  return cachedAuth;
}

export function getFirebaseDb(): Firestore {
  if (cachedDb) return cachedDb;
  cachedDb = getFirestore(getFirebaseApp());
  return cachedDb;
}

export function getFirebaseStorage(): FirebaseStorage {
  if (cachedStorage) return cachedStorage;
  cachedStorage = getStorage(getFirebaseApp());
  return cachedStorage;
}

export async function signInWithGoogle(): Promise<User | null> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  try {
    const result = await signInWithPopup(auth, provider);
    return result.user;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? "";
    if (
      code === "auth/popup-blocked" ||
      code === "auth/operation-not-supported-in-this-environment"
    ) {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

export async function completeGoogleRedirectIfAny(): Promise<User | null> {
  const auth = getFirebaseAuth();
  const res = await getRedirectResult(auth);
  return res?.user ?? null;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  const auth = getFirebaseAuth();
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName?.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim() });
  }
  return cred.user;
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const auth = getFirebaseAuth();
  const user = auth.currentUser;
  if (!user || user.isAnonymous) {
    throw new Error("Please sign in with Google or Email & Password first.");
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

export function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? "";
  const message = err instanceof Error ? err.message : "Authentication failed";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password. Please check and try again.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Please Sign In instead.";
    case "auth/weak-password":
      return "Password should be at least 6 characters.";
    case "auth/popup-closed-by-user":
      return "Google sign-in popup was closed before completing login.";
    case "auth/unauthorized-domain":
      return "This domain is not yet added to Firebase Authorized Domains.";
    case "auth/operation-not-allowed":
      return "This sign-in provider is not enabled in Firebase Authentication yet.";
    default:
      return message;
  }
}

/**
 * Instantly signs the current user out of Firebase, clears local session cart
 * state, and navigates to `redirectTo` with zero stale-state flicker.
 */
export async function performInstantSignOut(
  redirectTo = "/login"
): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const key = window.sessionStorage.key(i);
        if (key?.startsWith("brewco_pending_cart_")) {
          keysToRemove.push(key);
        }
      }
      for (const k of keysToRemove) {
        window.sessionStorage.removeItem(k);
      }
    } catch {
      // ignore storage errors
    }
  }

  try {
    await Promise.race([
      signOut(getFirebaseAuth()),
      new Promise<void>((resolve) => setTimeout(resolve, 350)),
    ]);
  } catch {
    // ignore signOut errors and still navigate out immediately
  }

  if (typeof window !== "undefined") {
    window.location.replace(redirectTo);
  }
}

export {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
};
