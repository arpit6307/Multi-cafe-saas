"use client";

import React, { useState } from "react";
import { Award, CheckCircle2, FileText, Mail, MessageCircle, Printer, Star } from "lucide-react";
import { GstInvoiceCard, GstInvoicePreviewModal } from "@/components/ui/GstInvoiceCard";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import { getAuthHeaders } from "@/lib/firebase-client";
import {
  buildWhatsappInvoiceMessage,
  openPrintablePdfInvoice,
} from "@/lib/invoice-pdf";
import { pointsToRupees } from "@/lib/pricing";
import type { Bill, CafeConfig, Order, Payment } from "@/lib/types";
import type { GuestCopy } from "@/lib/i18n";

interface ReviewReceiptViewProps {
  order: Order | null;
  bill: Bill | null;
  payments?: Payment[];
  cafe: CafeConfig;
  loyaltyPoints: number;
  defaultEmail?: string;
  copy: GuestCopy;
  onOrderAgain: () => void;
}

export function ReviewReceiptView({
  order,
  bill,
  payments = [],
  cafe,
  loyaltyPoints,
  defaultEmail = "",
  copy,
  onOrderAgain,
}: ReviewReceiptViewProps) {
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState("");
  const [email, setEmail] = useState(defaultEmail);
  const [whatsapp, setWhatsapp] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [pointsTotal, setPointsTotal] = useState(loyaltyPoints);
  const [submitting, setSubmitting] = useState(false);
  const [printingPdf, setPrintingPdf] = useState(false);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;
    setSubmitting(true);
    setError("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers,
        body: JSON.stringify({
          order_id: order.id,
          stars,
          comment,
          receipt_email: email,
          receipt_whatsapp: whatsapp,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not submit review");
      setPointsTotal(data.loyaltyPoints ?? loyaltyPoints + 10);
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review submit failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePrintPdf() {
    if (!order) return;
    setPrintingPdf(true);
    try {
      await openPrintablePdfInvoice({ order, bill, cafe, payments });
    } finally {
      setPrintingPdf(false);
    }
  }

  const whatsappSummary = order
    ? encodeURIComponent(buildWhatsappInvoiceMessage({ order, bill, cafe, payments }))
    : "";

  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-white border border-slate-900/10 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white px-5 py-4">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <CheckCircle2 className="w-5 h-5" strokeWidth={2} />
            <span>{copy.receiptSent}</span>
          </div>
          {order && bill && (
            <p className="text-xs text-white/90 mt-1 font-mono">
              {bill.invoice_no} · ORDER #{order.order_number} · ₹{bill.total}
            </p>
          )}
          {bill?.loyalty_points_awarded && bill.loyalty_points_awarded > 0 ? (
            <div className="mt-2.5 rounded-xl bg-white/15 border border-white/25 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-white flex items-center gap-1.5">
                <Award className="w-4 h-4" />
                Lucky Order Reward: +{bill.loyalty_points_awarded} Loyalty Points!
              </span>
              <span className="font-mono text-white/95">
                Worth ₹{pointsToRupees(bill.loyalty_points_awarded)} · Wallet:{" "}
                {loyaltyPoints} pts (₹{pointsToRupees(loyaltyPoints)})
              </span>
            </div>
          ) : null}
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {/* Executive GST Tax Invoice + PDF Actions */}
          {order && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={printingPdf}
                  onClick={handlePrintPdf}
                  className="flex-1 min-h-[44px] px-4 rounded-full bg-[#0F172A] hover:bg-[#1E293B] text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Printer className="w-4 h-4 text-[#FB923C]" strokeWidth={1.75} />
                  {printingPdf ? "Generating A4 PDF..." : "Download / Print A4 PDF"}
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceModalOpen(true)}
                  className="min-h-[44px] px-4 rounded-full bg-[#EFECE6] hover:bg-[#E5E0D7] text-xs font-semibold text-[#0F172A] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-4 h-4" strokeWidth={1.75} />
                  Full Invoice
                </button>
                <a
                  href={`https://wa.me/${whatsapp.replace(/\D/g, "")}?text=${whatsappSummary}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 min-h-[44px] px-4 rounded-full bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                  WhatsApp Bill
                </a>
              </div>

              <GstInvoiceCard
                order={order}
                bill={bill}
                cafe={cafe}
                payments={payments}
                compact
                onOpenFullModal={() => setInvoiceModalOpen(true)}
              />
            </div>
          )}

          {submitted ? (
            <div className="text-center py-4 space-y-3">
              <div className="w-14 h-14 rounded-full bg-[#10B981]/15 text-[#10B981] flex items-center justify-center mx-auto">
                <Award className="w-7 h-7" strokeWidth={1.75} />
              </div>
              <h3 className="text-xl font-bold text-[#0F172A]">Shukriya! Thank you</h3>
              <p className="text-sm font-semibold text-[#10B981]">{copy.loyaltyEarned}</p>
              <p className="text-xs text-[#64748B]">
                Total {cafe.name} Loyalty Balance: <strong>{pointsTotal} pts</strong>
              </p>
              <button
                type="button"
                onClick={onOrderAgain}
                className="w-full min-h-[48px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white font-semibold cursor-pointer"
              >
                Order Again
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="text-center">
                <div className="flex items-center justify-center gap-2">
                  <h2 className="text-xl font-bold text-[#0F172A]">{copy.howWasVisit}</h2>
                  <SectionInfoButton
                    title="Review & Digital GST Receipt"
                    description="Save or print your GST receipt, rate your experience, and earn +10 loyalty points."
                    steps={[
                      "Use Print / Save PDF or WhatsApp Bill to keep a copy of your GST receipt.",
                      "Select 1–5 stars, leave a comment, and optionally enter email/WhatsApp.",
                      "Tap Submit to earn +10 loyalty points on your customer profile.",
                    ]}
                    theme="crema"
                  />
                </div>
                <div className="flex items-center justify-center gap-2 mt-3">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setStars(n)}
                      aria-label={`Rate ${n} stars`}
                      className="w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition hover:scale-105"
                    >
                      <Star
                        className={`w-8 h-8 ${
                          n <= stars
                            ? "fill-[#EA580C] text-[#EA580C]"
                            : "text-[#CBD5E1]"
                        }`}
                        strokeWidth={1.75}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={copy.tellUsLoved}
                maxLength={400}
                className="w-full rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-3.5 text-sm text-[#0F172A] placeholder:text-[#64748B]/70 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email for receipt (optional)"
                    className="w-full min-h-[44px] rounded-xl bg-[#F8F7F4] border border-slate-900/10 pl-10 pr-3 text-xs text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                  />
                </div>
                <div className="relative">
                  <MessageCircle className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="WhatsApp no. (optional)"
                    className="w-full min-h-[44px] rounded-xl bg-[#F8F7F4] border border-slate-900/10 pl-10 pr-3 text-xs text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                  />
                </div>
              </div>

              {error && (
                <p className="text-xs font-medium text-[#EF4444]" role="alert">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || !order}
                className="w-full min-h-[48px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white font-semibold text-base disabled:opacity-60 cursor-pointer"
              >
                {submitting ? "Submitting..." : copy.submitReview}
              </button>
              <p className="text-center text-xs font-medium text-[#10B981]">
                {copy.loyaltyEarned}
              </p>
            </form>
          )}
        </div>
      </div>

      {order && (
        <GstInvoicePreviewModal
          open={invoiceModalOpen}
          onClose={() => setInvoiceModalOpen(false)}
          order={order}
          bill={bill}
          cafe={cafe}
          payments={payments}
        />
      )}
    </div>
  );
}
