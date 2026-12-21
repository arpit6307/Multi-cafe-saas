import type { FirestoreServerClient } from "./firebase-server";
import type { CafeConfig, CafeTable } from "./types";

export function buildPublicTableDoc(
  table: CafeTable,
  cafe: CafeConfig
): Record<string, unknown> {
  return {
    id: table.qr_token,
    cafe_id: table.cafe_id || cafe.id,
    table_id: table.id,
    label: table.label,
    seats: table.seats,
    is_takeaway: table.is_takeaway,
    is_active: table.is_active,
    cafe_name: cafe.name,
    cafe_logo_url: cafe.logo_url || "",
    contact_email: cafe.contact_email || "",
    location: cafe.location || "",
    tagline: cafe.tagline || "",
    happy_hour_enabled: Boolean(cafe.happy_hour_enabled),
    happy_hour_discount_pct: Number(cafe.happy_hour_discount_pct) || 0,
    happy_hour_start: cafe.happy_hour_start || "15:00",
    happy_hour_end: cafe.happy_hour_end || "18:00",
  };
}

export async function syncPublicTableSnapshot(
  db: FirestoreServerClient,
  table: CafeTable,
  cafe: CafeConfig
): Promise<void> {
  await db.setDoc("public_tables", table.qr_token, buildPublicTableDoc(table, cafe));
}
