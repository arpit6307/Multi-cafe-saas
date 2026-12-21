import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { matchesCafe, requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type { CafeTable, WaiterCall } from "@/lib/types";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      status?: "acked" | "resolved";
    };
    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner", "waiter"]);

    const call = await db.getDoc<WaiterCall>("waiter_calls", id);
    if (!call) {
      return NextResponse.json({ error: "Waiter call not found" }, { status: 404 });
    }
    if (!matchesCafe(call, staff.cafe_id)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    const nowIso = new Date().toISOString();
    const nextStatus = body.status === "resolved" ? "resolved" : "acked";
    const table = await db.getDoc<CafeTable>("tables", call.table_id);

    const writes: Array<{
      collection: string;
      docId: string;
      data: Record<string, unknown>;
      updateMask: string[];
    }> = [
      {
        collection: "waiter_calls",
        docId: id,
        data: {
          status: nextStatus,
          acked_at: call.acked_at || nowIso,
          acked_by: staff.name,
        },
        updateMask: ["status", "acked_at", "acked_by"],
      },
    ];

    if (table && table.status === "help") {
      writes.push({
        collection: "tables",
        docId: table.id,
        data: {
          status:
            call.reason === "Bill"
              ? "bill"
              : table.active_order_id
              ? "eating"
              : "idle",
          updated_at: nowIso,
        },
        updateMask: ["status", "updated_at"],
      });
    }

    await db.commitWrites(writes);
    await writeAuditLog(db, staff, `waiter_call_${nextStatus}`, "waiter_calls", id, {
      table_label: call.table_label,
      reason: call.reason,
    });

    return NextResponse.json({
      call: { ...call, status: nextStatus, acked_at: call.acked_at || nowIso, acked_by: staff.name },
    });
  } catch (err) {
    return apiError(err);
  }
}
