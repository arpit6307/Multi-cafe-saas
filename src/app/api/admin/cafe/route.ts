import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { getOrInitCafeSecurity } from "@/lib/cafe-security";
import { buildPublicTableDoc } from "@/lib/public-table-sync";
import { requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type { CafeConfig, CafeSecurityConfig, CafeTable } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner", "waiter", "kitchen"], {
      allowExpired: true,
    });
    const [cafe, security] = await Promise.all([
      db.getDoc<CafeConfig>("cafes", staff.cafe_id),
      getOrInitCafeSecurity(db, staff.cafe_id),
    ]);
    return NextResponse.json({ cafe, security });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as Partial<CafeConfig> & {
      security?: {
        anti_fake_order_enabled?: boolean;
        rotate_pin?: boolean;
        dine_in_pin?: string;
        geo_mode?: "gps_or_pin" | "strict_gps";
        cafe_lat?: number | null;
        cafe_lng?: number | null;
        geo_radius_m?: number;
      };
    };
    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner"]);

    const existing = await db.getDoc<CafeConfig>("cafes", staff.cafe_id);
    if (!existing) {
      return NextResponse.json({ error: "Cafe config not initialized" }, { status: 404 });
    }

    const rawLogo = typeof body.logo_url === "string" ? body.logo_url.trim().slice(0, 300) : undefined;
    const validLogo =
      rawLogo !== undefined &&
      (rawLogo === "" || rawLogo.startsWith("/") || /^https?:\/\//i.test(rawLogo))
        ? rawLogo
        : existing.logo_url;

    const updated: CafeConfig = {
      ...existing,
      name: body.name?.trim().slice(0, 100) || existing.name,
      tagline: body.tagline?.trim().slice(0, 200) ?? existing.tagline,
      logo_url: validLogo,
      contact_email:
        typeof body.contact_email === "string"
          ? body.contact_email.trim().slice(0, 120)
          : existing.contact_email ?? "",
      contact_phone:
        typeof body.contact_phone === "string"
          ? body.contact_phone.trim().slice(0, 24)
          : existing.contact_phone ?? "",
      location:
        typeof body.location === "string"
          ? body.location.trim().slice(0, 180)
          : existing.location ?? "",
      opening_hours:
        typeof body.opening_hours === "string"
          ? body.opening_hours.trim().slice(0, 80)
          : existing.opening_hours ?? "",
      gstin: body.gstin?.trim() ?? existing.gstin,
      gst_rate_pct:
        typeof body.gst_rate_pct === "number"
          ? Math.max(0, Math.min(28, body.gst_rate_pct))
          : existing.gst_rate_pct,
      wifi_name: body.wifi_name?.trim() ?? existing.wifi_name,
      wifi_pass: body.wifi_pass?.trim() ?? existing.wifi_pass,
      instagram_handle: body.instagram_handle?.trim() ?? existing.instagram_handle,
      upi_vpa: body.upi_vpa?.trim() || existing.upi_vpa,
      upi_name: body.upi_name?.trim() || existing.upi_name,
      happy_hour_enabled:
        typeof body.happy_hour_enabled === "boolean"
          ? body.happy_hour_enabled
          : existing.happy_hour_enabled,
      happy_hour_discount_pct:
        typeof body.happy_hour_discount_pct === "number"
          ? Math.max(0, Math.min(70, body.happy_hour_discount_pct))
          : existing.happy_hour_discount_pct,
      happy_hour_start: body.happy_hour_start || existing.happy_hour_start,
      happy_hour_end: body.happy_hour_end || existing.happy_hour_end,
      updated_at: new Date().toISOString(),
    };

    await db.setDoc("cafes", staff.cafe_id, { ...updated });

    const existingSecurity = await getOrInitCafeSecurity(db, staff.cafe_id);
    let nextSecurity: CafeSecurityConfig = existingSecurity;
    if (body.security) {
      const nextLat =
        body.security.cafe_lat === null
          ? null
          : typeof body.security.cafe_lat === "number" &&
            !Number.isNaN(body.security.cafe_lat)
          ? body.security.cafe_lat
          : existingSecurity.cafe_lat ?? null;
      const nextLng =
        body.security.cafe_lng === null
          ? null
          : typeof body.security.cafe_lng === "number" &&
            !Number.isNaN(body.security.cafe_lng)
          ? body.security.cafe_lng
          : existingSecurity.cafe_lng ?? null;
      const coordsChanged =
        nextLat !== (existingSecurity.cafe_lat ?? null) ||
        nextLng !== (existingSecurity.cafe_lng ?? null);

      nextSecurity = {
        ...existingSecurity,
        anti_fake_order_enabled:
          typeof body.security.anti_fake_order_enabled === "boolean"
            ? body.security.anti_fake_order_enabled
            : existingSecurity.anti_fake_order_enabled,
        geo_mode: "strict_gps",
        pin_version: coordsChanged
          ? (existingSecurity.pin_version || 1) + 1
          : existingSecurity.pin_version || 1,
        cafe_lat: nextLat,
        cafe_lng: nextLng,
        geo_radius_m:
          typeof body.security.geo_radius_m === "number"
            ? Math.max(30, Math.min(2000, Math.round(body.security.geo_radius_m)))
            : existingSecurity.geo_radius_m || 150,
        updated_at: new Date().toISOString(),
      };
      await db.setDoc("cafe_security", staff.cafe_id, { ...nextSecurity });
    }

    const tables = await db
      .queryEqual<CafeTable>("tables", "cafe_id", staff.cafe_id, 200)
      .catch(() => []);
    if (tables.length > 0) {
      await db
        .commitWrites(
          tables.map((t) => ({
            collection: "public_tables",
            docId: t.qr_token,
            data: buildPublicTableDoc(t, updated),
          }))
        )
        .catch(() => {});
    }
    await writeAuditLog(db, staff, "cafe_settings_update", "cafes", staff.cafe_id, {
      upi_vpa: updated.upi_vpa,
      happy_hour_enabled: updated.happy_hour_enabled,
    });

    return NextResponse.json({ cafe: updated, security: nextSecurity });
  } catch (err) {
    return apiError(err);
  }
}
