import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import {
  computeMaxRedeemableInr,
  LOYALTY_MIN_REDEEM_INR,
  LOYALTY_MIN_REDEEM_POINTS,
  pointsToRupees,
} from "@/lib/pricing";
import type { Bill, CafeConfig, LoyaltyAccount } from "@/lib/types";

interface RedeemBody {
  bill_id: string;
  discount_inr?: number;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as RedeemBody;
    if (!body.bill_id) {
      return NextResponse.json({ error: "bill_id is required" }, { status: 400 });
    }

    const { caller, db } = await withVerifiedAuth(request);
    const bill = await db.getDoc<Bill>("bills", body.bill_id);
    if (!bill) {
      return NextResponse.json({ error: "Bill not found" }, { status: 404 });
    }
    if (bill.guest_uid !== caller.uid) {
      return NextResponse.json({ error: "Forbidden for this bill" }, { status: 403 });
    }
    if (bill.status !== "unpaid") {
      return NextResponse.json(
        { error: "Loyalty points can only be applied on an unpaid bill." },
        { status: 409 }
      );
    }
    if ((bill.loyalty_discount || 0) > 0) {
      return NextResponse.json(
        { error: "Loyalty discount is already applied to this bill." },
        { status: 409 }
      );
    }
    if (bill.payers.some((p) => p.status !== "unpaid")) {
      return NextResponse.json(
        { error: "Cannot apply loyalty discount after a payment has started." },
        { status: 409 }
      );
    }

    const cafeId = bill.cafe_id || DEFAULT_CAFE_ID;
    const scopedId = `${cafeId}_${caller.uid}`;
    const [scopedLoyalty, legacyLoyalty, cafe] = await Promise.all([
      db.getDoc<LoyaltyAccount>("loyalty_accounts", scopedId),
      cafeId === DEFAULT_CAFE_ID
        ? db.getDoc<LoyaltyAccount>("loyalty_accounts", caller.uid)
        : Promise.resolve(null),
      db.getDoc<CafeConfig>("cafes", cafeId).catch(() => null),
    ]);

    const activeLoyalty =
      scopedLoyalty && (scopedLoyalty.points || 0) >= (legacyLoyalty?.points || 0)
        ? scopedLoyalty
        : legacyLoyalty ?? scopedLoyalty;

    if (!activeLoyalty || (activeLoyalty.points || 0) < LOYALTY_MIN_REDEEM_POINTS) {
      const currentPts = activeLoyalty?.points || 0;
      return NextResponse.json(
        {
          error: `You need at least ₹${LOYALTY_MIN_REDEEM_INR} (${LOYALTY_MIN_REDEEM_POINTS} points) to redeem. Current balance: ${currentPts} pts (₹${pointsToRupees(currentPts)}).`,
        },
        { status: 400 }
      );
    }

    const maxRedeemable = computeMaxRedeemableInr(activeLoyalty.points, bill.total);
    if (maxRedeemable < 1) {
      return NextResponse.json(
        { error: "Bill amount is too small to apply a loyalty discount." },
        { status: 400 }
      );
    }

    const requestedInr =
      typeof body.discount_inr === "number" && !Number.isNaN(body.discount_inr)
        ? Math.floor(body.discount_inr)
        : maxRedeemable;

    // Require at least ₹50 redemption when bill can support it; otherwise allow up to maxRedeemable
    const minRequiredApply = Math.min(LOYALTY_MIN_REDEEM_INR, maxRedeemable);
    const appliedDiscountInr = Math.max(
      minRequiredApply,
      Math.min(maxRedeemable, requestedInr)
    );
    const pointsUsed = appliedDiscountInr * 2; // ₹0.50 per point

    const nextTotal = Math.max(1, bill.subtotal + bill.tax + bill.tip - appliedDiscountInr);
    const splitWays = bill.split_ways;
    const baseShare = Math.floor(nextTotal / splitWays);
    const remainder = nextTotal - baseShare * splitWays;
    const updatedPayers = bill.payers.map((p, idx) => ({
      ...p,
      share_amount: baseShare + (idx === 0 ? remainder : 0),
    }));

    const nowIso = new Date().toISOString();
    const nextPoints = Math.max(0, activeLoyalty.points - pointsUsed);

    const writes: Array<{
      collection: string;
      docId: string;
      data: Record<string, unknown>;
      updateMask?: string[];
    }> = [
      {
        collection: "loyalty_accounts",
        docId: activeLoyalty.id,
        data: {
          points: nextPoints,
          last_order_id: bill.order_id,
          updated_at: nowIso,
        },
        updateMask: ["points", "last_order_id", "updated_at"],
      },
      {
        collection: "bills",
        docId: bill.id,
        data: {
          discount: (bill.discount || 0) + appliedDiscountInr,
          loyalty_discount: appliedDiscountInr,
          loyalty_points_used: pointsUsed,
          total: nextTotal,
          payers: updatedPayers,
          updated_at: nowIso,
        },
        updateMask: [
          "discount",
          "loyalty_discount",
          "loyalty_points_used",
          "total",
          "payers",
          "updated_at",
        ],
      },
    ];

    // Keep scoped & legacy docs synced for brew-and-co when both exist
    if (
      cafeId === DEFAULT_CAFE_ID &&
      scopedLoyalty &&
      legacyLoyalty &&
      scopedLoyalty.id !== activeLoyalty.id &&
      scopedLoyalty.points >= pointsUsed
    ) {
      writes.push({
        collection: "loyalty_accounts",
        docId: scopedLoyalty.id,
        data: {
          points: Math.max(0, scopedLoyalty.points - pointsUsed),
          last_order_id: bill.order_id,
          updated_at: nowIso,
        },
        updateMask: ["points", "last_order_id", "updated_at"],
      });
    } else if (
      cafeId === DEFAULT_CAFE_ID &&
      legacyLoyalty &&
      legacyLoyalty.id !== activeLoyalty.id &&
      legacyLoyalty.points >= pointsUsed
    ) {
      writes.push({
        collection: "loyalty_accounts",
        docId: legacyLoyalty.id,
        data: {
          points: Math.max(0, legacyLoyalty.points - pointsUsed),
          last_order_id: bill.order_id,
          updated_at: nowIso,
        },
        updateMask: ["points", "last_order_id", "updated_at"],
      });
    }

    await db.commitWrites(writes);

    return NextResponse.json({
      ok: true,
      cafeName: cafe?.name || "Smart Cafe",
      appliedDiscountInr,
      pointsUsed,
      remainingPoints: nextPoints,
      remainingValueInr: pointsToRupees(nextPoints),
      bill: {
        ...bill,
        discount: (bill.discount || 0) + appliedDiscountInr,
        loyalty_discount: appliedDiscountInr,
        loyalty_points_used: pointsUsed,
        total: nextTotal,
        payers: updatedPayers,
        updated_at: nowIso,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
