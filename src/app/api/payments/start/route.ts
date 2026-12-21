import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { computeSplitShares, generateUpiRef } from "@/lib/pricing";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import type {
  Bill,
  CafeConfig,
  Order,
  Payment,
  PaymentProvider,
} from "@/lib/types";
import { buildPaytmUpiUrl, generateQrDataUrl } from "@/lib/upi";

interface StartPaymentBody {
  order_id: string;
  idem_key: string;
  split_ways?: 1 | 2 | 3;
  tip_pct?: number;
  payer_index?: number;
  payer_labels?: string[];
  provider?: PaymentProvider;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as StartPaymentBody;
    if (!body.order_id || !body.idem_key) {
      return NextResponse.json(
        { error: "order_id and idem_key are required" },
        { status: 400 }
      );
    }

    const { caller, db } = await withVerifiedAuth(request);

    const existingIdem = await db.getDoc<{ target_id: string }>(
      "idempotency_keys",
      `pay_${body.idem_key}`
    );
    if (existingIdem?.target_id) {
      const existingPay = await db.getDoc<Payment>("payments", existingIdem.target_id);
      if (existingPay) {
        const qrDataUrl = await generateQrDataUrl(existingPay.upi_url);
        return NextResponse.json({
          payment: existingPay,
          qrDataUrl,
          deduplicated: true,
        });
      }
    }

    const [order, guestBills] = await Promise.all([
      db.getDoc<Order>("orders", body.order_id),
      db.queryEqual<Bill>("bills", "guest_uid", caller.uid, 30),
    ]);

    const bill =
      guestBills.find(
        (b) =>
          b.order_id === body.order_id ||
          (b.order_ids && b.order_ids.includes(body.order_id))
      ) ?? null;

    const cafeId = order?.cafe_id || DEFAULT_CAFE_ID;
    const cafe = order ? await db.getDoc<CafeConfig>("cafes", cafeId) : null;

    if (!order || !bill || !cafe) {
      return NextResponse.json(
        { error: "Order, bill, or cafe config not found" },
        { status: 404 }
      );
    }

    if (bill.status === "paid") {
      return NextResponse.json(
        { error: "Bill is already fully paid" },
        { status: 409 }
      );
    }

    const splitWays: 1 | 2 | 3 =
      body.split_ways === 2 || body.split_ways === 3 ? body.split_ways : 1;
    const tipPct = [0, 5, 10, 15].includes(Number(body.tip_pct))
      ? Number(body.tip_pct)
      : 0;
    const payerIndex = Math.max(
      0,
      Math.min(splitWays - 1, Math.floor(Number(body.payer_index) || 0))
    );
    const provider: PaymentProvider =
      body.provider === "cash" ? "cash" : "upi_qr";

    // Lock split plan only if no share has already been paid; otherwise preserve paid shares
    const hasPaidShare = bill.payers.some((p) => p.status === "paid");
    let nextPayers = bill.payers;
    let nextTip = bill.tip;
    let nextTotal = bill.total;
    let effectiveSplitWays = bill.split_ways;

    if (!hasPaidShare) {
      const loyaltyDiscount = bill.loyalty_discount ?? 0;
      const grossBillTotal = bill.subtotal + bill.tax;
      const discountedBase = Math.max(1, grossBillTotal - loyaltyDiscount);
      const computedShares = computeSplitShares(
        discountedBase,
        tipPct,
        splitWays,
        body.payer_labels
      );
      nextTip = computedShares.reduce((s, p) => s + p.tip_share, 0);
      nextTotal = discountedBase + nextTip;
      effectiveSplitWays = splitWays;
      nextPayers = computedShares.map((s) => ({
        index: s.index,
        label: s.label,
        share_amount: s.share_amount,
        tip_share: s.tip_share,
        status: "unpaid" as const,
        payment_id: null,
      }));
    }

    const targetPayer = nextPayers[payerIndex] ?? nextPayers[0];
    if (!targetPayer || targetPayer.status === "paid") {
      return NextResponse.json(
        { error: "Selected split share is already paid" },
        { status: 409 }
      );
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAtIso = new Date(nowMs + 15 * 60_000).toISOString();
    const upiRef = generateUpiRef(order.order_number, targetPayer.index);
    const shortTable = order.table_label.replace("TABLE ", "T").replace(/\s+/g, "");
    const upiNote = `${shortTable}-ORD${order.order_number}`;
    const upiUrl = buildPaytmUpiUrl({
      pa: cafe.upi_vpa,
      pn: cafe.upi_name || cafe.name,
      am: targetPayer.share_amount,
      tn: upiNote,
      tr: upiRef,
    });

    const paymentId = `pay_${order.order_number}_${targetPayer.index}_${nowMs.toString(36)}`;
    const newPayment: Payment = {
      id: paymentId,
      cafe_id: cafeId,
      bill_id: bill.id,
      order_id: order.id,
      order_number: order.order_number,
      table_id: order.table_id,
      table_label: order.table_label,
      guest_uid: order.guest_uid || caller.uid,
      payer_index: targetPayer.index,
      payer_label: targetPayer.label,
      amount: targetPayer.share_amount,
      tip_amount: targetPayer.tip_share,
      provider,
      upi_ref: upiRef,
      upi_note: upiNote,
      upi_url: upiUrl,
      status: provider === "cash" ? "awaiting_confirm" : "pending",
      utr_last6: "",
      idem_key: body.idem_key,
      confirmed_by: null,
      confirmed_at: null,
      expires_at: expiresAtIso,
      created_at: nowIso,
    };

    const updatedPayers = nextPayers.map((p) =>
      p.index === targetPayer.index
        ? { ...p, status: "awaiting_confirm" as const, payment_id: paymentId }
        : p
    );

    const existingBillPayments = await db
      .queryEqual<Payment>("payments", "bill_id", bill.id, 30)
      .catch(() => []);
    const stalePayments = existingBillPayments.filter(
      (p) =>
        (p.status === "pending" || p.status === "awaiting_confirm") &&
        (p.payer_index === targetPayer.index || !hasPaidShare)
    );

    await db.commitWrites([
      ...stalePayments.map((stale) => ({
        collection: "payments",
        docId: stale.id,
        data: { status: "expired" },
        updateMask: ["status"],
      })),
      {
        collection: "idempotency_keys",
        docId: `pay_${body.idem_key}`,
        data: {
          type: "payment",
          target_id: paymentId,
          created_at: nowIso,
        },
        existsPrecondition: false,
      },
      {
        collection: "payments",
        docId: paymentId,
        data: { ...newPayment },
      },
      {
        collection: "bills",
        docId: bill.id,
        data: {
          tip: nextTip,
          total: nextTotal,
          split_ways: effectiveSplitWays,
          payers: updatedPayers,
          updated_at: nowIso,
        },
        updateMask: ["tip", "total", "split_ways", "payers", "updated_at"],
      },
      {
        collection: "tables",
        docId: order.table_id,
        data: { status: "bill", updated_at: nowIso },
        updateMask: ["status", "updated_at"],
      },
    ]);

    const qrDataUrl =
      provider === "upi_qr" ? await generateQrDataUrl(upiUrl) : null;

    return NextResponse.json(
      {
        payment: newPayment,
        bill: {
          ...bill,
          tip: nextTip,
          total: nextTotal,
          split_ways: effectiveSplitWays,
          payers: updatedPayers,
        },
        qrDataUrl,
      },
      { status: 201 }
    );
  } catch (err) {
    return apiError(err);
  }
}
