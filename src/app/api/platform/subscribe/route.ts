import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { hashStaffPin } from "@/lib/pin";
import {
  findPlatformPlan,
  getPlatformBillingConfig,
  slugifyCafeId,
} from "@/lib/platform-billing";
import type { StaffUser, SubscriptionRequest } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    const list = await db.queryEqual<SubscriptionRequest>(
      "subscription_requests",
      "owner_uid",
      caller.uid,
      10
    );
    list.sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
    return NextResponse.json({
      requests: list.map((r) => ({
        ...r,
        pin_hash: undefined,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      owner_name?: string;
      owner_phone?: string;
      cafe_name?: string;
      cafe_tagline?: string;
      cafe_upi_vpa?: string;
      pin?: string;
      plan_id?: string;
      utr_number?: string;
    };

    const ownerName = body.owner_name?.trim() || "";
    const cafeName = body.cafe_name?.trim() || "";
    const cafeUpiVpa = body.cafe_upi_vpa?.trim() || "";
    const pin = body.pin?.trim() || "";
    const utrNumber = (body.utr_number || "").trim().toUpperCase();

    if (!ownerName || !cafeName || !cafeUpiVpa) {
      return NextResponse.json(
        { error: "Owner name, Cafe name, and Cafe Merchant UPI ID are required." },
        { status: 400 }
      );
    }
    if (!/^\d{4,6}$/.test(pin)) {
      return NextResponse.json(
        { error: "Staff confirmation PIN must be 4–6 digits." },
        { status: 400 }
      );
    }
    if (!utrNumber || utrNumber.length < 6) {
      return NextResponse.json(
        { error: "Please enter a valid UPI Transaction ID / UTR (at least 6 characters)." },
        { status: 400 }
      );
    }

    const { caller, db } = await withVerifiedAuth(request);

    const existingStaff = await db.getDoc<StaffUser>("staff_users", caller.uid);
    if (existingStaff) {
      return NextResponse.json(
        {
          error: `This account is already linked to a cafe staff profile (${existingStaff.role}). Use a fresh email or Google account to register a new cafe.`,
        },
        { status: 409 }
      );
    }

    const billingConfig = await getPlatformBillingConfig(db);
    const plan = findPlatformPlan(billingConfig, body.plan_id || "pro");
    if (!plan) {
      return NextResponse.json({ error: "Selected subscription plan not found." }, { status: 400 });
    }

    // Prevent duplicate pending submissions for the same owner
    const existingReqs = await db.queryEqual<SubscriptionRequest>(
      "subscription_requests",
      "owner_uid",
      caller.uid,
      10
    );
    const alreadyPending = existingReqs.find((r) => r.status === "pending");
    if (alreadyPending) {
      return NextResponse.json(
        {
          error: `You already have a pending verification request for "${alreadyPending.cafe_name}" (UTR: ${alreadyPending.utr_number}).`,
          request: { ...alreadyPending, pin_hash: undefined },
        },
        { status: 409 }
      );
    }

    const nowIso = new Date().toISOString();
    const reqId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const cafeId = slugifyCafeId(cafeName);
    const pinHash = await hashStaffPin(pin);

    const reqDoc: SubscriptionRequest = {
      id: reqId,
      cafe_id: cafeId,
      owner_uid: caller.uid,
      owner_name: ownerName.slice(0, 80),
      owner_email: (caller.email || "").slice(0, 120),
      owner_phone: (body.owner_phone || "").trim().slice(0, 24),
      cafe_name: cafeName.slice(0, 80),
      cafe_tagline:
        (body.cafe_tagline || "").trim().slice(0, 120) ||
        "Live QR Table Ordering · Bar & Kitchen",
      cafe_upi_vpa: cafeUpiVpa.slice(0, 80),
      pin_hash: pinHash,
      plan_id: plan.id,
      plan_name: plan.name,
      amount: plan.price_inr,
      duration_days: plan.duration_days,
      utr_number: utrNumber.slice(0, 48),
      status: "pending",
      created_at: nowIso,
      reviewed_at: null,
      reviewed_by: null,
    };

    await db.setDoc("subscription_requests", reqId, { ...reqDoc });

    return NextResponse.json(
      {
        ok: true,
        request: {
          ...reqDoc,
          pin_hash: undefined,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return apiError(err);
  }
}
