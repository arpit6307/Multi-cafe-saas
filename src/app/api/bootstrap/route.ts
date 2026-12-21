import { NextResponse } from "next/server";
import {
  apiError,
  claimStaffInviteIfEligible,
  withVerifiedAuth,
} from "@/lib/api-helpers";
import { DEFAULT_CAFE_ID, INITIAL_MENU_CATEGORIES } from "@/lib/constants";
import { hashStaffPin } from "@/lib/pin";
import type { CafeConfig, MenuCategory, StaffRole, StaffUser } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      role?: StaffRole;
      pin?: string;
      cafe_name?: string;
      upi_vpa?: string;
      upi_name?: string;
    };

    const { caller, db } = await withVerifiedAuth(request);

    const [existingCallerStaff, initDoc] = await Promise.all([
      db.getDoc<StaffUser>("staff_users", caller.uid),
      db.getDoc<{ owner_uid: string }>("system", "init"),
    ]);

    let profile = existingCallerStaff ?? null;

    if (!profile) {
      profile = await claimStaffInviteIfEligible(caller, db);
    }

    if (!profile) {
      if (!initDoc) {
        const cleanPin = body.pin?.trim() || "";
        if (!/^\d{4,6}$/.test(cleanPin)) {
          return NextResponse.json(
            { error: "Staff confirmation PIN must be 4–6 digits" },
            { status: 400 }
          );
        }

        const cleanName = body.name?.trim() || "";
        if (!cleanName) {
          return NextResponse.json(
            { error: "Owner name is required" },
            { status: 400 }
          );
        }

        const existingCafe = await db.getDoc<CafeConfig>("cafes", DEFAULT_CAFE_ID);
        const cleanCafeName = body.cafe_name?.trim() || existingCafe?.name || "";
        const cleanUpiVpa = body.upi_vpa?.trim() || existingCafe?.upi_vpa || "";

        if (!existingCafe && (!cleanCafeName || !cleanUpiVpa)) {
          return NextResponse.json(
            { error: "Cafe name and Paytm/UPI ID (VPA) are required for initial setup" },
            { status: 400 }
          );
        }

        const pinHash = await hashStaffPin(cleanPin);
        const nowIso = new Date().toISOString();
        const ownerDoc: StaffUser = {
          id: caller.uid,
          uid: caller.uid,
          cafe_id: DEFAULT_CAFE_ID,
          name: cleanName,
          email: caller.email || "",
          role: "owner",
          pin_hash: pinHash,
          is_active: true,
          created_at: nowIso,
        };

        await db.commitWrites([
          {
            collection: "system",
            docId: "init",
            data: {
              id: "init",
              owner_uid: caller.uid,
              initialized_at: nowIso,
            },
            existsPrecondition: false,
          },
          {
            collection: "staff_users",
            docId: caller.uid,
            data: { ...ownerDoc },
          },
        ]);
        profile = ownerDoc;

        const [existingCounter, existingCategories] = await Promise.all([
          db.getDoc<{ last_number: number }>("counters", "orders"),
          db.listCollection<MenuCategory>("menu_categories", 10),
        ]);

        const initWrites: Array<{
          collection: string;
          docId: string;
          data: Record<string, unknown>;
        }> = [];

        if (!existingCafe) {
          const initialCafe: CafeConfig = {
            id: DEFAULT_CAFE_ID,
            name: cleanCafeName,
            tagline: "",
            logo_url: "/icon.svg",
            gstin: "",
            gst_rate_pct: 5,
            wifi_name: "",
            wifi_pass: "",
            instagram_handle: "",
            upi_vpa: cleanUpiVpa,
            upi_name: body.upi_name?.trim() || cleanCafeName,
            happy_hour_enabled: false,
            happy_hour_discount_pct: 0,
            happy_hour_start: "15:00",
            happy_hour_end: "18:00",
            owner_uid: caller.uid,
            subscription_plan: "pro",
            subscription_status: "active",
            subscription_expires_at: null,
            created_at: nowIso,
            updated_at: nowIso,
          };
          initWrites.push({
            collection: "cafes",
            docId: DEFAULT_CAFE_ID,
            data: { ...initialCafe },
          });
        }

        if (!existingCounter) {
          initWrites.push({
            collection: "counters",
            docId: `orders_${DEFAULT_CAFE_ID}`,
            data: { last_number: 0, updated_at: nowIso },
          });
        }

        if (existingCategories.length === 0) {
          for (const cat of INITIAL_MENU_CATEGORIES) {
            initWrites.push({
              collection: "menu_categories",
              docId: `${DEFAULT_CAFE_ID}_${cat.id}`,
              data: { ...cat, id: `${DEFAULT_CAFE_ID}_${cat.id}`, cafe_id: DEFAULT_CAFE_ID },
            });
          }
        }

        if (initWrites.length > 0) {
          await db.commitWrites(initWrites);
        }
      } else {
        return NextResponse.json(
          {
            error:
              "An owner is already registered for this cafe. Ask the owner to invite your email in Owner Admin.",
          },
          { status: 403 }
        );
      }
    }

    return NextResponse.json({
      ok: true,
      staff: {
        uid: profile.uid,
        name: profile.name,
        email: profile.email,
        role: profile.role,
        cafe_id: profile.cafe_id || DEFAULT_CAFE_ID,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
