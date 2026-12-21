import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { matchesCafe, requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type { Order } from "@/lib/types";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner", "waiter"]);

    const order = await db.getDoc<Order>("orders", id);
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    if (!matchesCafe(order, staff.cafe_id)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    if (order.status !== "placed") {
      return NextResponse.json({ order, alreadyConfirmed: true });
    }

    const nowIso = new Date().toISOString();
    const updatedItems = order.items.map((item) =>
      item.status === "placed" ? { ...item, status: "confirmed" as const } : item
    );

    await db.commitWrites([
      {
        collection: "orders",
        docId: id,
        data: {
          status: "confirmed",
          items: updatedItems,
          confirmed_at: nowIso,
          updated_at: nowIso,
        },
        updateMask: ["status", "items", "confirmed_at", "updated_at"],
      },
      {
        collection: "tables",
        docId: order.table_id,
        data: { status: "eating", updated_at: nowIso },
        updateMask: ["status", "updated_at"],
      },
    ]);

    await writeAuditLog(db, staff, "order_send_to_kitchen", "orders", id, {
      order_number: order.order_number,
    });

    return NextResponse.json({
      order: {
        ...order,
        status: "confirmed",
        items: updatedItems,
        confirmed_at: nowIso,
        updated_at: nowIso,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
