import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { TABLE_TURNOVER_COOLDOWN_MS } from "@/lib/cafe-security";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { generateRandomOrderLoyaltyPoints } from "@/lib/pricing";
import { matchesCafe, requireStaffWithPin, writeAuditLog } from "@/lib/staff-auth";
import type { Bill, CafeConfig, LoyaltyAccount, Order, Payment } from "@/lib/types";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      pin: string;
      observed_amount?: number;
      force_mismatch?: boolean;
    };

    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffWithPin(db, caller, body.pin, ["owner", "waiter"]);

    const payment = await db.getDoc<Payment>("payments", id);
    if (!payment) {
      return NextResponse.json({ error: "Payment not found" }, { status: 404 });
    }
    if (!matchesCafe(payment, staff.cafe_id)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    // PDF Safety Rule: "Ek ref dobara confirm nahi ho sakta"
    if (payment.status === "confirmed") {
      return NextResponse.json(
        { error: `Ref ${payment.upi_ref} is already confirmed and cannot be confirmed twice.` },
        { status: 409 }
      );
    }

    // PDF Timeout Rule: 15 min expiry
    if (new Date(payment.expires_at).getTime() < Date.now()) {
      await db.updateFields("payments", id, { status: "expired" });
      return NextResponse.json(
        { error: "This payment request expired after 15 minutes. Ask guest to retry." },
        { status: 400 }
      );
    }

    // PDF Safety Rule: "Amount mismatch ho to software warning dikhata hai"
    if (
      typeof body.observed_amount === "number" &&
      !Number.isNaN(body.observed_amount) &&
      Math.abs(body.observed_amount - payment.amount) > 0.01 &&
      !body.force_mismatch
    ) {
      return NextResponse.json(
        {
          error: `Amount mismatch! Expected ₹${payment.amount}, entered ₹${body.observed_amount}. Verify Paytm Business app carefully.`,
          mismatch: true,
        },
        { status: 409 }
      );
    }

    const bill = await db.getDoc<Bill>("bills", payment.bill_id);
    if (!bill) {
      return NextResponse.json({ error: "Associated bill not found" }, { status: 404 });
    }

    const nowIso = new Date().toISOString();
    const updatedPayers = bill.payers.map((p) =>
      p.index === payment.payer_index || p.payment_id === payment.id
        ? { ...p, status: "paid" as const, payment_id: payment.id }
        : p
    );
    const nextPaidAmount = Math.min(bill.total, (bill.paid_amount || 0) + payment.amount);
    const allSharesPaid =
      updatedPayers.every((p) => p.status === "paid") || nextPaidAmount >= bill.total;
    const nextBillStatus = allSharesPaid ? "paid" : "partially_paid";

    const cafeId = payment.cafe_id || DEFAULT_CAFE_ID;
    const isCompletingBill = allSharesPaid && bill.status !== "paid";
    const loyaltyDocId = `${cafeId}_${payment.guest_uid}`;

    let earnedOrderPoints = bill.loyalty_points_awarded ?? 0;
    let newLoyaltyBalance: number | null = null;

    if (isCompletingBill && !(bill.loyalty_points_awarded && bill.loyalty_points_awarded > 0)) {
      earnedOrderPoints = generateRandomOrderLoyaltyPoints();
    }

    const writes: Array<{
      collection: string;
      docId: string;
      data: Record<string, unknown>;
      updateMask?: string[];
    }> = [
      {
        collection: "payments",
        docId: id,
        data: {
          status: "confirmed",
          confirmed_by: staff.name,
          confirmed_at: nowIso,
        },
        updateMask: ["status", "confirmed_by", "confirmed_at"],
      },
      {
        collection: "bills",
        docId: bill.id,
        data: {
          paid_amount: nextPaidAmount,
          payers: updatedPayers,
          status: nextBillStatus,
          ...(earnedOrderPoints > 0 ? { loyalty_points_awarded: earnedOrderPoints } : {}),
          updated_at: nowIso,
        },
        updateMask: [
          "paid_amount",
          "payers",
          "status",
          ...(earnedOrderPoints > 0 ? ["loyalty_points_awarded"] : []),
          "updated_at",
        ],
      },
    ];

    // Expire any stale duplicate pending/awaiting_confirm attempts on this share or bill
    const siblingPayments = await db
      .queryEqual<Payment>("payments", "bill_id", bill.id, 30)
      .catch(() => []);
    for (const sib of siblingPayments) {
      if (
        sib.id !== id &&
        (sib.status === "pending" || sib.status === "awaiting_confirm") &&
        (allSharesPaid || sib.payer_index === payment.payer_index)
      ) {
        writes.push({
          collection: "payments",
          docId: sib.id,
          data: { status: "expired" },
          updateMask: ["status"],
        });
      }
    }

    if (allSharesPaid) {
      const targetOrderIds = Array.from(
        new Set(
          bill.order_ids && bill.order_ids.length > 0
            ? bill.order_ids
            : [payment.order_id]
        )
      );
      for (const oid of targetOrderIds) {
        writes.push({
          collection: "orders",
          docId: oid,
          data: { status: "paid", paid_at: nowIso, updated_at: nowIso },
          updateMask: ["status", "paid_at", "updated_at"],
        });
      }
      const availableAfterIso = new Date(
        Date.now() + TABLE_TURNOVER_COOLDOWN_MS
      ).toISOString();
      writes.push({
        collection: "tables",
        docId: payment.table_id,
        data: {
          status: "idle",
          active_order_id: null,
          active_guest_uid: null,
          available_after: availableAfterIso,
          updated_at: nowIso,
        },
        updateMask: [
          "status",
          "active_order_id",
          "active_guest_uid",
          "available_after",
          "updated_at",
        ],
      });
      const checkinId = `${cafeId}_${payment.table_id}_${payment.guest_uid}`;
      const existingCheckin = await db
        .getDoc("table_checkins", checkinId)
        .catch(() => null);
      if (existingCheckin) {
        writes.push({
          collection: "table_checkins",
          docId: checkinId,
          data: { expires_at: nowIso },
          updateMask: ["expires_at"],
        });
      }
    }

    if (isCompletingBill && earnedOrderPoints > 0 && !(bill.loyalty_points_awarded && bill.loyalty_points_awarded > 0)) {
      const [cafe, orderDoc, existingLoyalty, legacyLoyalty] = await Promise.all([
        db.getDoc<CafeConfig>("cafes", cafeId).catch(() => null),
        db.getDoc<Order>("orders", payment.order_id).catch(() => null),
        db.getDoc<LoyaltyAccount>("loyalty_accounts", loyaltyDocId).catch(() => null),
        cafeId === DEFAULT_CAFE_ID
          ? db.getDoc<LoyaltyAccount>("loyalty_accounts", payment.guest_uid).catch(() => null)
          : Promise.resolve(null),
      ]);

      const currentPts = Math.max(
        existingLoyalty?.points ?? 0,
        legacyLoyalty?.points ?? 0
      );
      newLoyaltyBalance = Math.min(1_000_000, currentPts + earnedOrderPoints);
      const guestName =
        (orderDoc?.guest_name || payment.payer_label || "Customer").slice(0, 60);
      const cafeName = cafe?.name || orderDoc?.cafe_name || "Smart Cafe";

      writes.push({
        collection: "loyalty_accounts",
        docId: loyaltyDocId,
        data: {
          id: loyaltyDocId,
          cafe_id: cafeId,
          cafe_name: cafeName,
          guest_uid: payment.guest_uid,
          guest_name: guestName,
          points: newLoyaltyBalance,
          visits: (existingLoyalty?.visits ?? 0) + 1,
          last_order_id: payment.order_id,
          updated_at: nowIso,
        },
      });

      if (cafeId === DEFAULT_CAFE_ID && legacyLoyalty) {
        writes.push({
          collection: "loyalty_accounts",
          docId: payment.guest_uid,
          data: {
            points: newLoyaltyBalance,
            visits: (legacyLoyalty.visits ?? 0) + 1,
            last_order_id: payment.order_id,
            updated_at: nowIso,
          },
          updateMask: ["points", "visits", "last_order_id", "updated_at"],
        });
      }
    }

    await db.commitWrites(writes);
    await writeAuditLog(db, staff, "payment_confirmed", "payments", id, {
      upi_ref: payment.upi_ref,
      amount: payment.amount,
      provider: payment.provider,
      utr_last6: payment.utr_last6,
      bill_status: nextBillStatus,
      ...(earnedOrderPoints > 0 ? { loyalty_points_awarded: earnedOrderPoints } : {}),
    });

    return NextResponse.json({
      payment: {
        ...payment,
        status: "confirmed",
        confirmed_by: staff.name,
        confirmed_at: nowIso,
      },
      billStatus: nextBillStatus,
      loyaltyPointsAwarded: earnedOrderPoints,
      newLoyaltyBalance,
    });
  } catch (err) {
    return apiError(err);
  }
}
