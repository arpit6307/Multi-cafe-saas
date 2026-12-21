import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import type { Bill, CafeTable, Order, Payment, StaffUser } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const orderIdParam = searchParams.get("orderId")?.trim();
    const token = searchParams.get("t")?.trim();

    const { caller, db } = await withVerifiedAuth(request);

    let orderId = orderIdParam;
    if (!orderId && token) {
      const tables = await db.queryEqual<CafeTable>("tables", "qr_token", token, 1);
      orderId = tables[0]?.active_order_id ?? undefined;
    }

    if (!orderId) {
      return NextResponse.json({ order: null, bill: null, payments: [] });
    }

    const staff = caller.isAnonymous
      ? null
      : await db.getDoc<StaffUser>("staff_users", caller.uid);
    const isStaff = Boolean(staff?.is_active);

    const [order, guestBills] = await Promise.all([
      db.getDoc<Order>("orders", orderId),
      isStaff
        ? db.queryEqual<Bill>("bills", "table_id", "", 1).catch(() => [])
        : db.queryEqual<Bill>("bills", "guest_uid", caller.uid, 30),
    ]);

    const allCandidateBills =
      isStaff && order
        ? await db.queryEqual<Bill>("bills", "table_id", order.table_id, 30)
        : guestBills;

    const bill =
      allCandidateBills.find(
        (b) => b.order_id === orderId || (b.order_ids && b.order_ids.includes(orderId))
      ) ?? null;

    const targetBillId = bill?.id;
    const payments = targetBillId
      ? isStaff
        ? await db.queryEqual<Payment>("payments", "bill_id", targetBillId, 20)
        : await db.queryEqualFilters<Payment>(
            "payments",
            [
              { fieldPath: "bill_id", value: targetBillId },
              { fieldPath: "guest_uid", value: caller.uid },
            ],
            20
          )
      : [];

    return NextResponse.json({
      order,
      bill,
      payments,
    });
  } catch (err) {
    return apiError(err);
  }
}
