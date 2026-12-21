import { DEFAULT_CAFE_ID } from "./constants";
import { AuthError, type FirestoreServerClient, type VerifiedCaller } from "./firebase-server";
import { verifyStaffPin } from "./pin";
import { isCafeSubscriptionActive, isPlatformAdmin } from "./platform-billing";
import type { CafeConfig, StaffRole, StaffUser } from "./types";

export function resolveStaffCafeId(staff: Pick<StaffUser, "cafe_id">): string {
  return staff.cafe_id || DEFAULT_CAFE_ID;
}

export function matchesCafe<T extends { cafe_id?: string }>(
  doc: T,
  cafeId: string
): boolean {
  return (doc.cafe_id || DEFAULT_CAFE_ID) === cafeId;
}

export async function requireStaffMember(
  db: FirestoreServerClient,
  caller: VerifiedCaller,
  allowedRoles: StaffRole[] = ["owner", "waiter", "kitchen"],
  options?: { allowExpired?: boolean }
): Promise<StaffUser & { cafe_id: string }> {
  if (caller.isAnonymous) {
    throw new AuthError("Staff sign-in required", 403);
  }
  const staffDoc = await db.getDoc<StaffUser>("staff_users", caller.uid);
  if (!staffDoc || !staffDoc.is_active) {
    throw new AuthError("Account is not registered as active cafe staff", 403);
  }
  if (!allowedRoles.includes(staffDoc.role)) {
    throw new AuthError(
      `Role '${staffDoc.role}' is not authorized for this action`,
      403
    );
  }

  const cafeId = resolveStaffCafeId(staffDoc);
  if (!options?.allowExpired && !isPlatformAdmin(caller.email, caller.uid)) {
    const cafe = await db.getDoc<CafeConfig>("cafes", cafeId).catch(() => null);
    if (cafe && !isCafeSubscriptionActive(cafe)) {
      throw new AuthError(
        "Your cafe subscription has expired or is suspended. Please renew to continue.",
        402
      );
    }
  }

  return {
    ...staffDoc,
    cafe_id: cafeId,
  };
}

export async function requireStaffWithPin(
  db: FirestoreServerClient,
  caller: VerifiedCaller,
  pin: string,
  allowedRoles: StaffRole[] = ["owner", "waiter"]
): Promise<StaffUser & { cafe_id: string }> {
  const staff = await requireStaffMember(db, caller, allowedRoles);
  if (!pin || typeof pin !== "string") {
    throw new AuthError("Staff PIN is required for confirmation", 400);
  }
  const valid = await verifyStaffPin(pin, staff.pin_hash);
  if (!valid) {
    throw new AuthError("Invalid Staff PIN", 403);
  }
  return staff;
}

export async function writeAuditLog(
  db: FirestoreServerClient,
  actor: { uid: string; name: string; role: string; cafe_id?: string },
  action: string,
  entity: string,
  entityId: string,
  meta: Record<string, unknown> = {}
): Promise<void> {
  const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await db.setDoc("audit_log", id, {
    id,
    cafe_id: actor.cafe_id || DEFAULT_CAFE_ID,
    actor_uid: actor.uid,
    actor_name: actor.name,
    actor_role: actor.role,
    action,
    entity,
    entity_id: entityId,
    meta,
    at: new Date().toISOString(),
  });
}
