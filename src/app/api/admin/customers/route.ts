import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type {
  CafeConfig,
  CustomerOffer,
  CustomerProfile,
  LoyaltyAccount,
  Order,
} from "@/lib/types";

interface ReceiptDoc {
  id: string;
  order_id: string;
  guest_uid: string;
  channel: string;
  recipient: string;
}

export type CustomerRegularityTier =
  | "vip_regular"
  | "regular"
  | "new_customer"
  | "logged_in_only";

export interface CustomerTrackingRow {
  uid: string;
  name: string;
  email: string;
  phone: string;
  photo_url: string;
  visits: number;
  order_count: number;
  total_spent: number;
  avg_order_value: number;
  loyalty_points: number;
  regularity_tier: CustomerRegularityTier;
  usual_visit_slot: string;
  preferred_table: string | null;
  favorite_items: string[];
  item_breakdown: Array<{ name: string; count: number }>;
  joined_at: string | null;
  last_active_at: string | null;
  last_order_at: string | null;
  notes: string;
  orders: Array<{
    id: string;
    order_number: number;
    table_label: string;
    status: Order["status"];
    total: number;
    placed_at: string;
    items_summary: string;
  }>;
  offers: CustomerOffer[];
}

function getIstHour(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false,
  }).format(d);
  const hour = Number(hourStr);
  return Number.isFinite(hour) ? hour : null;
}

function computeUsualVisitSlot(timestamps: Array<string | null | undefined>): string {
  const counts: Record<string, number> = {
    "Morning (6 AM – 12 PM)": 0,
    "Afternoon (12 PM – 4 PM)": 0,
    "Evening (4 PM – 8 PM)": 0,
    "Night (8 PM – 12 AM)": 0,
    "Late Night (12 AM – 6 AM)": 0,
  };

  let total = 0;
  for (const ts of timestamps) {
    const h = getIstHour(ts);
    if (h === null) continue;
    total += 1;
    if (h >= 6 && h < 12) counts["Morning (6 AM – 12 PM)"] += 1;
    else if (h >= 12 && h < 16) counts["Afternoon (12 PM – 4 PM)"] += 1;
    else if (h >= 16 && h < 20) counts["Evening (4 PM – 8 PM)"] += 1;
    else if (h >= 20) counts["Night (8 PM – 12 AM)"] += 1;
    else counts["Late Night (12 AM – 6 AM)"] += 1;
  }

  if (total === 0) return "Not enough data";

  let topLabel = "Evening (4 PM – 8 PM)";
  let topCount = -1;
  for (const [label, count] of Object.entries(counts)) {
    if (count > topCount) {
      topCount = count;
      topLabel = label;
    }
  }
  return topLabel;
}

function computeRegularityTier(
  visits: number,
  orderCount: number
): CustomerRegularityTier {
  if (orderCount >= 3 || visits >= 4) return "vip_regular";
  if (orderCount >= 2 || visits >= 2) return "regular";
  if (orderCount === 1) return "new_customer";
  return "logged_in_only";
}

export async function GET(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    const owner = await requireStaffMember(db, caller, ["owner"]);

    const [
      cafeCustomers,
      legacyCustomers,
      orders,
      loyaltyAccounts,
      receipts,
      offers,
    ] = await Promise.all([
      db.queryEqual<CustomerProfile>("cafe_customers", "cafe_id", owner.cafe_id, 500).catch(() => []),
      owner.cafe_id === DEFAULT_CAFE_ID
        ? db.listCollection<CustomerProfile>("customers", 500).catch(() => [])
        : Promise.resolve([] as Array<CustomerProfile & { id: string }>),
      db.queryEqual<Order>("orders", "cafe_id", owner.cafe_id, 500),
      db.queryEqual<LoyaltyAccount>("loyalty_accounts", "cafe_id", owner.cafe_id, 500).catch(() => []),
      db.queryEqual<ReceiptDoc>("receipts", "cafe_id", owner.cafe_id, 500).catch(() => []),
      db.queryEqual<CustomerOffer>("customer_offers", "cafe_id", owner.cafe_id, 300).catch(() => []),
    ]);

    const customers = [...legacyCustomers, ...cafeCustomers];

    const customerMap = new Map(customers.map((c) => [c.uid || c.id, c]));
    const loyaltyMap = new Map(loyaltyAccounts.map((l) => [l.guest_uid || l.id, l]));

    const receiptPhoneMap = new Map<string, string>();
    for (const r of receipts) {
      if (
        r.guest_uid &&
        r.recipient &&
        (r.channel === "whatsapp" || r.channel === "email+whatsapp")
      ) {
        const digits = r.recipient.replace(/[^\d+]/g, "");
        if (digits.length >= 8 && !receiptPhoneMap.has(r.guest_uid)) {
          receiptPhoneMap.set(r.guest_uid, digits);
        }
      }
    }

    const offersByUid = new Map<string, CustomerOffer[]>();
    for (const offer of offers) {
      const list = offersByUid.get(offer.customer_uid) ?? [];
      list.push(offer);
      offersByUid.set(offer.customer_uid, list);
    }
    for (const list of offersByUid.values()) {
      list.sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
    }

    const ordersByUid = new Map<string, Order[]>();
    for (const ord of orders) {
      if (ord.status === "cancelled" || !ord.guest_uid) continue;
      const list = ordersByUid.get(ord.guest_uid) ?? [];
      list.push(ord);
      ordersByUid.set(ord.guest_uid, list);
    }

    const allUids = new Set<string>([
      ...customerMap.keys(),
      ...ordersByUid.keys(),
      ...loyaltyMap.keys(),
    ]);

    const rows: CustomerTrackingRow[] = [];

    for (const uid of allUids) {
      const cust = customerMap.get(uid);
      const loy = loyaltyMap.get(uid);
      const custOrders = (ordersByUid.get(uid) ?? []).sort(
        (a, b) => b.order_number - a.order_number
      );
      const custOffers = offersByUid.get(uid) ?? [];

      const totalSpent = custOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
      const distinctVisitDays = new Set(
        custOrders.map((o) => (o.placed_at || "").slice(0, 10)).filter(Boolean)
      ).size;

      const itemFrequency = new Map<string, number>();
      const tableFrequency = new Map<string, number>();
      for (const ord of custOrders) {
        if (ord.table_label) {
          tableFrequency.set(
            ord.table_label,
            (tableFrequency.get(ord.table_label) ?? 0) + 1
          );
        }
        const items = Array.isArray(ord.items) ? ord.items : [];
        for (const item of items) {
          if (item.status === "cancelled") continue;
          const cleanName = String(item.name || "Item").replace(" (Deal)", "");
          itemFrequency.set(
            cleanName,
            (itemFrequency.get(cleanName) ?? 0) + (Number(item.qty) || 1)
          );
        }
      }

      const itemBreakdown = Array.from(itemFrequency.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => ({ name, count }));

      const topFavorites = itemBreakdown.slice(0, 5).map((entry) => entry.name);
      const preferredTable =
        Array.from(tableFrequency.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ??
        null;

      const name =
        cust?.name?.trim() ||
        custOrders[0]?.guest_name?.trim() ||
        loy?.guest_name?.trim() ||
        "Customer";

      const visits = Math.max(cust?.visits ?? 0, loy?.visits ?? 0, distinctVisitDays, 1);
      const orderCount = Math.max(cust?.total_orders ?? 0, custOrders.length);
      const resolvedTotalSpent = Math.max(cust?.total_spent ?? 0, totalSpent);
      const avgOrderValue =
        orderCount > 0 ? Math.round(resolvedTotalSpent / orderCount) : 0;

      const lastOrderAt = custOrders[0]?.placed_at ?? cust?.last_order_at ?? null;
      const joinedAt =
        cust?.created_at ??
        custOrders[custOrders.length - 1]?.placed_at ??
        loy?.updated_at ??
        null;

      const activityTimestamps = [
        lastOrderAt,
        cust?.updated_at ?? null,
        loy?.updated_at ?? null,
      ].filter((t): t is string => Boolean(t));
      activityTimestamps.sort((a, b) => b.localeCompare(a));
      const lastActiveAt = activityTimestamps[0] ?? joinedAt;

      const usualVisitSlot = computeUsualVisitSlot([
        ...custOrders.map((o) => o.placed_at),
        cust?.updated_at,
      ]);

      rows.push({
        uid,
        name,
        email: cust?.email || "",
        phone: cust?.phone || receiptPhoneMap.get(uid) || "",
        photo_url: cust?.photo_url || "",
        visits,
        order_count: orderCount,
        total_spent: resolvedTotalSpent,
        avg_order_value: avgOrderValue,
        loyalty_points: loy?.points ?? cust?.loyalty_points ?? 0,
        regularity_tier: computeRegularityTier(visits, orderCount),
        usual_visit_slot: usualVisitSlot,
        preferred_table: preferredTable,
        favorite_items:
          topFavorites.length > 0 ? topFavorites : cust?.favorite_items ?? [],
        item_breakdown: itemBreakdown,
        joined_at: joinedAt,
        last_active_at: lastActiveAt,
        last_order_at: lastOrderAt,
        notes: cust?.notes || "",
        orders: custOrders.map((o) => ({
          id: o.id,
          order_number: o.order_number,
          table_label: o.table_label,
          status: o.status,
          total: Number(o.total) || 0,
          placed_at: o.placed_at || "",
          items_summary: (Array.isArray(o.items) ? o.items : [])
            .filter((i) => i.status !== "cancelled")
            .map((i) => `${i.name} ×${i.qty}`)
            .join(", "),
        })),
        offers: custOffers,
      });
    }

    rows.sort((a, b) => {
      const aTime = a.last_active_at || a.joined_at || "";
      const bTime = b.last_active_at || b.joined_at || "";
      if (bTime !== aTime) return bTime.localeCompare(aTime);
      return b.order_count - a.order_count;
    });

    return NextResponse.json({ customers: rows });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      customer_uid: string;
      customer_name: string;
      customer_phone?: string;
      code: string;
      discount_label: string;
      message: string;
    };

    if (
      !body.customer_uid ||
      !body.customer_name?.trim() ||
      !body.code?.trim() ||
      !body.discount_label?.trim() ||
      !body.message?.trim()
    ) {
      return NextResponse.json(
        {
          error:
            "customer_uid, customer_name, code, discount_label, and message are required",
        },
        { status: 400 }
      );
    }

    const { caller, db } = await withVerifiedAuth(request);
    const owner = await requireStaffMember(db, caller, ["owner"]);

    const cafe = await db.getDoc<CafeConfig>("cafes", owner.cafe_id).catch(() => null);
    const nowIso = new Date().toISOString();
    const offerId = `off_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const cleanPhone = (body.customer_phone ?? "").trim().slice(0, 24);

    const offer: CustomerOffer = {
      id: offerId,
      cafe_id: owner.cafe_id,
      cafe_name: cafe?.name || "Smart Cafe",
      customer_uid: body.customer_uid,
      customer_name: body.customer_name.trim().slice(0, 80),
      customer_phone: cleanPhone,
      code: body.code.trim().toUpperCase().slice(0, 32),
      discount_label: body.discount_label.trim().slice(0, 60),
      message: body.message.trim().slice(0, 600),
      sent_by: owner.name,
      created_at: nowIso,
    };

    await db.setDoc("customer_offers", offerId, { ...offer });

    if (cleanPhone) {
      const scopedCustId = `${owner.cafe_id}_${body.customer_uid}`;
      const existingCafeCust = await db
        .getDoc<CustomerProfile>("cafe_customers", scopedCustId)
        .catch(() => null);
      if (existingCafeCust && existingCafeCust.phone !== cleanPhone) {
        await db.updateFields("cafe_customers", scopedCustId, {
          phone: cleanPhone,
          updated_at: nowIso,
        });
      }
      if (owner.cafe_id === DEFAULT_CAFE_ID) {
        const existingCustomer = await db
          .getDoc<CustomerProfile>("customers", body.customer_uid)
          .catch(() => null);
        if (existingCustomer && existingCustomer.phone !== cleanPhone) {
          await db.updateFields("customers", body.customer_uid, {
            phone: cleanPhone,
            updated_at: nowIso,
          });
        }
      }
    }

    await writeAuditLog(db, owner, "send_whatsapp_offer", "customer_offers", offerId, {
      customer_uid: body.customer_uid,
      code: offer.code,
    });

    return NextResponse.json({ ok: true, offer }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
