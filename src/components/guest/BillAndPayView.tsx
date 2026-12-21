"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Banknote,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Gift,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { GstInvoicePreviewModal } from "@/components/ui/GstInvoiceCard";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import { getAuthHeaders } from "@/lib/firebase-client";
import {
  computeMaxRedeemableInr,
  computeSplitShares,
  LOYALTY_MIN_REDEEM_INR,
  LOYALTY_MIN_REDEEM_POINTS,
  pointsToRupees,
} from "@/lib/pricing";
import type { Bill, CafeConfig, Order, Payment } from "@/lib/types";
import type { GuestCopy } from "@/lib/i18n";
import { generateQrDataUrl } from "@/lib/upi";

interface BillAndPayViewProps {
  order: Order | null;
  bill: Bill | null;
  payments: Payment[];
  cafe: CafeConfig;
  loyaltyPoints?: number;
  copy: GuestCopy;
  onGoToMenu: () => void;
  onGoToWaiter: () => void;
  onGoToReview: () => void;
}

const AVATAR_COLORS = ["#EA580C", "#3B82F6", "#10B981"];

export function BillAndPayView({
  order,
  bill,
  payments,
  cafe,
  loyaltyPoints = 0,
  copy,
  onGoToMenu,
  onGoToWaiter,
  onGoToReview,
}: BillAndPayViewProps) {
  const [splitWays, setSplitWays] = useState<1 | 2 | 3>(bill?.split_ways ?? 1);
  const [tipPct, setTipPct] = useState<number>(0);
  const [payerNames, setPayerNames] = useState<string[]>([
    order?.guest_name || "Guest 1",
    "Guest 2",
    "Guest 3",
  ]);
  const [activePaymentId, setActivePaymentId] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [showWaiting, setShowWaiting] = useState(false);
  const [utrInput, setUtrInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [redeemCustomInr, setRedeemCustomInr] = useState("");
  const [redeemSuccessPopup, setRedeemSuccessPopup] = useState<{
    appliedInr: number;
    pointsUsed: number;
    remainingPoints: number;
    remainingValueInr: number;
  } | null>(null);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [error, setError] = useState("");

  const hasPaidShare = Boolean(bill?.payers.some((p) => p.status === "paid"));
  const effectiveSplitWays: 1 | 2 | 3 =
    bill && hasPaidShare ? bill.split_ways : splitWays;

  const activePayment = useMemo(() => {
    if (activePaymentId) {
      return payments.find((p) => p.id === activePaymentId) ?? null;
    }
    return (
      payments.find(
        (p) => p.status === "pending" || p.status === "awaiting_confirm"
      ) ?? null
    );
  }, [activePaymentId, payments]);

  // Generate QR locally if user returns to an already started pending UPI payment
  useEffect(() => {
    let cancelled = false;
    if (activePayment && activePayment.provider === "upi_qr") {
      generateQrDataUrl(activePayment.upi_url).then((url) => {
        if (!cancelled) setQrDataUrl(url);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [activePayment]);

  // Auto-advance when payment becomes confirmed
  useEffect(() => {
    if (bill?.status === "paid") {
      onGoToReview();
    }
  }, [bill?.status, onGoToReview]);

  const billBaseAfterLoyalty = bill
    ? Math.max(1, bill.subtotal + bill.tax - (bill.loyalty_discount ?? 0))
    : order
    ? Math.max(1, order.total)
    : 0;

  const previewShares = useMemo(() => {
    if (!order) return [];
    if (bill && hasPaidShare) {
      return bill.payers.map((p) => ({
        index: p.index,
        label: p.label,
        share_amount: p.share_amount,
        tip_share: p.tip_share,
        status: p.status,
      }));
    }
    return computeSplitShares(
      billBaseAfterLoyalty,
      tipPct,
      effectiveSplitWays,
      payerNames
    ).map((s) => ({
      ...s,
      status: "unpaid" as const,
    }));
  }, [order, bill, hasPaidShare, billBaseAfterLoyalty, tipPct, effectiveSplitWays, payerNames]);

  if (!order || !bill) {
    return (
      <div className="rounded-3xl bg-white border border-slate-900/10 shadow-sm p-6 text-center space-y-3">
        <h2 className="text-xl font-bold text-[#0F172A]">{copy.yourBill}</h2>
        <p className="text-sm text-[#64748B]">
          Order karne ke baad aapka itemized GST bill, split options aur Paytm UPI QR
          yahin dikhega.
        </p>
        <button
          type="button"
          onClick={onGoToMenu}
          className="min-h-[48px] px-6 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white font-semibold cursor-pointer"
        >
          Order from Menu
        </button>
      </div>
    );
  }

  async function startPayment(payerIndex: number, provider: "upi_qr" | "cash") {
    if (!order) return;
    setError("");
    setSubmitting(true);
    try {
      const headers = await getAuthHeaders();
      const idemKey = `${order.id}_${payerIndex}_${effectiveSplitWays}_${tipPct}_${provider}_${Math.floor(
        Date.now() / 15000
      )}`;
      const res = await fetch("/api/payments/start", {
        method: "POST",
        headers,
        body: JSON.stringify({
          order_id: order.id,
          idem_key: idemKey,
          split_ways: effectiveSplitWays,
          tip_pct: tipPct,
          payer_index: payerIndex,
          payer_labels: payerNames,
          provider,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not start payment");
      }
      setActivePaymentId(data.payment.id);
      if (data.qrDataUrl) setQrDataUrl(data.qrDataUrl);
      setShowWaiting(provider === "cash");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment start failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitUtr(e: React.FormEvent) {
    e.preventDefault();
    if (!activePayment) return;
    setSubmitting(true);
    setError("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/payments/${activePayment.id}/utr`, {
        method: "POST",
        headers,
        body: JSON.stringify({ utr_last6: utrInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save UTR");
      }
      setUtrInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save UTR");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRedeemLoyalty(requestedInr?: number) {
    if (!bill || redeeming) return;
    setError("");
    setRedeeming(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/loyalty/redeem", {
        method: "POST",
        headers,
        body: JSON.stringify({
          bill_id: bill.id,
          ...(typeof requestedInr === "number" ? { discount_inr: requestedInr } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not apply loyalty points");
      }
      setRedeemSuccessPopup({
        appliedInr: data.appliedDiscountInr,
        pointsUsed: data.pointsUsed,
        remainingPoints: data.remainingPoints,
        remainingValueInr: data.remainingValueInr,
      });
      setRedeemCustomInr("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Loyalty redemption failed");
    } finally {
      setRedeeming(false);
    }
  }

  // Screen 07b: Waiting for staff confirmation
  if (
    activePayment &&
    (showWaiting ||
      activePayment.status === "awaiting_confirm" ||
      activePayment.status === "rejected" ||
      activePayment.status === "expired")
  ) {
    const isRejected = activePayment.status === "rejected";
    const isExpired = activePayment.status === "expired";
    const isConfirmed = activePayment.status === "confirmed";

    return (
      <div className="rounded-3xl bg-white border border-slate-900/10 shadow-sm p-6 space-y-5 text-center">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setShowWaiting(false);
              setActivePaymentId(null);
            }}
            className="min-h-[44px] px-3 rounded-full bg-[#EFECE6] text-xs font-semibold text-[#0F172A] flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
            Bill
          </button>
          <span className="mono-label text-[#64748B]">
            {activePayment.table_label} · {activePayment.payer_label}
          </span>
        </div>

        <div className="w-28 h-28 mx-auto rounded-full border-[6px] border-[#EA580C]/20 border-t-[#EA580C] flex items-center justify-center">
          <span className="text-2xl font-bold tabular-nums text-[#0F172A]">
            ₹{activePayment.amount}
          </span>
        </div>

        {isConfirmed ? (
          <div className="space-y-3">
            <CheckCircle2 className="w-10 h-10 text-[#10B981] mx-auto" strokeWidth={2} />
            <h2 className="text-xl font-bold text-[#0F172A]">Payment Confirmed!</h2>
            <button
              type="button"
              onClick={onGoToReview}
              className="w-full min-h-[48px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white font-semibold cursor-pointer"
            >
              Continue to Receipt &amp; Review →
            </button>
          </div>
        ) : isRejected || isExpired ? (
          <div className="space-y-3">
            <AlertCircle className="w-9 h-9 text-[#EF4444] mx-auto" strokeWidth={1.75} />
            <h2 className="text-xl font-bold text-[#EF4444]">
              {isExpired ? "Payment Link Expired (15 min)" : "Payment Not Received Yet"}
            </h2>
            <p className="text-sm text-[#64748B]">
              {isExpired
                ? "15 minute timeout ho gaya. Aap dobara fresh UPI link generate kar sakte hain."
                : "Staff ko abhi payment reflect nahi hui. Dobara try karein ya waiter bulayein."}
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowWaiting(false);
                  setActivePaymentId(null);
                }}
                className="flex-1 min-h-[48px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white font-semibold cursor-pointer"
              >
                Retry Payment
              </button>
              <button
                type="button"
                onClick={onGoToWaiter}
                className="flex-1 min-h-[48px] rounded-full border border-slate-900/15 font-semibold text-[#0F172A] cursor-pointer"
              >
                Call Waiter
              </button>
            </div>
          </div>
        ) : (
          <>
            <div>
              <h2 className="text-xl font-bold text-[#0F172A]">{copy.waitingTitle}</h2>
              <p className="text-sm text-[#64748B] mt-1">{copy.waitingSubtitle}</p>
            </div>

            <div className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 px-4 py-3 flex items-center justify-between">
              <span className="mono-label text-[#64748B]">REF</span>
              <span className="font-mono font-bold text-sm text-[#0F172A]">
                {activePayment.upi_ref}
              </span>
            </div>

            {activePayment.provider === "upi_qr" && (
              <form onSubmit={submitUtr} className="space-y-2.5 text-left">
                <label className="mono-label text-[#64748B] block">
                  {copy.utrPlaceholder}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={utrInput}
                    onChange={(e) => setUtrInput(e.target.value.replace(/\D/g, ""))}
                    placeholder={activePayment.utr_last6 || "6-digit UTR"}
                    className="flex-1 min-h-[44px] rounded-xl bg-white border border-slate-900/15 px-3.5 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                  />
                  <button
                    type="submit"
                    disabled={submitting || utrInput.length < 4}
                    className="min-h-[44px] px-4 rounded-xl bg-[#0F172A] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {copy.submitUtr}
                  </button>
                </div>
                {activePayment.utr_last6 && (
                  <p className="text-xs text-[#10B981] font-medium">
                    Saved UTR ending: {activePayment.utr_last6}
                  </p>
                )}
              </form>
            )}

            <button
              type="button"
              onClick={onGoToWaiter}
              className="text-xs font-medium text-[#EA580C] underline underline-offset-4 cursor-pointer"
            >
              Need help? Call waiter
            </button>
          </>
        )}
      </div>
    );
  }

  // Screen 07a: Paytm UPI QR + Deep link screen
  if (activePayment && activePayment.provider === "upi_qr") {
    return (
      <div className="rounded-3xl bg-white border border-slate-900/10 shadow-sm p-5 space-y-5 text-center">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setActivePaymentId(null)}
            className="min-h-[44px] px-3 rounded-full bg-[#EFECE6] text-xs font-semibold text-[#0F172A] flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
            Back
          </button>
          <span className="mono-label text-[#64748B]">
            {activePayment.table_label} · {activePayment.payer_label.toUpperCase()}&apos;S SHARE
          </span>
        </div>

        <h2 className="text-3xl font-bold text-[#0F172A] tabular-nums tracking-tight">
          {copy.payTitle} ₹{activePayment.amount}
        </h2>

        <div className="bg-[#F8F7F4] rounded-2xl p-4 border border-slate-900/10 inline-block mx-auto">
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDataUrl}
              alt={`Paytm UPI QR for ₹${activePayment.amount}`}
              className="w-48 h-48 mx-auto rounded-lg"
            />
          ) : (
            <div className="w-48 h-48 flex items-center justify-center text-xs text-[#64748B]">
              Generating QR...
            </div>
          )}
        </div>

        <p className="text-xs text-[#64748B]">{copy.scanAnyUpi}</p>

        <div className="space-y-2.5">
          <a
            href={activePayment.upi_url}
            onClick={() => setTimeout(() => setShowWaiting(true), 600)}
            className="w-full min-h-[48px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white font-semibold text-base flex items-center justify-center gap-2 transition shadow-md shadow-[#EA580C]/20"
          >
            <Smartphone className="w-4 h-4" strokeWidth={1.75} />
            {copy.payWithUpiApp}
            <ExternalLink className="w-4 h-4" strokeWidth={1.75} />
          </a>

          <div className="flex items-center justify-center gap-2 flex-wrap">
            {["GPay", "PhonePe", "Paytm", "BHIM"].map((app) => (
              <span
                key={app}
                className="px-3 py-1 rounded-full bg-[#EFECE6] text-xs font-medium text-[#0F172A]"
              >
                {app}
              </span>
            ))}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-900/10 space-y-2">
          <p className="text-xs text-[#64748B]">
            Paying to: <strong>{cafe.upi_name}</strong> ({cafe.upi_vpa}) · Ref:{" "}
            <span className="font-mono">{activePayment.upi_ref}</span>
          </p>
          <button
            type="button"
            onClick={() => setShowWaiting(true)}
            className="w-full min-h-[46px] rounded-full bg-[#0F172A] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Clock className="w-4 h-4" strokeWidth={1.75} />
            I&apos;ve Paid — Enter UTR / Check Confirmation
          </button>
          <button
            type="button"
            onClick={() => startPayment(activePayment.payer_index, "cash")}
            className="w-full min-h-[44px] rounded-full border border-slate-900/15 text-xs font-semibold text-[#0F172A] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Banknote className="w-4 h-4" strokeWidth={1.75} />
            {copy.payCashCounter}
          </button>
        </div>
      </div>
    );
  }

  // Screen 06: Itemized Bill, Split (1 / 2 / 3 ways), Tip (5/10/15%)
  const tipAmount = Math.round((billBaseAfterLoyalty * tipPct) / 100);
  const previewTotal = hasPaidShare ? bill.total : billBaseAfterLoyalty + tipAmount;
  const walletValueInr = pointsToRupees(loyaltyPoints);
  const loyaltyDiscountApplied = bill.loyalty_discount ?? 0;
  const maxRedeemableInr = computeMaxRedeemableInr(loyaltyPoints, bill.total);
  const canRedeemNow =
    !hasPaidShare &&
    bill.status === "unpaid" &&
    loyaltyDiscountApplied === 0 &&
    loyaltyPoints >= LOYALTY_MIN_REDEEM_POINTS &&
    maxRedeemableInr >= 1;
  const progressPct = Math.min(
    100,
    Math.round((loyaltyPoints / LOYALTY_MIN_REDEEM_POINTS) * 100)
  );

  return (
    <div className="rounded-3xl bg-white border border-slate-900/10 shadow-sm p-5 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <p className="mono-label text-[#64748B]">
            {order.table_label} · {bill.invoice_no}
          </p>
          <div className="flex items-center gap-2 mt-0.5">
            <h2 className="text-2xl font-bold text-[#0F172A] tracking-tight">{copy.yourBill}</h2>
            <SectionInfoButton
              title="Bill Split & Paytm UPI Payment"
              description="Review your itemized GST bill, optionally split across 1–3 people, add a tip, and pay via UPI or Cash."
              steps={[
                "Choose 1 (Full), 2 ways, or 3 ways split and customize payer names if splitting.",
                "Tap Pay on a share to generate an amount-locked Paytm UPI QR code and deep link.",
                "Enter the last 6 digits of your UTR so staff can confirm your payment quickly.",
              ]}
              theme="crema"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setInvoiceModalOpen(true)}
            className="min-h-[36px] px-3 rounded-full bg-[#EFECE6] hover:bg-[#E5E0D7] text-[#0F172A] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-[#EA580C]" />
            PDF Bill
          </button>
          {bill.status === "partially_paid" && (
            <span className="px-3 py-1 rounded-full bg-[#F59E0B]/15 text-[#B45309] text-xs font-semibold">
              Partially Paid (₹{bill.paid_amount}/{bill.total})
            </span>
          )}
        </div>
      </div>

      {/* Itemized lines */}
      <div className="space-y-2 border-b border-slate-900/10 pb-4">
        {order.items
          .filter((i) => i.status !== "cancelled")
          .map((line) => (
            <div
              key={line.id}
              className="flex items-start justify-between text-sm text-[#0F172A]"
            >
              <div>
                <span>
                  {line.name} {line.qty > 1 ? `×${line.qty}` : ""}
                </span>
                {(line.options.milk || line.options.size) && (
                  <p className="text-xs text-[#64748B]">
                    {[line.options.size, line.options.milk, line.options.sugar]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
              <span className="font-medium tabular-nums">₹{line.line_total}</span>
            </div>
          ))}
      </div>

      {/* Totals */}
      <div className="space-y-1.5 text-sm">
        <div className="flex justify-between text-[#64748B]">
          <span>{copy.subtotal}</span>
          <span className="tabular-nums">₹{order.subtotal}</span>
        </div>
        {order.discount > 0 && (
          <div className="flex justify-between text-[#10B981] font-medium">
            <span>{copy.discount}</span>
            <span className="tabular-nums">−₹{order.discount}</span>
          </div>
        )}
        <div className="flex justify-between text-[#64748B]">
          <span>GST ({cafe.gst_rate_pct}%)</span>
          <span className="tabular-nums">₹{order.tax}</span>
        </div>
        {loyaltyDiscountApplied > 0 && (
          <div className="flex justify-between text-[#059669] font-semibold">
            <span>
              Loyalty Points Applied ({bill.loyalty_points_used || loyaltyDiscountApplied * 2} pts)
            </span>
            <span className="tabular-nums">−₹{loyaltyDiscountApplied}</span>
          </div>
        )}
        {(hasPaidShare ? bill.tip : tipAmount) > 0 && (
          <div className="flex justify-between text-[#64748B]">
            <span>{copy.tipLabel} ({tipPct}%)</span>
            <span className="tabular-nums">
              ₹{hasPaidShare ? bill.tip : tipAmount}
            </span>
          </div>
        )}
        <div className="flex justify-between items-baseline pt-2 border-t border-slate-900/10">
          <span className="text-base font-bold text-[#0F172A]">{copy.total}</span>
          <span className="text-2xl font-bold tabular-nums text-[#0F172A]">
            ₹{previewTotal}
          </span>
        </div>
      </div>

      {/* Loyalty Wallet & ₹50+ Redeem Card (1 pt = 50 paise) */}
      <div className="rounded-2xl bg-[#F8F7F4] border border-[#EA580C]/25 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#EA580C]/15 text-[#EA580C] flex items-center justify-center shrink-0">
              <Award className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-[#0F172A]">
                Loyalty Wallet: {loyaltyPoints} pts (Worth ₹{walletValueInr})
              </p>
              <p className="text-[11px] text-[#64748B]">
                1 Point = ₹0.50 (50 paise) · Redeem once you collect ₹{LOYALTY_MIN_REDEEM_INR} (
                {LOYALTY_MIN_REDEEM_POINTS} pts)
              </p>
            </div>
          </div>
          {loyaltyDiscountApplied > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-[#10B981]/15 text-[#059669] text-[11px] font-bold">
              ✓ Saved ₹{loyaltyDiscountApplied}!
            </span>
          )}
        </div>

        {loyaltyDiscountApplied === 0 && !hasPaidShare && (
          <>
            {loyaltyPoints < LOYALTY_MIN_REDEEM_POINTS ? (
              <div className="space-y-1.5">
                <div className="h-2 rounded-full bg-[#EFECE6] overflow-hidden">
                  <div
                    className="h-full bg-[#EA580C] rounded-full transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <p className="text-[11px] font-medium text-[#64748B]">
                  Collect{" "}
                  <strong className="text-[#0F172A]">
                    {LOYALTY_MIN_REDEEM_POINTS - loyaltyPoints} more pts (₹
                    {Math.max(0, Number((LOYALTY_MIN_REDEEM_INR - walletValueInr).toFixed(2)))})
                  </strong>{" "}
                  to unlock loyalty discount! You earn 1–100 random pts after every paid order.
                </p>
              </div>
            ) : canRedeemNow ? (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap gap-2">
                  {maxRedeemableInr >= LOYALTY_MIN_REDEEM_INR && (
                    <button
                      type="button"
                      disabled={redeeming}
                      onClick={() => handleRedeemLoyalty(LOYALTY_MIN_REDEEM_INR)}
                      className="min-h-[38px] px-3.5 rounded-full bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Gift className="w-3.5 h-3.5 text-[#FB923C]" />
                      Apply ₹{LOYALTY_MIN_REDEEM_INR} ({LOYALTY_MIN_REDEEM_POINTS} pts)
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={redeeming}
                    onClick={() => handleRedeemLoyalty(maxRedeemableInr)}
                    className="min-h-[38px] px-3.5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {redeeming
                      ? "Applying..."
                      : `Use Max ₹${maxRedeemableInr} (${maxRedeemableInr * 2} pts)`}
                  </button>
                </div>
                {maxRedeemableInr > LOYALTY_MIN_REDEEM_INR && (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={LOYALTY_MIN_REDEEM_INR}
                      max={maxRedeemableInr}
                      value={redeemCustomInr}
                      onChange={(e) => setRedeemCustomInr(e.target.value)}
                      placeholder={`Custom ₹ (${LOYALTY_MIN_REDEEM_INR}–${maxRedeemableInr})`}
                      className="flex-1 min-h-[36px] rounded-xl bg-white border border-slate-900/15 px-3 text-xs text-[#0F172A]"
                    />
                    <button
                      type="button"
                      disabled={redeeming || !redeemCustomInr}
                      onClick={() => handleRedeemLoyalty(Number(redeemCustomInr))}
                      className="min-h-[36px] px-3.5 rounded-xl bg-[#EFECE6] hover:bg-[#E5E0D7] text-xs font-bold text-[#0F172A] cursor-pointer disabled:opacity-50"
                    >
                      Apply ₹
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </>
        )}
      </div>

      {/* Split selector */}
      <div>
        <p className="mono-label text-[#64748B] mb-2">{copy.split}</p>
        <div className="grid grid-cols-3 gap-2">
          {([1, 2, 3] as const).map((w) => (
            <button
              key={w}
              type="button"
              disabled={hasPaidShare}
              onClick={() => setSplitWays(w)}
              className={`min-h-[44px] rounded-full text-sm font-semibold transition cursor-pointer ${
                effectiveSplitWays === w
                  ? "bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white shadow-sm"
                  : "bg-[#EFECE6] text-[#0F172A] disabled:opacity-50"
              }`}
            >
              {w === 1 ? "1 (Full)" : `${w} ${copy.ways}`}
            </button>
          ))}
        </div>
      </div>

      {/* Tip selector */}
      <div>
        <p className="mono-label text-[#64748B] mb-2">TIP</p>
        <div className="grid grid-cols-4 gap-2">
          {[0, 5, 10, 15].map((pct) => (
            <button
              key={pct}
              type="button"
              disabled={hasPaidShare}
              onClick={() => setTipPct(pct)}
              className={`min-h-[44px] rounded-full text-sm font-semibold transition cursor-pointer ${
                tipPct === pct
                  ? "bg-[#0F172A] text-white"
                  : "bg-[#EFECE6] text-[#0F172A] disabled:opacity-50"
              }`}
            >
              {pct === 0 ? "None" : `${pct}%`}
            </button>
          ))}
        </div>
      </div>

      {/* Split shares */}
      <div className="space-y-2.5">
        {previewShares.map((share, idx) => {
          const isPaid = share.status === "paid";
          const isWaiting = share.status === "awaiting_confirm";
          return (
            <div
              key={share.index}
              className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-10 h-10 rounded-full text-white font-bold flex items-center justify-center shrink-0"
                  style={{ backgroundColor: AVATAR_COLORS[idx % AVATAR_COLORS.length] }}
                >
                  {(share.label || "G").slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  {effectiveSplitWays > 1 && !hasPaidShare ? (
                    <input
                      type="text"
                      value={payerNames[idx] ?? share.label}
                      onChange={(e) => {
                        const next = [...payerNames];
                        next[idx] = e.target.value;
                        setPayerNames(next);
                      }}
                      aria-label={`Payer ${idx + 1} name`}
                      className="w-28 bg-transparent border-b border-slate-900/20 text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#EA580C]"
                    />
                  ) : (
                    <p className="text-xs font-semibold text-[#64748B]">{share.label}</p>
                  )}
                  <p className="text-lg font-bold tabular-nums text-[#0F172A]">
                    ₹{share.share_amount}
                  </p>
                </div>
              </div>

              {isPaid ? (
                <span className="px-3.5 py-2 rounded-full bg-[#10B981]/15 text-[#059669] text-xs font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" strokeWidth={2} />
                  Paid
                </span>
              ) : isWaiting ? (
                <button
                  type="button"
                  onClick={() => {
                    const p = bill.payers[idx]?.payment_id;
                    if (p) {
                      setActivePaymentId(p);
                      setShowWaiting(true);
                    } else {
                      startPayment(idx, "upi_qr");
                    }
                  }}
                  className="min-h-[44px] px-4 rounded-full bg-[#F59E0B]/20 text-[#B45309] text-xs font-bold cursor-pointer"
                >
                  Waiting…
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => startPayment(idx, "upi_qr")}
                  className="min-h-[44px] px-5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white text-sm font-semibold cursor-pointer transition"
                >
                  Pay ₹{share.share_amount}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {error && (
        <p className="text-sm font-medium text-[#EF4444]" role="alert">
          {error}
        </p>
      )}

      <GstInvoicePreviewModal
        open={invoiceModalOpen}
        onClose={() => setInvoiceModalOpen(false)}
        order={order}
        bill={bill}
        cafe={cafe}
        payments={payments}
      />

      {/* Loyalty Applied Celebratory Popup */}
      {redeemSuccessPopup && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Loyalty Discount Applied"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white border-2 border-[#10B981] p-6 text-center shadow-2xl space-y-4 animate-sheet-up">
            <div className="w-14 h-14 rounded-2xl bg-[#10B981]/15 text-[#059669] flex items-center justify-center mx-auto">
              <Sparkles className="w-7 h-7" />
            </div>
            <div>
              <p className="mono-label text-[10px] text-[#059669]">LOYALTY REWARD APPLIED</p>
              <h3 className="text-2xl font-extrabold text-[#0F172A] mt-1">
                You Saved ₹{redeemSuccessPopup.appliedInr}! 🎉
              </h3>
              <p className="text-xs text-[#64748B] mt-1.5">
                Applied <strong>₹{redeemSuccessPopup.appliedInr}</strong> discount using{" "}
                <strong>{redeemSuccessPopup.pointsUsed} loyalty points</strong> (50 paise/pt).
              </p>
            </div>
            <div className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 px-4 py-3 text-xs text-[#0F172A] flex items-center justify-between">
              <span className="text-[#64748B]">Remaining Wallet</span>
              <span className="font-bold font-mono">
                {redeemSuccessPopup.remainingPoints} pts (₹
                {redeemSuccessPopup.remainingValueInr})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRedeemSuccessPopup(null)}
              className="w-full min-h-[46px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-sm font-bold cursor-pointer flex items-center justify-center gap-1.5"
            >
              Awesome, Continue to Pay ✓
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
