import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import {
  CHECKIN_DURATION_MS,
  checkGuestPresenceVerified,
  haversineMeters,
  reconcileTableIfStale,
} from "@/lib/cafe-security";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { checkRateLimit } from "@/lib/rate-limit";
import type { CafeTable, TableCheckin } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cafeId = searchParams.get("cafeId")?.trim() || DEFAULT_CAFE_ID;
    const tableId = searchParams.get("tableId")?.trim() || "";
    if (!tableId) {
      return NextResponse.json({ error: "tableId is required" }, { status: 400 });
    }

    const { caller, db } = await withVerifiedAuth(request);
    const [presence, cafeTables] = await Promise.all([
      checkGuestPresenceVerified(db, cafeId, tableId, caller.uid),
      db.queryEqual<CafeTable>("tables", "cafe_id", cafeId, 50).catch(() => []),
    ]);

    const busyTables = cafeTables.filter(
      (t) => !t.is_takeaway && (t.status !== "idle" || Boolean(t.active_order_id))
    );
    if (busyTables.length > 0) {
      await Promise.all(
        busyTables.map((t) => reconcileTableIfStale(db, t).catch(() => t))
      );
    }

    return NextResponse.json({
      verified: presence.verified,
      anti_fake_order_enabled: presence.antiFakeEnabled,
      has_geo_fence: presence.hasGeoFence,
      geo_radius_m: presence.security.geo_radius_m || 150,
      method: presence.method ?? null,
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      cafe_id?: string;
      table_id?: string;
      table_token?: string;
      lat?: number;
      lng?: number;
    };

    const { caller, db } = await withVerifiedAuth(request);

    let tableId = body.table_id?.trim() || "";
    let cafeId = body.cafe_id?.trim() || "";
    if (!tableId && body.table_token) {
      const found = await db.queryEqual<CafeTable>(
        "tables",
        "qr_token",
        body.table_token.trim(),
        1
      );
      if (found[0]) {
        tableId = found[0].id;
        cafeId = found[0].cafe_id || cafeId;
      }
    }
    if (!tableId) {
      return NextResponse.json(
        { error: "table_id or table_token is required" },
        { status: 400 }
      );
    }
    cafeId = cafeId || DEFAULT_CAFE_ID;

    const rate = checkRateLimit(
      `verify_gps_${cafeId}_${tableId}_${caller.uid}`,
      20,
      5 * 60_000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many GPS checks. Please retry in ${rate.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const presence = await checkGuestPresenceVerified(
      db,
      cafeId,
      tableId,
      caller.uid
    );
    const { security, hasGeoFence } = presence;

    if (!security.anti_fake_order_enabled || !hasGeoFence) {
      return NextResponse.json({
        verified: true,
        anti_fake_order_enabled: security.anti_fake_order_enabled,
        has_geo_fence: hasGeoFence,
        method: "open",
      });
    }

    if (
      typeof body.lat !== "number" ||
      typeof body.lng !== "number" ||
      Number.isNaN(body.lat) ||
      Number.isNaN(body.lng)
    ) {
      return NextResponse.json(
        {
          error:
            "Please allow GPS location permission in your browser to verify you are inside the cafe.",
        },
        { status: 400 }
      );
    }

    const radius = security.geo_radius_m || 150;
    const distanceMeters = haversineMeters(
      body.lat,
      body.lng,
      security.cafe_lat as number,
      security.cafe_lng as number
    );

    if (distanceMeters > radius) {
      return NextResponse.json(
        {
          error: `You are ${distanceMeters}m away from the cafe (GPS Geo-Fence limit: ${radius}m). Orders are only allowed when you are physically inside the cafe.`,
          distance_m: distanceMeters,
          limit_m: radius,
        },
        { status: 403 }
      );
    }

    const nowMs = Date.now();
    const checkinId = `${cafeId}_${tableId}_${caller.uid}`;
    const existingCheckin = await db
      .getDoc<TableCheckin>("table_checkins", checkinId)
      .catch(() => null);
    const checkin: TableCheckin = {
      id: checkinId,
      cafe_id: cafeId,
      table_id: tableId,
      guest_uid: caller.uid,
      method: "gps",
      pin_version: security.pin_version || 1,
      expires_at: new Date(nowMs + CHECKIN_DURATION_MS).toISOString(),
      created_at: existingCheckin?.created_at || new Date(nowMs).toISOString(),
    };

    await db.setDoc("table_checkins", checkinId, { ...checkin });

    return NextResponse.json({
      verified: true,
      method: "gps",
      distance_m: distanceMeters,
    });
  } catch (err) {
    return apiError(err);
  }
}
