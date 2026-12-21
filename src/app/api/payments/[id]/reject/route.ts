import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { matchesCafe, requireStaffWithPin, writeAuditLog } from "@/lib/staff-auth";
import type { Bill, Payment } from "@/lib/types";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      pin: string;
      mode?: "rejected" | "refund_noted";
      reason?: string;
    };

    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffWithPin(db, caller, body.pin, ["owner", "waiter"]);

    const payment = await db.getDoc<Payment>("payments", id);
    if (!payment) {
      return NextResponse.json({ error: "Payment not found" }, { status: 404 });
    }
    if (!matchesCafe(payment, staff.cafe_id)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    const nextStatus =
      body.mode === "refund_noted" ? "refund_noted" : "rejected";
    const nowIso = new Date().toISOString();
    const bill = await db.getDoc<Bill>("bills", payment.bill_id);

    const writes: Array<{
      collection: string;
      docId: string;
      data: Record<string, unknown>;
      updateMask: string[];
    }> = [
      {
        collection: "payments",
        docId: id,
        data: {
          status: nextStatus,
          confirmed_by: staff.name,
          confirmed_at: nowIso,
        },
        updateMask: ["status", "confirmed_by", "confirmed_at"],
      },
    ];

    if (bill && nextStatus === "rejected") {
      const updatedPayers = bill.payers.map((p) =>
        p.payment_id === id ? { ...p, status: "unpaid" as const, payment_id: null } : p
      );
      writes.push({
        collection: "bills",
        docId: bill.id,
        data: { payers: updatedPayers, updated_at: nowIso },
        updateMask: ["payers", "updated_at"],
      });
    }

    await db.commitWrites(writes);
    await writeAuditLog(db, staff, `payment_${nextStatus}`, "payments", id, {
      upi_ref: payment.upi_ref,
      reason: body.reason || "",
    });

    return NextResponse.json({
      payment: { ...payment, status: nextStatus, confirmed_by: staff.name, confirmed_at: nowIso },
    });
  } catch (err) {
    return apiError(err);
  }
}
