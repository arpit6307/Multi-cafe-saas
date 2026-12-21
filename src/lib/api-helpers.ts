import { NextResponse } from "next/server";
import {
  AuthError,
  FirestoreServerClient,
  verifyCallerToken,
  type VerifiedCaller,
} from "./firebase-server";
import { DEFAULT_CAFE_ID } from "./constants";
import type { StaffInvite, StaffUser } from "./types";

export async function withVerifiedAuth(request: Request) {
  const caller = await verifyCallerToken(request);
  const db = new FirestoreServerClient(caller.idToken);
  return { caller, db };
}

/**
 * Claims a pending staff email invite only when the caller holds a verified
 * email claim (e.g. Google Sign-In or verified Email/Password), preventing
 * unverified self-signup accounts from squatting on invited staff emails.
 */
export async function claimStaffInviteIfEligible(
  caller: VerifiedCaller,
  db: FirestoreServerClient
): Promise<StaffUser | null> {
  if (!caller.email || !caller.emailVerified) {
    return null;
  }
  const emailKey = caller.email.trim().toLowerCase();
  const invite = await db.getDoc<StaffInvite>("staff_invites", emailKey);
  if (!invite) {
    return null;
  }
  const activated: StaffUser = {
    id: caller.uid,
    uid: caller.uid,
    cafe_id: invite.cafe_id || DEFAULT_CAFE_ID,
    name: invite.name,
    email: emailKey,
    role: invite.role,
    pin_hash: invite.pin_hash,
    is_active: true,
    created_at: new Date().toISOString(),
  };
  await db.setDoc("staff_users", caller.uid, { ...activated });
  await db.deleteDoc("staff_invites", emailKey).catch(() => {});
  return activated;
}

export function apiError(err: unknown) {
  if (err instanceof AuthError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  const message = err instanceof Error ? err.message : "Unexpected server error";
  const status = message.includes("ALREADY_EXISTS") ? 409 : 500;
  return NextResponse.json({ error: message }, { status });
}

export function randomToken(prefix: string): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 8);
  return `${prefix}-${hex}`;
}
