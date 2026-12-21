import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import type { CafeConfig, LoyaltyAccount, Order, Review } from "@/lib/types";

async function sendReceiptEmailIfConfigured(params: {
  cafeName: string;
  to: string;
  orderNumber: number;
  tableLabel: string;
  total: number;
  itemsSummary: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !params.to) return false;
  const from =
    process.env.RESEND_FROM_EMAIL || `${params.cafeName} <onboarding@resend.dev>`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: `${params.cafeName} Receipt — Order #${params.orderNumber}`,
      html: `<div style="font-family:sans-serif;max-width:480px;margin:auto;padding:24px;background:#F6EEE1;color:#1E1712;border-radius:16px">
        <h2 style="margin:0 0 8px">${params.cafeName}</h2>
        <p style="margin:0 0 16px;color:#6E5B4B">${params.tableLabel} · Order #${params.orderNumber}</p>
        <p>${params.itemsSummary}</p>
        <hr style="border:none;border-top:1px solid #EADFCB;margin:16px 0" />
        <p style="font-size:18px;font-weight:bold">Total Paid: ₹${params.total}</p>
        <p style="font-size:12px;color:#6E5B4B">Thanks for visiting ${params.cafeName}! You earned +10 loyalty points.</p>
      </div>`,
    }),
  });
  return res.ok;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      order_id: string;
      stars: number;
      comment?: string;
      receipt_email?: string;
      receipt_whatsapp?: string;
      guest_name?: string;
    };

    if (!body.order_id || !body.stars) {
      return NextResponse.json(
        { error: "order_id and stars (1-5) are required" },
        { status: 400 }
      );
    }

    const { caller, db } = await withVerifiedAuth(request);
    const order = await db.getDoc<Order>("orders", body.order_id);
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const cafeId = order.cafe_id || DEFAULT_CAFE_ID;
    const loyaltyDocId = `${cafeId}_${caller.uid}`;
    const [cafe, existingReview, existingLoyalty] = await Promise.all([
      db.getDoc<CafeConfig>("cafes", cafeId),
      db.getDoc<Review>("reviews", `rev_${order.id}`),
      db.getDoc<LoyaltyAccount>("loyalty_accounts", loyaltyDocId),
    ]);

    const stars = Math.max(1, Math.min(5, Math.round(Number(body.stars))));
    const nowIso = new Date().toISOString();
    const reviewId = `rev_${order.id}`;
    const pointsEarned = 10;

    const reviewDoc: Review = {
      id: reviewId,
      cafe_id: cafeId,
      cafe_name: cafe?.name || order.cafe_name || "Smart Cafe",
      order_id: order.id,
      order_number: order.order_number,
      table_label: order.table_label,
      guest_uid: caller.uid,
      guest_name: (body.guest_name || order.guest_name || "Guest").slice(0, 40),
      stars,
      comment: (body.comment || "").trim().slice(0, 500),
      receipt_sent: Boolean(body.receipt_email?.trim() || body.receipt_whatsapp?.trim()),
      loyalty_points_earned: pointsEarned,
      created_at: existingReview?.created_at || nowIso,
    };

    const nextPoints = existingReview
      ? existingLoyalty?.points ?? pointsEarned
      : (existingLoyalty?.points ?? 0) + pointsEarned;

    const writes: Array<{
      collection: string;
      docId: string;
      data: Record<string, unknown>;
    }> = [
      { collection: "reviews", docId: reviewId, data: { ...reviewDoc } },
      {
        collection: "loyalty_accounts",
        docId: loyaltyDocId,
        data: {
          id: loyaltyDocId,
          cafe_id: cafeId,
          cafe_name: cafe?.name || order.cafe_name || "Smart Cafe",
          guest_uid: caller.uid,
          guest_name: reviewDoc.guest_name,
          points: nextPoints,
          visits: existingReview
            ? existingLoyalty?.visits ?? 1
            : (existingLoyalty?.visits ?? 0) + 1,
          last_order_id: order.id,
          updated_at: nowIso,
        },
      },
    ];

    if (cafeId === DEFAULT_CAFE_ID) {
      writes.push({
        collection: "loyalty_accounts",
        docId: caller.uid,
        data: {
          id: caller.uid,
          cafe_id: cafeId,
          cafe_name: cafe?.name || order.cafe_name || "Smart Cafe",
          guest_uid: caller.uid,
          guest_name: reviewDoc.guest_name,
          points: nextPoints,
          visits: existingReview
            ? existingLoyalty?.visits ?? 1
            : (existingLoyalty?.visits ?? 0) + 1,
          last_order_id: order.id,
          updated_at: nowIso,
        },
      });
    }

    let emailDispatched = false;
    const cleanEmail = (body.receipt_email || "").trim().slice(0, 120);
    const cleanWhatsapp = (body.receipt_whatsapp || "").trim().slice(0, 20);
    if (cleanEmail || cleanWhatsapp) {
      const itemsSummary = order.items
        .filter((i) => i.status !== "cancelled")
        .map((i) => `${i.name} ×${i.qty} (₹${i.line_total})`)
        .join("<br/>");
      if (cleanEmail) {
        emailDispatched = await sendReceiptEmailIfConfigured({
          cafeName: cafe?.name || "Smart Cafe",
          to: cleanEmail,
          orderNumber: order.order_number,
          tableLabel: order.table_label,
          total: order.total,
          itemsSummary,
        });
      }
      writes.push({
        collection: "receipts",
        docId: `rcpt_${order.id}`,
        data: {
          id: `rcpt_${order.id}`,
          cafe_id: cafeId,
          order_id: order.id,
          guest_uid: caller.uid,
          channel:
            cleanEmail && cleanWhatsapp
              ? "email+whatsapp"
              : cleanEmail
              ? "email"
              : "whatsapp",
          recipient: cleanEmail || cleanWhatsapp,
          status: emailDispatched ? "sent_resend" : "digital_ready",
          sent_at: nowIso,
        },
      });
    }

    await db.commitWrites(writes);

    return NextResponse.json({
      review: reviewDoc,
      loyaltyPoints: nextPoints,
      emailDispatched,
    });
  } catch (err) {
    return apiError(err);
  }
}
