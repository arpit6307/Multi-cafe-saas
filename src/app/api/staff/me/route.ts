import { NextResponse } from "next/server";
import {
  apiError,
  claimStaffInviteIfEligible,
  withVerifiedAuth,
} from "@/lib/api-helpers";
import { getOrInitCafeSecurity } from "@/lib/cafe-security";
import { resolveStaffCafeId } from "@/lib/staff-auth";
import type { StaffUser } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    let staff = await db.getDoc<StaffUser>("staff_users", caller.uid);

    // Activate verified invitees (e.g. Google Sign-In) on first portal entry.
    if (!staff) {
      staff = await claimStaffInviteIfEligible(caller, db);
    }

    if (!staff) {
      return NextResponse.json({ staff: null });
    }

    const cafeId = resolveStaffCafeId(staff);
    const security = staff.is_active
      ? await getOrInitCafeSecurity(db, cafeId).catch(() => null)
      : null;

    return NextResponse.json({
      staff: {
        id: staff.id,
        uid: staff.uid,
        name: staff.name,
        email: staff.email,
        role: staff.role,
        cafe_id: cafeId,
        is_active: staff.is_active,
      },
      cafeSecurity: security
        ? {
            anti_fake_order_enabled: security.anti_fake_order_enabled,
            has_geo_fence:
              typeof security.cafe_lat === "number" &&
              typeof security.cafe_lng === "number",
            geo_radius_m: security.geo_radius_m || 150,
          }
        : null,
    });
  } catch (err) {
    return apiError(err);
  }
}
