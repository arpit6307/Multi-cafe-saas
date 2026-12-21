import { NextResponse } from "next/server";
import {
  apiError,
  claimStaffInviteIfEligible,
  withVerifiedAuth,
} from "@/lib/api-helpers";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { isPlatformAdmin } from "@/lib/platform-billing";
import { staffRoleToAppRole } from "@/lib/roles";
import type {
  CafeConfig,
  CustomerProfile,
  StaffUser,
  SubscriptionRequest,
} from "@/lib/types";

interface SyncCustomerInput {
  name?: string;
  phone?: string;
  photo_url?: string;
  cafe_id?: string;
}

function getIstDateKey(isoOrNow?: string): string {
  const d = isoOrNow ? new Date(isoOrNow) : new Date();
  if (Number.isNaN(d.getTime())) {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  }
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

async function resolveAndSyncUser(
  request: Request,
  input: SyncCustomerInput = {}
) {
  const { caller, db } = await withVerifiedAuth(request);
  const { searchParams } = new URL(request.url);
  const queryCafeId = searchParams.get("cafeId")?.trim() || "";
  const activeCafeId = input.cafe_id?.trim() || queryCafeId;
  const founderAdmin = isPlatformAdmin(caller.email, caller.uid);

  const [existingStaff, initDoc] = await Promise.all([
    db.getDoc<StaffUser>("staff_users", caller.uid),
    db.getDoc<{ owner_uid: string }>("system", "init"),
  ]);

  let staff = existingStaff;
  if (!staff) {
    staff = await claimStaffInviteIfEligible(caller, db);
  }

  if (staff) {
    if (!staff.is_active) {
      return NextResponse.json(
        {
          error: "Your staff account has been disabled by the cafe owner.",
          disabled: true,
        },
        { status: 403 }
      );
    }

    const cafeId = staff.cafe_id || DEFAULT_CAFE_ID;
    const cafeDoc = await db.getDoc<CafeConfig>("cafes", cafeId).catch(() => null);

    return NextResponse.json({
      role: staffRoleToAppRole(staff.role),
      cafeInitialized: Boolean(initDoc),
      isPlatformAdmin: founderAdmin,
      cafeId,
      cafeName: cafeDoc?.name || "Smart Cafe",
      staff: {
        id: staff.id,
        uid: staff.uid,
        cafe_id: cafeId,
        name: staff.name,
        email: staff.email,
        role: staff.role,
        is_active: staff.is_active,
        created_at: staff.created_at,
      },
      user: {
        uid: caller.uid,
        email: caller.email || staff.email,
        name: staff.name,
      },
    });
  }

  // Check if user submitted a pending/rejected paid subscription onboarding request
  let pendingSubscription: Omit<SubscriptionRequest, "pin_hash"> | null = null;
  try {
    const reqs = await db.queryEqual<SubscriptionRequest>(
      "subscription_requests",
      "owner_uid",
      caller.uid,
      5
    );
    reqs.sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
    const latest = reqs.find((r) => r.status === "pending" || r.status === "rejected");
    if (latest) {
      const { pin_hash: _pinHash, ...safeReq } = latest;
      void _pinHash;
      pendingSubscription = safeReq;
    }
  } catch {
    // non-fatal if collection unavailable
  }

  // Upsert customer identity globally AND per-cafe CRM (`cafe_customers/{cafeId}_{uid}`)
  const nowIso = new Date().toISOString();
  const fallbackName =
    input.name?.trim() ||
    caller.name?.trim() ||
    caller.email?.split("@")[0] ||
    "Customer";
  const cleanPhone = (input.phone ?? "").trim().slice(0, 24);
  const cleanPhoto = (input.photo_url ?? caller.picture ?? "").trim().slice(0, 500);

  let syncedName = fallbackName;
  try {
    const existingCustomer = await db.getDoc<CustomerProfile>(
      "customers",
      caller.uid
    );
    if (!existingCustomer) {
      const profileDoc: CustomerProfile = {
        id: caller.uid,
        uid: caller.uid,
        name: fallbackName.slice(0, 80),
        email: (caller.email || "").slice(0, 120),
        phone: cleanPhone,
        photo_url: cleanPhoto,
        visits: 1,
        total_orders: 0,
        total_spent: 0,
        loyalty_points: 0,
        favorite_items: [],
        notes: "",
        tags: ["Registered"],
        last_order_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };
      await db.setDoc("customers", caller.uid, { ...profileDoc });
    } else {
      syncedName =
        input.name?.trim() ||
        existingCustomer.name?.trim() ||
        fallbackName;

      const todayIst = getIstDateKey(nowIso);
      const lastActiveIst = getIstDateKey(existingCustomer.updated_at);
      const nextVisits =
        todayIst !== lastActiveIst
          ? (existingCustomer.visits ?? 0) + 1
          : Math.max(1, existingCustomer.visits ?? 1);

      await db.updateFields("customers", caller.uid, {
        name: syncedName.slice(0, 80),
        email: (caller.email || existingCustomer.email || "").slice(0, 120),
        phone: (cleanPhone || existingCustomer.phone || "").slice(0, 24),
        photo_url: (cleanPhoto || existingCustomer.photo_url || "").slice(0, 500),
        visits: nextVisits,
        updated_at: nowIso,
      });
    }

    // Per-cafe isolated customer record when visiting/ordering at a specific cafe
    if (activeCafeId) {
      const scopedDocId = `${activeCafeId}_${caller.uid}`;
      const existingCafeCust = await db.getDoc<CustomerProfile>(
        "cafe_customers",
        scopedDocId
      );
      if (!existingCafeCust) {
        const scopedDoc: CustomerProfile = {
          id: scopedDocId,
          uid: caller.uid,
          cafe_id: activeCafeId,
          name: syncedName.slice(0, 80),
          email: (caller.email || "").slice(0, 120),
          phone: cleanPhone,
          photo_url: cleanPhoto,
          visits: 1,
          total_orders: 0,
          total_spent: 0,
          loyalty_points: 0,
          favorite_items: [],
          notes: "",
          tags: ["Registered"],
          last_order_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        };
        await db.setDoc("cafe_customers", scopedDocId, { ...scopedDoc });
      } else {
        const todayIst = getIstDateKey(nowIso);
        const lastActiveIst = getIstDateKey(existingCafeCust.updated_at);
        const nextCafeVisits =
          todayIst !== lastActiveIst
            ? (existingCafeCust.visits ?? 0) + 1
            : Math.max(1, existingCafeCust.visits ?? 1);

        await db.updateFields("cafe_customers", scopedDocId, {
          name: syncedName.slice(0, 80),
          email: (caller.email || existingCafeCust.email || "").slice(0, 120),
          phone: (cleanPhone || existingCafeCust.phone || "").slice(0, 24),
          photo_url: (cleanPhoto || existingCafeCust.photo_url || "").slice(0, 500),
          visits: nextCafeVisits,
          updated_at: nowIso,
        });
      }
    }
  } catch (syncErr) {
    console.error("[auth/me] Failed syncing customer profile to Firestore:", syncErr);
  }

  return NextResponse.json({
    role: "customer",
    cafeInitialized: Boolean(initDoc),
    isPlatformAdmin: founderAdmin,
    pendingSubscription,
    staff: null,
    user: {
      uid: caller.uid,
      email: caller.email || "",
      name: syncedName,
    },
  });
}

export async function GET(request: Request) {
  try {
    return await resolveAndSyncUser(request);
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as SyncCustomerInput;
    return await resolveAndSyncUser(request, body);
  } catch (err) {
    return apiError(err);
  }
}
