import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { computeOrderTotals } from "@/lib/pricing";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { matchesCafe, requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type { Bill, CafeConfig, CafeTable, Order, OrderStatus } from "@/lib/types";

interface OrderStatusBody {
  action?:
    | "status"
    | "station_ready"
    | "item_cancel"
    | "edit_note"
    | "transfer_table";
  status?: OrderStatus;
  station?: string;
  item_id?: string;
  note?: string;
  target_table_id?: string;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as OrderStatusBody;
    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner", "waiter", "kitchen"]);

    const order = await db.getDoc<Order>("orders", id);
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    if (!matchesCafe(order, staff.cafe_id)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    const nowIso = new Date().toISOString();
    const action = body.action || "status";

    // 1. Station-level "Mark ready" from Bar & Kitchen Display
    if (action === "station_ready" && body.station) {
      const updatedItems = order.items.map((item) =>
        item.station === body.station && item.status !== "cancelled"
          ? { ...item, status: "ready" as const }
          : item
      );
      const activeItems = updatedItems.filter((i) => i.status !== "cancelled");
      const allReady = activeItems.length > 0 && activeItems.every((i) => i.status === "ready" || i.status === "served");
      const nextStatus: OrderStatus = allReady ? "ready" : "preparing";

      await db.updateFields("orders", id, {
        items: updatedItems,
        status: nextStatus,
        preparing_at: order.preparing_at || nowIso,
        ready_at: allReady ? nowIso : order.ready_at,
        updated_at: nowIso,
      });

      await writeAuditLog(db, staff, "kds_station_ready", "orders", id, {
        station: body.station,
        order_status: nextStatus,
      });

      return NextResponse.json({
        order: { ...order, items: updatedItems, status: nextStatus, updated_at: nowIso },
      });
    }

    // 2. Edit order note
    if (action === "edit_note") {
      const nextNote = (body.note || "").trim().slice(0, 200);
      await db.updateFields("orders", id, { note: nextNote, updated_at: nowIso });
      await writeAuditLog(db, staff, "order_edit_note", "orders", id, { note: nextNote });
      return NextResponse.json({ order: { ...order, note: nextNote, updated_at: nowIso } });
    }

    // 3. Cancel individual item -> recalculate subtotal, GST & bill automatically (PDF Page 10!)
    if (action === "item_cancel" && body.item_id) {
      const updatedItems = order.items.map((item) =>
        item.id === body.item_id ? { ...item, status: "cancelled" as const } : item
      );
      const cafe = await db.getDoc<CafeConfig>("cafes", order.cafe_id || DEFAULT_CAFE_ID);
      const gstPct = cafe?.gst_rate_pct ?? 5;
      const activeLines = updatedItems
        .filter((i) => i.status !== "cancelled")
        .map((i) => ({ line_total: i.line_total }));
      const totals = computeOrderTotals(activeLines, gstPct);

      const allCancelled = activeLines.length === 0;
      const nextStatus: OrderStatus = allCancelled ? "cancelled" : order.status;

      const tableBills = await db.queryEqual<Bill>("bills", "table_id", order.table_id, 20);
      const bill =
        tableBills.find(
          (b) => b.order_id === id || (b.order_ids && b.order_ids.includes(id))
        ) ?? null;

      const writes: Array<{
        collection: string;
        docId: string;
        data: Record<string, unknown>;
        updateMask: string[];
      }> = [
        {
          collection: "orders",
          docId: id,
          data: {
            items: updatedItems,
            subtotal: totals.subtotal,
            tax: totals.tax,
            total: totals.total,
            status: nextStatus,
            updated_at: nowIso,
          },
          updateMask: ["items", "subtotal", "tax", "total", "status", "updated_at"],
        },
      ];

      if (allCancelled) {
        const remainingTableOrders = await db
          .queryEqual<Order>("orders", "table_id", order.table_id, 20)
          .catch(() => []);
        const otherLive = remainingTableOrders.find(
          (o) => o.id !== id && o.status !== "paid" && o.status !== "cancelled"
        );
        if (!otherLive) {
          writes.push({
            collection: "tables",
            docId: order.table_id,
            data: {
              status: "idle",
              active_order_id: null,
              active_guest_uid: null,
              updated_at: nowIso,
            },
            updateMask: [
              "status",
              "active_order_id",
              "active_guest_uid",
              "updated_at",
            ],
          });
        }
      }

      if (bill) {
        const linkedIds =
          bill.order_ids && bill.order_ids.length > 0 ? bill.order_ids : [id];
        const linkedOrders = await Promise.all(
          linkedIds.map((oid) =>
            oid === id
              ? Promise.resolve({
                  ...order,
                  items: updatedItems,
                  subtotal: totals.subtotal,
                  discount: order.discount,
                  tax: totals.tax,
                  total: totals.total,
                })
              : db.getDoc<Order>("orders", oid)
          )
        );
        const validLinked = linkedOrders.filter(
          (o): o is NonNullable<typeof o> => Boolean(o && o.status !== "cancelled")
        );
        const nextBillSubtotal = validLinked.reduce((s, o) => s + o.subtotal, 0);
        const nextBillDiscount = validLinked.reduce((s, o) => s + (o.discount || 0), 0);
        const nextBillTax = validLinked.reduce((s, o) => s + o.tax, 0);
        const loyaltyDisc = bill.loyalty_discount || 0;
        const nextBillTotal = Math.max(
          0,
          nextBillSubtotal + nextBillTax + (bill.tip || 0) - loyaltyDisc
        );
        writes.push({
          collection: "bills",
          docId: bill.id,
          data: {
            subtotal: nextBillSubtotal,
            discount: nextBillDiscount,
            tax: nextBillTax,
            total: nextBillTotal,
            payers: bill.payers.map((p, idx) =>
              idx === 0 && bill.split_ways === 1
                ? { ...p, share_amount: nextBillTotal }
                : p
            ),
            updated_at: nowIso,
          },
          updateMask: ["subtotal", "discount", "tax", "total", "payers", "updated_at"],
        });
      }

      await db.commitWrites(writes);
      await writeAuditLog(db, staff, "order_cancel_item", "orders", id, {
        item_id: body.item_id,
        new_total: totals.total,
        gst_credit_note: true,
      });

      return NextResponse.json({
        order: {
          ...order,
          items: updatedItems,
          subtotal: totals.subtotal,
          tax: totals.tax,
          total: totals.total,
          status: nextStatus,
          updated_at: nowIso,
        },
      });
    }

    // 4. Phase 2: Table transfer / merge
    if (action === "transfer_table" && body.target_table_id) {
      const targetTable = await db.getDoc<CafeTable>("tables", body.target_table_id);
      if (!targetTable || !targetTable.is_active) {
        return NextResponse.json({ error: "Target table not found" }, { status: 404 });
      }
      if (!matchesCafe(targetTable, staff.cafe_id)) {
        return NextResponse.json({ error: "Target table belongs to another cafe" }, { status: 403 });
      }
      const tableBills = await db.queryEqual<Bill>("bills", "table_id", order.table_id, 20);
      const transferBill =
        tableBills.find(
          (b) => b.order_id === id || (b.order_ids && b.order_ids.includes(id))
        ) ?? null;
      const writes: Array<{
        collection: string;
        docId: string;
        data: Record<string, unknown>;
        updateMask: string[];
      }> = [
        {
          collection: "orders",
          docId: id,
          data: {
            table_id: targetTable.id,
            table_label: targetTable.label,
            qr_token: targetTable.qr_token,
            updated_at: nowIso,
          },
          updateMask: ["table_id", "table_label", "qr_token", "updated_at"],
        },
        {
          collection: "tables",
          docId: order.table_id,
          data: { status: "idle", active_order_id: null, updated_at: nowIso },
          updateMask: ["status", "active_order_id", "updated_at"],
        },
        {
          collection: "tables",
          docId: targetTable.id,
          data: { status: "eating", active_order_id: id, updated_at: nowIso },
          updateMask: ["status", "active_order_id", "updated_at"],
        },
      ];
      if (transferBill) {
        writes.push({
          collection: "bills",
          docId: transferBill.id,
          data: {
            table_id: targetTable.id,
            table_label: targetTable.label,
            updated_at: nowIso,
          },
          updateMask: ["table_id", "table_label", "updated_at"],
        });
      }

      await db.commitWrites(writes);
      await writeAuditLog(db, staff, "order_table_transfer", "orders", id, {
        from: order.table_id,
        to: targetTable.id,
      });

      return NextResponse.json({
        order: {
          ...order,
          table_id: targetTable.id,
          table_label: targetTable.label,
          qr_token: targetTable.qr_token,
          updated_at: nowIso,
        },
      });
    }

    // 5. General status transition
    if (!body.status) {
      return NextResponse.json({ error: "status is required" }, { status: 400 });
    }

    const updatedItems = order.items.map((item) =>
      item.status !== "cancelled"
        ? {
            ...item,
            status:
              body.status === "preparing" ||
              body.status === "ready" ||
              body.status === "served"
                ? body.status
                : item.status,
          }
        : item
    );

    const updates: Record<string, unknown> = {
      status: body.status,
      items: updatedItems,
      updated_at: nowIso,
    };
    if (body.status === "preparing" && !order.preparing_at) updates.preparing_at = nowIso;
    if (body.status === "ready" && !order.ready_at) updates.ready_at = nowIso;
    if (body.status === "served" && !order.served_at) updates.served_at = nowIso;

    const writes: Array<{
      collection: string;
      docId: string;
      data: Record<string, unknown>;
      updateMask: string[];
    }> = [
      {
        collection: "orders",
        docId: id,
        data: updates,
        updateMask: Object.keys(updates),
      },
    ];

    if (body.status === "served") {
      writes.push({
        collection: "tables",
        docId: order.table_id,
        data: { status: "eating", updated_at: nowIso },
        updateMask: ["status", "updated_at"],
      });
    } else if (body.status === "cancelled") {
      writes.push({
        collection: "tables",
        docId: order.table_id,
        data: {
          status: "idle",
          active_order_id: null,
          active_guest_uid: null,
          updated_at: nowIso,
        },
        updateMask: ["status", "active_order_id", "active_guest_uid", "updated_at"],
      });
    }

    await db.commitWrites(writes);
    await writeAuditLog(db, staff, "order_status_change", "orders", id, {
      from: order.status,
      to: body.status,
    });

    return NextResponse.json({ order: { ...order, ...updates } });
  } catch (err) {
    return apiError(err);
  }
}
