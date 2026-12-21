import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { pointsToRupees } from "@/lib/pricing";
import { requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type { CafeConfig, CustomerProfile, LoyaltyAccount } from "@/lib/types";

interface GiftPointsBody {
  customer_uid: string;
  customer_name?: string;
  points: number;
  reason?: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as GiftPointsBody;
    const customerUid = (body.customer_uid || "").trim();
    const giftPoints = Math.floor(Number(body.points) || 0);

    if (!customerUid) {
      return NextResponse.json(
        { error: "customer_uid is required" },
        { status: 400 }
      );
    }
    if (giftPoints < 1 || giftPoints > 100000) {
      return NextResponse.json(
        { error: "Points must be between 1 and 100,000." },
        { status: 400 }
      );
    }

    const { caller, db } = await withVerifiedAuth(request);
    const owner = await requireStaffMember(db, caller, ["owner"]);
    const cafeId = owner.cafe_id || DEFAULT_CAFE_ID;
    const loyaltyDocId = `${cafeId}_${customerUid}`;

    const [cafe, existingScoped, existingLegacy, existingCafeCustomer, existingCustomer] =
      await Promise.all([
        db.getDoc<CafeConfig>("cafes", cafeId).catch(() => null),
        db.getDoc<LoyaltyAccount>("loyalty_accounts", loyaltyDocId),
        cafeId === DEFAULT_CAFE_ID
          ? db.getDoc<LoyaltyAccount>("loyalty_accounts", customerUid)
          : Promise.resolve(null),
        db.getDoc<CustomerProfile>("cafe_customers", `${cafeId}_${customerUid}`).catch(() => null),
        cafeId === DEFAULT_CAFE_ID
          ? db.getDoc<CustomerProfile>("customers", customerUid).catch(() => null)
          : Promise.resolve(null),
      ]);

    const currentBase = Math.max(
      existingScoped?.points ?? 0,
      existingLegacy?.points ?? 0,
      existingCafeCustomer?.loyalty_points ?? 0
    );
    const nextPoints = Math.min(1_000_000, currentBase + giftPoints);
    const guestName =
      (
        body.customer_name ||
        existingScoped?.guest_name ||
        existingCafeCustomer?.name ||
        existingCustomer?.name ||
        "Customer"
      )
        .trim()
        .slice(0, 60) || "Customer";
    const nowIso = new Date().toISOString();
    const cafeName = cafe?.name || "Smart Cafe";

    const writes: Array<{
      collection: string;
      docId: string;
      data: Record<string, unknown>;
      updateMask?: string[];
    }> = [
      {
        collection: "loyalty_accounts",
        docId: loyaltyDocId,
        data: {
          id: loyaltyDocId,
          cafe_id: cafeId,
          cafe_name: cafeName,
          guest_uid: customerUid,
          guest_name: guestName,
          points: nextPoints,
          visits: existingScoped?.visits ?? existingCafeCustomer?.visits ?? 0,
          last_order_id: existingScoped?.last_order_id ?? null,
          updated_at: nowIso,
        },
      },
    ];

    if (cafeId === DEFAULT_CAFE_ID && existingLegacy) {
      writes.push({
        collection: "loyalty_accounts",
        docId: customerUid,
        data: {
          points: nextPoints,
          updated_at: nowIso,
        },
        updateMask: ["points", "updated_at"],
      });
    }

    if (existingCafeCustomer) {
      writes.push({
        collection: "cafe_customers",
        docId: existingCafeCustomer.id,
        data: { loyalty_points: nextPoints, updated_at: nowIso },
        updateMask: ["loyalty_points", "updated_at"],
      });
    }

    if (cafeId === DEFAULT_CAFE_ID && existingCustomer) {
      writes.push({
        collection: "customers",
        docId: existingCustomer.id,
        data: { loyalty_points: nextPoints, updated_at: nowIso },
        updateMask: ["loyalty_points", "updated_at"],
      });
    }

    await db.commitWrites(writes);
    await writeAuditLog(db, owner, "loyalty_points_gifted", "loyalty_accounts", loyaltyDocId, {
      customer_uid: customerUid,
      customer_name: guestName,
      points_added: giftPoints,
      new_balance: nextPoints,
      reason: (body.reason || "Owner Gift").slice(0, 80),
    });

    return NextResponse.json({
      ok: true,
      customerUid,
      customerName: guestName,
      addedPoints: giftPoints,
      newPoints: nextPoints,
      valueInr: pointsToRupees(nextPoints),
    });
  } catch (err) {
    return apiError(err);
  }
}
