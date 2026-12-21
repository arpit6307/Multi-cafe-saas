import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import type { Payment } from "@/lib/types";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { utr_last6?: string };
    const utr = (body.utr_last6 || "").replace(/\D/g, "").slice(0, 6);

    const { db } = await withVerifiedAuth(request);
    const payment = await db.getDoc<Payment>("payments", id);
    if (!payment) {
      return NextResponse.json({ error: "Payment record not found" }, { status: 404 });
    }

    if (payment.status === "confirmed") {
      return NextResponse.json({ payment });
    }

    await db.updateFields("payments", id, {
      utr_last6: utr,
      status: "awaiting_confirm",
    });

    return NextResponse.json({
      payment: { ...payment, utr_last6: utr, status: "awaiting_confirm" },
    });
  } catch (err) {
    return apiError(err);
  }
}
