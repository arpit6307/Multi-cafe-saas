import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { requireStaffMember } from "@/lib/staff-auth";
import type { Order } from "@/lib/types";

function escapeCsv(val: string | number | null | undefined): string {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner"]);

    const orders = await db.queryEqual<Order>("orders", "cafe_id", staff.cafe_id, 500);
    orders.sort((a, b) => b.order_number - a.order_number);

    const header = [
      "order_number",
      "table_label",
      "guest_name",
      "status",
      "subtotal",
      "discount",
      "tax",
      "total",
      "items",
      "placed_at",
      "paid_at",
    ].join(",");

    const rows = orders.map((o) => {
      const itemsText = o.items
        .filter((i) => i.status !== "cancelled")
        .map((i) => `${i.name} x${i.qty}`)
        .join("; ");
      return [
        escapeCsv(o.order_number),
        escapeCsv(o.table_label),
        escapeCsv(o.guest_name),
        escapeCsv(o.status),
        escapeCsv(o.subtotal),
        escapeCsv(o.discount),
        escapeCsv(o.tax),
        escapeCsv(o.total),
        escapeCsv(itemsText),
        escapeCsv(o.placed_at),
        escapeCsv(o.paid_at || ""),
      ].join(",");
    });

    const csv = [header, ...rows].join("\n");
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="cafe-sales-${new Date()
          .toISOString()
          .slice(0, 10)}.csv"`,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
