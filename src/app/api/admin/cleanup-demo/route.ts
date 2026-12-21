import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type { CafeTable, Order } from "@/lib/types";

const LEGACY_DEMO_ORDERS = ["ord_211", "ord_212", "ord_213", "ord_214", "ord_215"];
const LEGACY_DEMO_BILLS = ["bill_211", "bill_212", "bill_213", "bill_214", "bill_215"];

export async function POST(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    const owner = await requireStaffMember(db, caller, ["owner"]);

    let removedCount = 0;

    for (const id of LEGACY_DEMO_ORDERS) {
      const existing = await db.getDoc<Order>("orders", id);
      if (existing && existing.idem_key?.startsWith("demo_")) {
        await db.deleteDoc("orders", id);
        removedCount += 1;
      }
    }

    for (const id of LEGACY_DEMO_BILLS) {
      const existing = await db.getDoc("bills", id);
      if (existing) {
        await db.deleteDoc("bills", id).catch(() => {});
      }
    }

    await db.deleteDoc("payments", "pay_211_demo").catch(() => {});
    await db.deleteDoc("reviews", "rev_demo_1").catch(() => {});

    // Clear table pointers that still reference removed demo orders (within owner's cafe)
    const tables = await db.queryEqual<CafeTable>("tables", "cafe_id", owner.cafe_id, 200);
    const nowIso = new Date().toISOString();
    for (const t of tables) {
      if (t.active_order_id && LEGACY_DEMO_ORDERS.includes(t.active_order_id)) {
        await db.updateFields("tables", t.id, {
          status: "idle",
          active_order_id: null,
          updated_at: nowIso,
        });
      }
    }

    await writeAuditLog(db, owner, "cleanup_legacy_demo", "system", "demo_cleanup", {
      removed_orders: removedCount,
    });

    return NextResponse.json({ ok: true, removedCount });
  } catch (err) {
    return apiError(err);
  }
}
