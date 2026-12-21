import type { FirestoreServerClient } from "./firebase-server";
import type { CafeSecurityConfig, CafeTable, Order, TableCheckin } from "./types";

export const TABLE_TURNOVER_COOLDOWN_MS = 10_000;
export const CHECKIN_DURATION_MS = 4 * 60 * 60 * 1000;

export function generateLiveCafePin(): string {
  const blocked = new Set(["0000", "1111", "1234", "4321", "9999"]);
  for (let i = 0; i < 20; i++) {
    const candidate = String(1000 + Math.floor(Math.random() * 9000));
    if (!blocked.has(candidate)) return candidate;
  }
  return "4829";
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export type TableAvailabilityState =
  | "available"
  | "clearing"
  | "busy_self"
  | "busy_other";

export interface TableAvailability {
  state: TableAvailabilityState;
  cooldownSec: number;
  selectable: boolean;
  badge: string;
}

export function computeTableAvailability(
  table: Pick<
    CafeTable,
    "is_takeaway" | "status" | "active_order_id" | "active_guest_uid" | "available_after"
  >,
  viewerUid: string,
  nowMs: number
): TableAvailability {
  if (table.is_takeaway) {
    return {
      state: "available",
      cooldownSec: 0,
      selectable: true,
      badge: "AVAILABLE",
    };
  }

  const hasActiveDining =
    table.status !== "idle" || Boolean(table.active_order_id);

  if (hasActiveDining) {
    if (viewerUid && table.active_guest_uid === viewerUid) {
      return {
        state: "busy_self",
        cooldownSec: 0,
        selectable: true,
        badge: "YOUR TABLE · BUSY",
      };
    }
    return {
      state: "busy_other",
      cooldownSec: 0,
      selectable: false,
      badge: "BUSY",
    };
  }

  if (table.available_after) {
    const unlockMs = Date.parse(table.available_after);
    if (!Number.isNaN(unlockMs) && unlockMs > nowMs) {
      const cooldownSec = Math.max(1, Math.ceil((unlockMs - nowMs) / 1000));
      return {
        state: "clearing",
        cooldownSec,
        selectable: false,
        badge: `AVAILABLE IN ${cooldownSec}s`,
      };
    }
  }

  return {
    state: "available",
    cooldownSec: 0,
    selectable: true,
    badge: "AVAILABLE",
  };
}

export async function reconcileTableIfStale(
  db: FirestoreServerClient,
  table: CafeTable
): Promise<CafeTable> {
  if (table.is_takeaway) return table;
  if (table.status === "idle" && !table.active_order_id && !table.active_guest_uid) {
    return table;
  }

  const ordersOnTable = await db
    .queryEqual<Order>("orders", "table_id", table.id, 30)
    .catch(() => null);
  if (!ordersOnTable) return table;

  const liveOrder = ordersOnTable
    .filter((o) => o.status !== "paid" && o.status !== "cancelled")
    .sort((a, b) => b.order_number - a.order_number)[0];

  if (liveOrder) {
    // Ensure active_order_id / active_guest_uid match the real live order
    if (
      table.active_order_id !== liveOrder.id ||
      table.active_guest_uid !== liveOrder.guest_uid
    ) {
      const nowIso = new Date().toISOString();
      await db
        .updateFields("tables", table.id, {
          status: "eating",
          active_order_id: liveOrder.id,
          active_guest_uid: liveOrder.guest_uid,
          updated_at: nowIso,
        })
        .catch(() => {});
      return {
        ...table,
        status: "eating",
        active_order_id: liveOrder.id,
        active_guest_uid: liveOrder.guest_uid,
        updated_at: nowIso,
      };
    }
    return table;
  }

  // Zero unpaid/active orders exist on this table -> auto-heal stale lock to idle!
  const nowIso = new Date().toISOString();
  await db
    .updateFields("tables", table.id, {
      status: "idle",
      active_order_id: null,
      active_guest_uid: null,
      updated_at: nowIso,
    })
    .catch(() => {});
  return {
    ...table,
    status: "idle",
    active_order_id: null,
    active_guest_uid: null,
    updated_at: nowIso,
  };
}

export async function getOrInitCafeSecurity(
  db: FirestoreServerClient,
  cafeId: string
): Promise<CafeSecurityConfig> {
  const existing = await db
    .getDoc<CafeSecurityConfig>("cafe_security", cafeId)
    .catch(() => null);
  if (existing) {
    return existing;
  }

  const created: CafeSecurityConfig = {
    id: cafeId,
    cafe_id: cafeId,
    anti_fake_order_enabled: true,
    pin_version: 1,
    geo_mode: "strict_gps",
    cafe_lat: null,
    cafe_lng: null,
    geo_radius_m: 150,
    updated_at: new Date().toISOString(),
  };

  await db.setDoc("cafe_security", cafeId, { ...created }).catch(() => {});
  return created;
}

export async function checkGuestPresenceVerified(
  db: FirestoreServerClient,
  cafeId: string,
  tableId: string,
  guestUid: string
): Promise<{
  verified: boolean;
  antiFakeEnabled: boolean;
  hasGeoFence: boolean;
  method?: "gps" | "pin";
  security: CafeSecurityConfig;
}> {
  const security = await getOrInitCafeSecurity(db, cafeId);
  const hasGeoFence =
    typeof security.cafe_lat === "number" &&
    typeof security.cafe_lng === "number" &&
    !Number.isNaN(security.cafe_lat) &&
    !Number.isNaN(security.cafe_lng);

  if (!security.anti_fake_order_enabled || !hasGeoFence) {
    return {
      verified: true,
      antiFakeEnabled: security.anti_fake_order_enabled,
      hasGeoFence,
      security,
    };
  }

  const checkinId = `${cafeId}_${tableId}_${guestUid}`;
  const checkin = await db
    .getDoc<TableCheckin>("table_checkins", checkinId)
    .catch(() => null);

  const nowMs = Date.now();
  const isValid =
    Boolean(checkin) &&
    checkin!.method === "gps" &&
    checkin!.pin_version === (security.pin_version || 1) &&
    Date.parse(checkin!.expires_at) > nowMs;

  return {
    verified: isValid,
    antiFakeEnabled: true,
    hasGeoFence,
    method: isValid ? "gps" : undefined,
    security,
  };
}
