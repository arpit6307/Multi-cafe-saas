import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { hashStaffPin, verifyStaffPin } from "@/lib/pin";
import { requireStaffMember, writeAuditLog } from "@/lib/staff-auth";

export async function GET(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner", "waiter", "kitchen"]);

    return NextResponse.json({
      staff: {
        id: staff.id,
        uid: staff.uid,
        name: staff.name,
        email: staff.email,
        role: staff.role,
        cafe_id: staff.cafe_id,
        is_active: staff.is_active,
        created_at: staff.created_at,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      current_pin?: string;
      new_pin?: string;
    };

    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner", "waiter", "kitchen"]);

    const updates: Record<string, unknown> = {};
    if (typeof body.name === "string" && body.name.trim()) {
      updates.name = body.name.trim().slice(0, 80);
    }

    if (body.new_pin) {
      if (!/^\d{4,6}$/.test(body.new_pin.trim())) {
        return NextResponse.json(
          { error: "New PIN must be 4 to 6 digits" },
          { status: 400 }
        );
      }
      if (!body.current_pin || !(await verifyStaffPin(body.current_pin.trim(), staff.pin_hash))) {
        return NextResponse.json(
          { error: "Current PIN is incorrect" },
          { status: 403 }
        );
      }
      updates.pin_hash = await hashStaffPin(body.new_pin.trim());
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "No profile changes supplied" },
        { status: 400 }
      );
    }

    await db.updateFields("staff_users", staff.uid, updates);
    await writeAuditLog(db, staff, "self_profile_update", "staff_users", staff.uid, {
      name_changed: Boolean(updates.name),
      pin_changed: Boolean(updates.pin_hash),
    });

    return NextResponse.json({
      staff: {
        id: staff.id,
        uid: staff.uid,
        name: (updates.name as string) || staff.name,
        email: staff.email,
        role: staff.role,
        cafe_id: staff.cafe_id,
        is_active: staff.is_active,
        created_at: staff.created_at,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
