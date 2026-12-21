import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { INITIAL_MENU_CATEGORIES } from "@/lib/constants";
import { hashStaffPin } from "@/lib/pin";
import { isPlatformAdmin, slugifyCafeId } from "@/lib/platform-billing";
import type {
  CafeConfig,
  CustomerProfile,
  StaffInvite,
  StaffUser,
  SubscriptionPlanId,
  SubscriptionRequest,
  SubscriptionStatus,
} from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action: "approve" | "reject" | "update_cafe" | "grant_free_trial";
      request_id?: string;
      rejection_reason?: string;
      cafe_id?: string;
      subscription_status?: SubscriptionStatus;
      subscription_plan?: SubscriptionPlanId;
      extend_days?: number;
      reset_from_now?: boolean;
      owner_email?: string;
      owner_name?: string;
      owner_uid?: string;
      cafe_name?: string;
      cafe_tagline?: string;
      cafe_upi_vpa?: string;
      pin?: string;
      trial_days?: number;
    };

    const { caller, db } = await withVerifiedAuth(request);
    if (!isPlatformAdmin(caller.email, caller.uid)) {
      return NextResponse.json(
        { error: "Platform Founder access required." },
        { status: 403 }
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();

    if (body.action === "approve" || body.action === "reject") {
      if (!body.request_id) {
        return NextResponse.json({ error: "request_id is required" }, { status: 400 });
      }
      const reqDoc = await db.getDoc<SubscriptionRequest>(
        "subscription_requests",
        body.request_id
      );
      if (!reqDoc) {
        return NextResponse.json(
          { error: "Subscription request not found" },
          { status: 404 }
        );
      }
      if (reqDoc.status !== "pending") {
        return NextResponse.json(
          { error: `Request is already ${reqDoc.status}.` },
          { status: 409 }
        );
      }

      if (body.action === "reject") {
        await db.updateFields("subscription_requests", reqDoc.id, {
          status: "rejected",
          rejection_reason: (body.rejection_reason || "Payment could not be verified").trim(),
          reviewed_at: nowIso,
          reviewed_by: caller.email || caller.uid,
        });
        return NextResponse.json({ ok: true, status: "rejected" });
      }

      // Approve & atomically provision the new cafe tenant + owner account + categories
      const expiresAt = new Date(
        now.getTime() + (reqDoc.duration_days || 30) * 86400_000
      ).toISOString();

      const cafeDoc: CafeConfig = {
        id: reqDoc.cafe_id,
        name: reqDoc.cafe_name,
        tagline: reqDoc.cafe_tagline || "Live QR Table Ordering · Bar & Kitchen",
        logo_url: "/icon.svg",
        contact_email: reqDoc.owner_email || "",
        contact_phone: reqDoc.owner_phone || "",
        location: "",
        opening_hours: "",
        gstin: "",
        gst_rate_pct: 5,
        wifi_name: "",
        wifi_pass: "",
        instagram_handle: "",
        upi_vpa: reqDoc.cafe_upi_vpa,
        upi_name: reqDoc.cafe_name,
        happy_hour_enabled: false,
        happy_hour_discount_pct: 0,
        happy_hour_start: "15:00",
        happy_hour_end: "18:00",
        owner_uid: reqDoc.owner_uid,
        subscription_plan: reqDoc.plan_id,
        subscription_status: "active",
        subscription_expires_at: expiresAt,
        created_at: nowIso,
        updated_at: nowIso,
      };

      const ownerDoc: StaffUser = {
        id: reqDoc.owner_uid,
        uid: reqDoc.owner_uid,
        cafe_id: reqDoc.cafe_id,
        name: reqDoc.owner_name,
        email: reqDoc.owner_email,
        role: "owner",
        pin_hash: reqDoc.pin_hash,
        is_active: true,
        created_at: nowIso,
      };

      const writes: Array<{
        collection: string;
        docId: string;
        data: Record<string, unknown>;
        updateMask?: string[];
      }> = [
        {
          collection: "subscription_requests",
          docId: reqDoc.id,
          data: {
            status: "approved",
            reviewed_at: nowIso,
            reviewed_by: caller.email || caller.uid,
          },
          updateMask: ["status", "reviewed_at", "reviewed_by"],
        },
        {
          collection: "cafes",
          docId: reqDoc.cafe_id,
          data: { ...cafeDoc },
        },
        {
          collection: "staff_users",
          docId: reqDoc.owner_uid,
          data: { ...ownerDoc },
        },
        {
          collection: "counters",
          docId: `orders_${reqDoc.cafe_id}`,
          data: { last_number: 0, updated_at: nowIso },
        },
        ...INITIAL_MENU_CATEGORIES.map((cat) => {
          const catId = `${reqDoc.cafe_id}_${cat.id}`;
          return {
            collection: "menu_categories",
            docId: catId,
            data: {
              ...cat,
              id: catId,
              cafe_id: reqDoc.cafe_id,
            },
          };
        }),
      ];

      await db.commitWrites(writes);
      return NextResponse.json({ ok: true, cafe: cafeDoc });
    }

    if (body.action === "update_cafe" && body.cafe_id) {
      const cafe = await db.getDoc<CafeConfig>("cafes", body.cafe_id);
      if (!cafe) {
        return NextResponse.json({ error: "Cafe not found" }, { status: 404 });
      }

      const updates: Record<string, unknown> = { updated_at: nowIso };
      if (body.subscription_status) {
        updates.subscription_status = body.subscription_status;
      }
      if (body.subscription_plan) {
        updates.subscription_plan = body.subscription_plan;
      }
      if (typeof body.extend_days === "number" && body.extend_days > 0) {
        const clampedDays = Math.min(3650, Math.max(1, Math.round(body.extend_days)));
        const baseMs =
          !body.reset_from_now &&
          cafe.subscription_expires_at &&
          new Date(cafe.subscription_expires_at).getTime() > now.getTime()
            ? new Date(cafe.subscription_expires_at).getTime()
            : now.getTime();
        updates.subscription_expires_at = new Date(
          baseMs + clampedDays * 86400_000
        ).toISOString();
        updates.subscription_status = "active";
      }

      await db.updateFields("cafes", cafe.id, updates);
      return NextResponse.json({ ok: true, cafe: { ...cafe, ...updates } });
    }

    if (body.action === "grant_free_trial") {
      const ownerEmail = (body.owner_email || "").trim().toLowerCase();
      const cafeName = (body.cafe_name || "").trim();
      const ownerName =
        (body.owner_name || "").trim() || ownerEmail.split("@")[0] || "Cafe Owner";
      const planId: SubscriptionPlanId =
        body.subscription_plan &&
        ["starter", "pro", "annual"].includes(body.subscription_plan)
          ? body.subscription_plan
          : "pro";
      const trialDays = Math.min(
        3650,
        Math.max(1, Math.round(Number(body.trial_days) || 14))
      );
      const pin = (body.pin || "1432").trim();

      if (!ownerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
        return NextResponse.json(
          { error: "Valid user email address is required for a free trial." },
          { status: 400 }
        );
      }
      if (!cafeName) {
        return NextResponse.json(
          { error: "Cafe name is required." },
          { status: 400 }
        );
      }
      if (!/^\d{4,6}$/.test(pin)) {
        return NextResponse.json(
          { error: "Confirmation PIN must be 4–6 digits." },
          { status: 400 }
        );
      }

      const [existingStaffList, matchingCustomers] = await Promise.all([
        db.queryEqual<StaffUser>("staff_users", "email", ownerEmail, 2).catch(() => []),
        db.queryEqual<CustomerProfile>("customers", "email", ownerEmail, 2).catch(() => []),
      ]);

      if (existingStaffList.length > 0) {
        return NextResponse.json(
          {
            error: `${ownerEmail} already belongs to cafe '${existingStaffList[0].cafe_id}'. Use the Extend / Trial period buttons directly on that cafe card below.`,
          },
          { status: 409 }
        );
      }

      const resolvedOwnerUid =
        (body.owner_uid || "").trim() || matchingCustomers[0]?.uid || matchingCustomers[0]?.id || "";

      let cafeId = slugifyCafeId(cafeName);
      const existingCafe = await db.getDoc<CafeConfig>("cafes", cafeId);
      if (existingCafe) {
        cafeId = `${cafeId.slice(0, 38)}-${Math.random().toString(36).slice(2, 6)}`;
      }

      const expiresAt = new Date(now.getTime() + trialDays * 86400_000).toISOString();
      const pinHash = await hashStaffPin(pin);

      const cafeDoc: CafeConfig = {
        id: cafeId,
        name: cafeName.slice(0, 100),
        tagline:
          (body.cafe_tagline || "").trim().slice(0, 200) ||
          "Live QR Table Ordering · Bar & Kitchen",
        logo_url: "/icon.svg",
        contact_email: ownerEmail.slice(0, 120),
        contact_phone: matchingCustomers[0]?.phone || "",
        location: "",
        opening_hours: "",
        gstin: "",
        gst_rate_pct: 5,
        wifi_name: "",
        wifi_pass: "",
        instagram_handle: "",
        upi_vpa: (body.cafe_upi_vpa || "").trim().slice(0, 100),
        upi_name: cafeName.slice(0, 100),
        happy_hour_enabled: false,
        happy_hour_discount_pct: 0,
        happy_hour_start: "15:00",
        happy_hour_end: "18:00",
        ...(resolvedOwnerUid ? { owner_uid: resolvedOwnerUid } : {}),
        subscription_plan: planId,
        subscription_status: "active",
        subscription_expires_at: expiresAt,
        created_at: nowIso,
        updated_at: nowIso,
      };

      const writes: Array<{
        collection: string;
        docId: string;
        data: Record<string, unknown>;
      }> = [
        {
          collection: "cafes",
          docId: cafeId,
          data: { ...cafeDoc },
        },
        {
          collection: "counters",
          docId: `orders_${cafeId}`,
          data: { last_number: 0, updated_at: nowIso },
        },
        ...INITIAL_MENU_CATEGORIES.map((cat) => {
          const catId = `${cafeId}_${cat.id}`;
          return {
            collection: "menu_categories",
            docId: catId,
            data: {
              ...cat,
              id: catId,
              cafe_id: cafeId,
            },
          };
        }),
      ];

      let activationMode: "direct" | "invite" = "invite";
      if (resolvedOwnerUid) {
        const ownerDoc: StaffUser = {
          id: resolvedOwnerUid,
          uid: resolvedOwnerUid,
          cafe_id: cafeId,
          name: ownerName.slice(0, 80),
          email: ownerEmail.slice(0, 120),
          role: "owner",
          pin_hash: pinHash,
          is_active: true,
          created_at: nowIso,
        };
        writes.push({
          collection: "staff_users",
          docId: resolvedOwnerUid,
          data: { ...ownerDoc },
        });
        activationMode = "direct";
      } else {
        const inviteDoc: StaffInvite = {
          id: ownerEmail,
          cafe_id: cafeId,
          email: ownerEmail,
          name: ownerName.slice(0, 80),
          role: "owner",
          pin_hash: pinHash,
          invited_by: (caller.email || caller.uid).slice(0, 80),
          created_at: nowIso,
        };
        writes.push({
          collection: "staff_invites",
          docId: ownerEmail,
          data: { ...inviteDoc },
        });
      }

      await db.commitWrites(writes);
      return NextResponse.json({
        ok: true,
        cafe: cafeDoc,
        activationMode,
        ownerEmail,
        trialDays,
      });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    return apiError(err);
  }
}
