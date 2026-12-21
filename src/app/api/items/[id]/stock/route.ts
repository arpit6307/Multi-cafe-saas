import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { matchesCafe, requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type { MenuItem } from "@/lib/types";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      is_available?: boolean;
    };

    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner", "waiter", "kitchen"]);

    const item = await db.getDoc<MenuItem>("menu_items", id);
    if (!item) {
      return NextResponse.json({ error: "Menu item not found" }, { status: 404 });
    }
    if (!matchesCafe(item, staff.cafe_id)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    const nextAvailable =
      typeof body.is_available === "boolean"
        ? body.is_available
        : !item.is_available;

    await db.updateFields("menu_items", id, { is_available: nextAvailable });
    await writeAuditLog(db, staff, "menu_stock_toggle", "menu_items", id, {
      item_name: item.name,
      is_available: nextAvailable,
    });

    return NextResponse.json({
      item: { ...item, is_available: nextAvailable },
    });
  } catch (err) {
    return apiError(err);
  }
}
