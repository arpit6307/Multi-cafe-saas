import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { checkRateLimit } from "@/lib/rate-limit";
import type { CafeTable, WaiterCall, WaiterCallReason } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      table_token?: string;
      reason?: WaiterCallReason;
    };
    if (!body.table_token) {
      return NextResponse.json({ error: "table_token is required" }, { status: 400 });
    }

    const { caller, db } = await withVerifiedAuth(request);
    const tables = await db.queryEqual<CafeTable>("tables", "qr_token", body.table_token, 1);
    const table = tables[0];
    if (!table || !table.is_active) {
      return NextResponse.json({ error: "Invalid table token" }, { status: 404 });
    }

    const rate = checkRateLimit(`waiter_${table.id}`, 4, 2 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Waiter already alerted. Retry in ${rate.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const validReasons: WaiterCallReason[] = ["General", "Water", "Napkins", "Bill"];
    const reason: WaiterCallReason = validReasons.includes(body.reason as WaiterCallReason)
      ? (body.reason as WaiterCallReason)
      : "General";

    const nowIso = new Date().toISOString();
    const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const callDoc: WaiterCall = {
      id: callId,
      cafe_id: table.cafe_id || DEFAULT_CAFE_ID,
      table_id: table.id,
      table_label: table.label,
      guest_uid: caller.uid,
      reason,
      status: "open",
      created_at: nowIso,
      acked_at: null,
      acked_by: null,
    };

    await db.commitWrites([
      {
        collection: "waiter_calls",
        docId: callId,
        data: { ...callDoc },
      },
      {
        collection: "tables",
        docId: table.id,
        data: { status: "help", updated_at: nowIso },
        updateMask: ["status", "updated_at"],
      },
    ]);

    return NextResponse.json({ call: callDoc }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
