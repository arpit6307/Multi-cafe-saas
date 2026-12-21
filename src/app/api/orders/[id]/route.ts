import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { matchesCafe, resolveStaffCafeId } from "@/lib/staff-auth";
import type { Bill, Order, Payment, StaffUser } from "@/lib/types";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { caller, db } = await withVerifiedAuth(request);

    const order = await db.getDoc<Order>("orders", id);
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const staff = caller.isAnonymous
      ? null
      : await db.getDoc<StaffUser>("staff_users", caller.uid);
    const isStaff = Boolean(staff?.is_active && matchesCafe(order, resolveStaffCafeId(staff)));

    const [bills, payments] = await Promise.all([
      isStaff
        ? db.queryEqual<Bill>("bills", "order_id", id, 1)
        : db.queryEqualFilters<Bill>(
            "bills",
            [
              { fieldPath: "order_id", value: id },
              { fieldPath: "guest_uid", value: caller.uid },
            ],
            1
          ),
      isStaff
        ? db.queryEqual<Payment>("payments", "order_id", id, 20)
        : db.queryEqualFilters<Payment>(
            "payments",
            [
              { fieldPath: "order_id", value: id },
              { fieldPath: "guest_uid", value: caller.uid },
            ],
            20
          ),
    ]);

    return NextResponse.json({
      order,
      bill: bills[0] ?? null,
      payments,
    });
  } catch (err) {
    return apiError(err);
  }
}
