import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import {
  checkGuestPresenceVerified,
  computeTableAvailability,
  reconcileTableIfStale,
} from "@/lib/cafe-security";
import { computeItemUnitPrice, computeOrderTotals, computeSplitShares } from "@/lib/pricing";
import { checkRateLimit } from "@/lib/rate-limit";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { isCafeSubscriptionActive } from "@/lib/platform-billing";
import { matchesCafe, requireStaffMember, resolveStaffCafeId, writeAuditLog } from "@/lib/staff-auth";
import type {
  Bill,
  CafeConfig,
  CafeTable,
  CustomerProfile,
  MenuItem,
  Order,
  OrderItem,
} from "@/lib/types";

interface OrderRequestItem {
  item_id: string;
  qty: number;
  selected_option_ids?: string[];
  include_deal?: boolean;
  note?: string;
}

interface OrderRequestBody {
  table_token?: string;
  table_id?: string;
  idem_key: string;
  guest_name?: string;
  guest_count?: number;
  note?: string;
  manual?: boolean;
  items: OrderRequestItem[];
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as OrderRequestBody;
    if (!body.idem_key || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: "idem_key and at least 1 order item are required" },
        { status: 400 }
      );
    }

    const { caller, db } = await withVerifiedAuth(request);

    // Check existing idempotency key first so double-tap returns the exact same order
    const existingIdem = await db.getDoc<{ target_id: string }>(
      "idempotency_keys",
      `ord_${body.idem_key}`
    );
    if (existingIdem?.target_id) {
      const existingOrder = await db.getDoc<Order>("orders", existingIdem.target_id);
      if (existingOrder) {
        return NextResponse.json({ order: existingOrder, deduplicated: true });
      }
    }

    let staffActor: { uid: string; name: string; role: string; cafe_id?: string } | null = null;
    if (body.manual) {
      const staff = await requireStaffMember(db, caller, ["owner", "waiter"]);
      staffActor = {
        uid: staff.uid,
        name: staff.name,
        role: staff.role,
        cafe_id: resolveStaffCafeId(staff),
      };
    }

    let table: (CafeTable & { id: string }) | null = null;
    if (body.table_token) {
      const found = await db.queryEqual<CafeTable>("tables", "qr_token", body.table_token, 1);
      table = found[0] ?? null;
    } else if (body.table_id && body.manual) {
      table = await db.getDoc<CafeTable>("tables", body.table_id);
    }

    if (!table || !table.is_active) {
      return NextResponse.json({ error: "Valid active table required" }, { status: 404 });
    }

    const cafeId = table.cafe_id || DEFAULT_CAFE_ID;
    if (staffActor && !matchesCafe(table, staffActor.cafe_id || DEFAULT_CAFE_ID)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    table = await reconcileTableIfStale(db, table);

    // Enforce live table Busy & 10-second post-bill turnover lock
    const availability = computeTableAvailability(
      table,
      body.manual ? "" : caller.uid,
      Date.now()
    );
    if (!table.is_takeaway) {
      if (availability.state === "clearing") {
        return NextResponse.json(
          {
            error: `Table ${table.label} is clearing after the previous guest. Available in ${availability.cooldownSec}s.`,
          },
          { status: 409 }
        );
      }
      if (!body.manual && availability.state === "busy_other") {
        return NextResponse.json(
          {
            error: `${table.label} is currently busy with another dining guest. Pick an available table or ask staff.`,
          },
          { status: 409 }
        );
      }
    }

    // Enforce Anti-Fake Remote Order Presence Guard for customer self-orders
    if (!body.manual) {
      const presence = await checkGuestPresenceVerified(
        db,
        cafeId,
        table.id,
        caller.uid
      );
      if (!presence.verified) {
        return NextResponse.json(
          {
            error:
              "GPS Geo-Fence check required: Please verify your location inside the cafe before placing an order.",
            code: "PRESENCE_REQUIRED",
          },
          { status: 403 }
        );
      }
    }

    if (!body.manual) {
      const rate = checkRateLimit(`order_${table.id}_${caller.uid}`, 8, 5 * 60_000);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: `Too many requests. Please retry in ${rate.retryAfterSec}s.` },
          { status: 429 }
        );
      }
    }

    const counterDocId = `orders_${cafeId}`;
    const [cafe, rawMenuItems, scopedCounter, legacyCounter, existingGuestBills] = await Promise.all([
      db.getDoc<CafeConfig>("cafes", cafeId),
      db.listCollection<MenuItem>("menu_items", 500),
      db.getDoc<{ last_number: number }>("counters", counterDocId),
      cafeId === DEFAULT_CAFE_ID
        ? db.getDoc<{ last_number: number }>("counters", "orders")
        : Promise.resolve(null),
      !body.manual
        ? db.queryEqual<Bill>("bills", "guest_uid", caller.uid, 30).catch(() => [])
        : db.queryEqual<Bill>("bills", "table_id", table.id, 20).catch(() => []),
    ]);

    if (!cafe) {
      return NextResponse.json({ error: "Cafe configuration missing" }, { status: 500 });
    }
    if (!isCafeSubscriptionActive(cafe)) {
      return NextResponse.json(
        { error: "This cafe's subscription is inactive or expired." },
        { status: 403 }
      );
    }

    const menuItems = rawMenuItems.filter((m) => matchesCafe(m, cafeId));
    const counterDoc = scopedCounter ?? legacyCounter;

    const menuMap = new Map(menuItems.map((m) => [m.id, m]));
    const now = new Date();
    const nowIso = now.toISOString();

    const builtItems: OrderItem[] = [];
    const pricingRows: Array<{ line_total: number; discount_total: number }> = [];
    let maxPrepMinutes = 4;

    for (let i = 0; i < body.items.length; i++) {
      const reqItem = body.items[i];
      const menuItem = menuMap.get(reqItem.item_id);
      if (!menuItem || !menuItem.is_available) {
        return NextResponse.json(
          {
            error: menuItem
              ? `${menuItem.name} is currently out of stock`
              : `Unknown menu item ${reqItem.item_id}`,
          },
          { status: 400 }
        );
      }

      const qty = Math.max(1, Math.min(20, Math.floor(Number(reqItem.qty) || 1)));
      const selectedIds = Array.isArray(reqItem.selected_option_ids)
        ? reqItem.selected_option_ids
        : [];
      const selectedOptions = menuItem.options.filter((opt) => selectedIds.includes(opt.id));

      const { discountPerUnit, optionsExtra, unitPrice } = computeItemUnitPrice(
        menuItem,
        selectedIds,
        cafe,
        now
      );
      const lineTotal = unitPrice * qty;
      maxPrepMinutes = Math.max(maxPrepMinutes, menuItem.prep_minutes || 5);

      const sizeOpt = selectedOptions.find((o) => o.type === "size");
      const milkOpt = selectedOptions.find((o) => o.type === "milk");
      const sugarOpt = selectedOptions.find((o) => o.type === "sugar");
      const addonOpts = selectedOptions.filter((o) => o.type === "addon").map((o) => o.label);

      builtItems.push({
        id: `oi_${Date.now()}_${i}`,
        item_id: menuItem.id,
        name: menuItem.name,
        name_hi: menuItem.name_hi,
        qty,
        options: {
          ...(sizeOpt ? { size: sizeOpt.label } : {}),
          ...(milkOpt ? { milk: milkOpt.label } : {}),
          ...(sugarOpt ? { sugar: sugarOpt.label } : {}),
          ...(addonOpts.length > 0 ? { addons: addonOpts } : {}),
          extra_price: optionsExtra,
        },
        unit_price: unitPrice,
        line_total: lineTotal,
        station: menuItem.station,
        status: "confirmed",
        ...(reqItem.note ? { note: reqItem.note.slice(0, 120) } : {}),
      });
      pricingRows.push({
        line_total: lineTotal,
        discount_total: discountPerUnit * qty,
      });

      // Authoritative upsell deal calculation if attached
      if (reqItem.include_deal && menuItem.upsell_deal) {
        const dealTarget = menuMap.get(menuItem.upsell_deal.item_id);
        if (dealTarget && dealTarget.is_available) {
          const dealUnitPrice = menuItem.upsell_deal.deal_price;
          const dealLineTotal = dealUnitPrice * qty;
          maxPrepMinutes = Math.max(maxPrepMinutes, dealTarget.prep_minutes || 4);
          builtItems.push({
            id: `oi_${Date.now()}_${i}_deal`,
            item_id: dealTarget.id,
            name: `${dealTarget.name} (Deal)`,
            name_hi: `${dealTarget.name_hi} (डील)`,
            qty,
            options: { extra_price: 0 },
            unit_price: dealUnitPrice,
            line_total: dealLineTotal,
            station: dealTarget.station,
            status: "confirmed",
            is_deal: true,
          });
          pricingRows.push({
            line_total: dealLineTotal,
            discount_total: Math.max(0, dealTarget.price - dealUnitPrice) * qty,
          });
        }
      }
    }

    const totals = computeOrderTotals(pricingRows, cafe.gst_rate_pct);
    const nextOrderNumber = (counterDoc?.last_number ?? 0) + 1;
    const orderId = `ord_${nextOrderNumber}_${Date.now().toString(36)}`;
    const billId = `bill_${nextOrderNumber}_${Date.now().toString(36)}`;
    const tokenCode = table.is_takeaway
      ? `T-${String(nextOrderNumber).slice(-2).padStart(2, "0")}`
      : null;

    const guestName = (body.guest_name || (table.is_takeaway ? "Counter Guest" : "Guest"))
      .trim()
      .slice(0, 40);

    const newOrder: Order = {
      id: orderId,
      cafe_id: cafeId,
      cafe_name: cafe.name,
      order_number: nextOrderNumber,
      table_id: table.id,
      table_label: tokenCode ? `TAKEAWAY #${tokenCode}` : table.label,
      qr_token: table.qr_token,
      is_takeaway: table.is_takeaway,
      token_code: tokenCode,
      guest_uid: caller.uid,
      guest_name: guestName,
      guest_count: Math.max(1, Math.min(16, Number(body.guest_count) || 2)),
      status: "confirmed",
      note: (body.note || "").trim().slice(0, 200),
      idem_key: body.idem_key,
      subtotal: totals.subtotal,
      discount: totals.discount,
      tax: totals.tax,
      total: totals.total,
      prep_eta_minutes: maxPrepMinutes,
      items: builtItems,
      placed_at: nowIso,
      confirmed_at: nowIso,
      preparing_at: null,
      ready_at: null,
      served_at: null,
      paid_at: null,
      updated_at: nowIso,
    };

    // Merge into any existing open unpaid bill for this table/guest session so all rounds share 1 bill
    const openBill = existingGuestBills
      .filter(
        (b) =>
          b.table_id === table.id &&
          (b.cafe_id || DEFAULT_CAFE_ID) === cafeId &&
          b.status === "unpaid" &&
          (b.paid_amount || 0) === 0 &&
          !b.payers.some((p) => p.status !== "unpaid") &&
          (!body.manual ? b.guest_uid === caller.uid : true)
      )
      .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))[0];

    let activeBillDoc: Bill;
    let billWrite: {
      collection: string;
      docId: string;
      data: Record<string, unknown>;
      updateMask?: string[];
    };

    if (openBill) {
      const mergedOrderIds = Array.from(
        new Set([...(openBill.order_ids?.length ? openBill.order_ids : [openBill.order_id]), orderId])
      );
      const mergedSubtotal = openBill.subtotal + totals.subtotal;
      const mergedDiscount = openBill.discount + totals.discount;
      const mergedTax = openBill.tax + totals.tax;
      const loyaltyDiscount = openBill.loyalty_discount ?? 0;
      const discountedBase = Math.max(1, mergedSubtotal + mergedTax - loyaltyDiscount);
      const existingShares = computeSplitShares(
        discountedBase,
        0,
        openBill.split_ways || 1,
        openBill.payers.map((p) => p.label)
      );
      const nextPayers = existingShares.map((s) => ({
        index: s.index,
        label: s.label,
        share_amount: s.share_amount,
        tip_share: s.tip_share,
        status: "unpaid" as const,
        payment_id: null,
      }));
      const mergedTotal = Math.max(1, discountedBase + (openBill.tip || 0));

      activeBillDoc = {
        ...openBill,
        order_ids: mergedOrderIds,
        subtotal: mergedSubtotal,
        discount: mergedDiscount,
        tax: mergedTax,
        total: mergedTotal,
        payers: nextPayers,
        updated_at: nowIso,
      };
      billWrite = {
        collection: "bills",
        docId: openBill.id,
        data: {
          order_ids: mergedOrderIds,
          subtotal: mergedSubtotal,
          discount: mergedDiscount,
          tax: mergedTax,
          total: mergedTotal,
          payers: nextPayers,
          updated_at: nowIso,
        },
        updateMask: [
          "order_ids",
          "subtotal",
          "discount",
          "tax",
          "total",
          "payers",
          "updated_at",
        ],
      };
    } else {
      const newBill: Bill = {
        id: billId,
        cafe_id: cafeId,
        order_id: orderId,
        order_ids: [orderId],
        table_id: table.id,
        table_label: newOrder.table_label,
        guest_uid: caller.uid,
        invoice_no: `BC-2026-${String(nextOrderNumber).padStart(4, "0")}`,
        subtotal: totals.subtotal,
        discount: totals.discount,
        tax: totals.tax,
        tip: 0,
        total: totals.total,
        paid_amount: 0,
        split_ways: 1,
        payers: [
          {
            index: 0,
            label: guestName,
            share_amount: totals.total,
            tip_share: 0,
            status: "unpaid",
            payment_id: null,
          },
        ],
        status: "unpaid",
        created_at: nowIso,
        updated_at: nowIso,
      };
      activeBillDoc = newBill;
      billWrite = {
        collection: "bills",
        docId: billId,
        data: { ...newBill },
      };
    }

    await db.commitWrites([
      {
        collection: "idempotency_keys",
        docId: `ord_${body.idem_key}`,
        data: {
          type: "order",
          target_id: orderId,
          created_at: nowIso,
        },
        existsPrecondition: false,
      },
      {
        collection: "orders",
        docId: orderId,
        data: { ...newOrder },
      },
      billWrite,
      {
        collection: "counters",
        docId: counterDocId,
        data: { last_number: nextOrderNumber, updated_at: nowIso },
      },
      {
        collection: "tables",
        docId: table.id,
        data: {
          status: "eating",
          active_order_id: orderId,
          active_guest_uid: body.manual ? table.active_guest_uid ?? null : caller.uid,
          available_after: null,
          updated_at: nowIso,
        },
        updateMask: [
          "status",
          "active_order_id",
          "active_guest_uid",
          "available_after",
          "updated_at",
        ],
      },
    ]);

    if (staffActor) {
      await writeAuditLog(db, staffActor, "manual_order_create", "orders", orderId, {
        order_number: nextOrderNumber,
        table_id: table.id,
        total: totals.total,
      });
    } else {
      try {
        const cafeCustomerId = `${cafeId}_${caller.uid}`;
        const [existingCustomer, existingCafeCustomer] = await Promise.all([
          db.getDoc<CustomerProfile>("customers", caller.uid),
          db.getDoc<CustomerProfile>("cafe_customers", cafeCustomerId),
        ]);
        const itemNames = Array.from(
          new Set([
            ...builtItems.map((i) => i.name),
            ...(existingCustomer?.favorite_items ?? []),
          ])
        ).slice(0, 10);
        const cafeItemNames = Array.from(
          new Set([
            ...builtItems.map((i) => i.name),
            ...(existingCafeCustomer?.favorite_items ?? []),
          ])
        ).slice(0, 10);

        const nextCustomer: CustomerProfile = existingCustomer
          ? {
              ...existingCustomer,
              name: guestName || existingCustomer.name,
              email: caller.email || existingCustomer.email,
              visits: existingCustomer.visits + 1,
              total_orders: existingCustomer.total_orders + 1,
              total_spent: existingCustomer.total_spent + totals.total,
              favorite_items: itemNames,
              last_order_at: nowIso,
              updated_at: nowIso,
            }
          : {
              id: caller.uid,
              uid: caller.uid,
              name: guestName || caller.email?.split("@")[0] || "Customer",
              email: caller.email || "",
              phone: "",
              photo_url: "",
              visits: 1,
              total_orders: 1,
              total_spent: totals.total,
              loyalty_points: 0,
              favorite_items: itemNames,
              notes: "",
              tags: [],
              last_order_at: nowIso,
              created_at: nowIso,
              updated_at: nowIso,
            };

        const nextCafeCustomer: CustomerProfile = existingCafeCustomer
          ? {
              ...existingCafeCustomer,
              cafe_id: cafeId,
              cafe_name: cafe.name,
              name: guestName || existingCafeCustomer.name,
              email: caller.email || existingCafeCustomer.email,
              phone: existingCustomer?.phone || existingCafeCustomer.phone || "",
              photo_url: existingCustomer?.photo_url || existingCafeCustomer.photo_url || "",
              visits: existingCafeCustomer.visits + 1,
              total_orders: existingCafeCustomer.total_orders + 1,
              total_spent: existingCafeCustomer.total_spent + totals.total,
              favorite_items: cafeItemNames,
              last_order_at: nowIso,
              updated_at: nowIso,
            }
          : {
              id: cafeCustomerId,
              cafe_id: cafeId,
              cafe_name: cafe.name,
              uid: caller.uid,
              name: guestName || existingCustomer?.name || caller.email?.split("@")[0] || "Customer",
              email: caller.email || existingCustomer?.email || "",
              phone: existingCustomer?.phone || "",
              photo_url: existingCustomer?.photo_url || "",
              visits: 1,
              total_orders: 1,
              total_spent: totals.total,
              loyalty_points: 0,
              favorite_items: cafeItemNames,
              notes: "",
              tags: [],
              last_order_at: nowIso,
              created_at: nowIso,
              updated_at: nowIso,
            };

        await Promise.all([
          db.setDoc("customers", caller.uid, { ...nextCustomer }),
          db.setDoc("cafe_customers", cafeCustomerId, { ...nextCafeCustomer }),
        ]);
      } catch {
        // Non-critical CRM sync
      }
    }

    return NextResponse.json({ order: newOrder, bill: activeBillDoc }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
