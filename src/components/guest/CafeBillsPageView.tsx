"use client";

import React, { useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  Clock,
  FileText,
  MessageCircle,
  Printer,
  Receipt,
} from "lucide-react";
import { GstInvoicePreviewModal } from "@/components/ui/GstInvoiceCard";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import {
  buildWhatsappInvoiceMessage,
  openPrintablePdfInvoice,
} from "@/lib/invoice-pdf";
import { pointsToRupees } from "@/lib/pricing";
import type { Bill, CafeConfig, Order, Payment } from "@/lib/types";
import type { GuestCopy } from "@/lib/i18n";
import { BillAndPayView } from "./BillAndPayView";

interface CafeBillsPageViewProps {
  cafe: CafeConfig;
  tableLabel: string;
  activeOrders: Order[];
  consolidatedBillOrder: Order | null;
  activeBill: Bill | null;
  orderPayments: Payment[];
  canShowBill: boolean;
  allCafeBills: Bill[];
  allCafeOrders: Order[];
  allCafePayments: Payment[];
  loyaltyPoints: number;
  copy: GuestCopy;
  onGoToMenu: () => void;
  onGoToTrack: () => void;
  onBillSettled: () => void;
}

type BillFilter = "all" | "paid" | "unpaid";

function buildSyntheticOrderForBill(
  bill: Bill,
  allCafeOrders: Order[]
): Order {
  const linkedIds = new Set(
    bill.order_ids && bill.order_ids.length > 0 ? bill.order_ids : [bill.order_id]
  );
  const matching = allCafeOrders
    .filter((o) => linkedIds.has(o.id))
    .sort((a, b) => a.order_number - b.order_number);

  if (matching.length > 0) {
    const first = matching[0];
    if (matching.length === 1) return first;
    return {
      ...first,
      items: matching.flatMap((o) => o.items),
      subtotal: bill.subtotal,
      discount: bill.discount,
      tax: bill.tax,
      total: bill.total,
    };
  }

  return {
    id: bill.order_id,
    cafe_id: bill.cafe_id,
    order_number: Number(bill.invoice_no.replace(/\D/g, "").slice(-4)) || 1,
    table_id: bill.table_id,
    table_label: bill.table_label,
    qr_token: "",
    is_takeaway: false,
    token_code: null,
    guest_uid: bill.guest_uid,
    guest_name: bill.payers[0]?.label || "Guest",
    guest_count: 1,
    status: bill.status === "paid" ? "paid" : "served",
    note: "",
    idem_key: "",
    subtotal: bill.subtotal,
    discount: bill.discount,
    tax: bill.tax,
    total: bill.total,
    prep_eta_minutes: 0,
    items: [],
    placed_at: bill.created_at,
    confirmed_at: bill.created_at,
    preparing_at: null,
    ready_at: null,
    served_at: null,
    paid_at: bill.status === "paid" ? bill.updated_at : null,
    updated_at: bill.updated_at,
  };
}

export function CafeBillsPageView({
  cafe,
  tableLabel,
  activeOrders,
  consolidatedBillOrder,
  activeBill,
  orderPayments,
  canShowBill,
  allCafeBills,
  allCafeOrders,
  allCafePayments,
  loyaltyPoints,
  copy,
  onGoToMenu,
  onGoToTrack,
  onBillSettled,
}: CafeBillsPageViewProps) {
  const [filter, setFilter] = useState<BillFilter>("all");
  const [previewTarget, setPreviewTarget] = useState<{
    order: Order;
    bill: Bill;
    payments: Payment[];
  } | null>(null);
  const [printingBillId, setPrintingBillId] = useState<string | null>(null);

  const paidBills = useMemo(
    () => allCafeBills.filter((b) => b.status === "paid"),
    [allCafeBills]
  );
  const unpaidBills = useMemo(
    () => allCafeBills.filter((b) => b.status !== "paid"),
    [allCafeBills]
  );

  const filteredBills = useMemo(() => {
    if (filter === "paid") return paidBills;
    if (filter === "unpaid") return unpaidBills;
    return allCafeBills;
  }, [filter, allCafeBills, paidBills, unpaidBills]);

  const totalPaidAmount = useMemo(
    () => paidBills.reduce((s, b) => s + b.total, 0),
    [paidBills]
  );
  const totalUnpaidDue = useMemo(
    () =>
      unpaidBills.reduce(
        (s, b) => s + Math.max(0, b.total - (b.paid_amount || 0)),
        0
      ),
    [unpaidBills]
  );

  const activeOrderPreviewTotal = activeOrders.reduce((s, o) => s + o.total, 0);

  async function handlePrintBill(bill: Bill, mergedOrder: Order, billPayments: Payment[]) {
    setPrintingBillId(bill.id);
    try {
      await openPrintablePdfInvoice({
        order: mergedOrder,
        bill,
        cafe,
        payments: billPayments,
      });
    } finally {
      setPrintingBillId(null);
    }
  }

  return (
    <div className="w-full space-y-5">
      {/* Top Full-Width Cafe Bills Summary */}
      <div className="rounded-3xl bg-white border border-slate-900/10 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="mono-label text-[#EA580C]">
              {cafe.name.toUpperCase()} · BILLING LEDGER
            </p>
            <div className="flex items-center gap-2 mt-1">
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
                Your Bills &amp; Payment History
              </h2>
              <SectionInfoButton
                title="Cafe Bills & GST History"
                description="View your current open bill as well as every paid and unpaid invoice from this cafe."
                steps={[
                  "Current table orders unlock UPI/Cash payment automatically once marked Served.",
                  "Scroll or filter Paid / Unpaid in the ledger to download any A4 GST Tax Invoice.",
                ]}
                theme="crema"
              />
            </div>
            <p className="text-xs text-[#64748B] mt-1">
              All orders &amp; GST invoices from your visits at {cafe.name}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 px-4 py-2.5">
              <p className="mono-label text-[10px] text-[#64748B]">TOTAL BILLS</p>
              <p className="text-lg font-extrabold text-[#0F172A] tabular-nums">
                {allCafeBills.length}
              </p>
            </div>
            <div className="rounded-2xl bg-[#10B981]/10 border border-[#10B981]/25 px-4 py-2.5">
              <p className="mono-label text-[10px] text-[#059669]">
                PAID ({paidBills.length})
              </p>
              <p className="text-lg font-extrabold text-[#059669] tabular-nums">
                ₹{totalPaidAmount}
              </p>
            </div>
            <div className="rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 px-4 py-2.5">
              <p className="mono-label text-[10px] text-[#B45309]">
                UNPAID ({unpaidBills.length})
              </p>
              <p className="text-lg font-extrabold text-[#B45309] tabular-nums">
                ₹{totalUnpaidDue}
              </p>
            </div>
            <div className="rounded-2xl bg-[#EA580C]/10 border border-[#EA580C]/25 px-4 py-2.5">
              <p className="mono-label text-[10px] text-[#EA580C] flex items-center gap-1">
                <Award className="w-3 h-3" /> WALLET
              </p>
              <p className="text-lg font-extrabold text-[#0F172A] tabular-nums">
                {loyaltyPoints} pts
                <span className="text-[11px] font-semibold text-[#64748B] ml-1">
                  (₹{pointsToRupees(loyaltyPoints)})
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Full-Width 2-Column Stage */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Current Active Bill / Pay Portal */}
        <div className="xl:col-span-6 space-y-4">
          {canShowBill && activeBill && consolidatedBillOrder ? (
            <BillAndPayView
              order={consolidatedBillOrder}
              bill={activeBill}
              payments={orderPayments}
              cafe={cafe}
              loyaltyPoints={loyaltyPoints}
              copy={copy}
              onGoToMenu={onGoToMenu}
              onGoToWaiter={onGoToTrack}
              onGoToReview={onBillSettled}
            />
          ) : activeOrders.length > 0 ? (
            <div className="rounded-3xl bg-white border border-slate-900/10 p-6 space-y-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="mono-label text-[#64748B]">{tableLabel}</p>
                  <h3 className="text-xl font-bold text-[#0F172A]">
                    Current Order In Progress
                  </h3>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#F59E0B]/15 text-[#B45309] text-xs font-bold">
                  UNPAID · {activeOrders[0].status.toUpperCase()}
                </span>
              </div>

              <div className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-4 space-y-2">
                {activeOrders.map((ord) => (
                  <div key={ord.id} className="space-y-1">
                    {activeOrders.length > 1 && (
                      <p className="text-[11px] font-bold text-[#64748B]">
                        ORDER #{ord.order_number} · {ord.status.toUpperCase()}
                      </p>
                    )}
                    {ord.items
                      .filter((i) => i.status !== "cancelled")
                      .map((line) => (
                        <div
                          key={line.id}
                          className="flex items-center justify-between text-sm text-[#0F172A]"
                        >
                          <span>
                            {line.name} ×{line.qty}
                          </span>
                          <span className="font-semibold tabular-nums">
                            ₹{line.line_total}
                          </span>
                        </div>
                      ))}
                  </div>
                ))}
                <div className="pt-2 border-t border-slate-900/10 flex items-center justify-between text-sm font-bold text-[#0F172A]">
                  <span>Estimated Total (incl. GST)</span>
                  <span className="tabular-nums text-[#EA580C]">
                    ₹{activeBill?.total ?? activeOrderPreviewTotal}
                  </span>
                </div>
              </div>

              <div className="rounded-2xl bg-[#EA580C]/10 border border-[#EA580C]/25 p-3.5 flex items-start gap-2.5 text-xs text-[#475569]">
                <Clock className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" />
                <span>
                  Payment &amp; Paytm UPI QR unlock automatically once your order is
                  marked <strong>Served</strong> on the Order Tracking page.
                </span>
              </div>

              <button
                type="button"
                onClick={onGoToTrack}
                className="btn-modern w-full min-h-[46px] rounded-full bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-semibold cursor-pointer"
              >
                Open Live Order Tracker →
              </button>
            </div>
          ) : (
            <div className="rounded-3xl bg-white border border-slate-900/10 p-7 sm:p-8 text-center space-y-3 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-[#10B981]/15 text-[#059669] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" strokeWidth={2} />
              </div>
              <h3 className="text-xl font-bold text-[#0F172A]">
                No Current Open Bill
              </h3>
              <p className="text-sm text-[#64748B] max-w-md mx-auto">
                Abhi is table par koi pending bill nahi hai. Aapke pichle saare bills
                (Paid / Unpaid) right side mein dekh sakte hain.
              </p>
              <button
                type="button"
                onClick={onGoToMenu}
                className="btn-modern min-h-[46px] px-6 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-sm font-semibold cursor-pointer"
              >
                Order from Menu
              </button>
            </div>
          )}
        </div>

        {/* Right: All Cafe Bills Ledger (Today & All Visits) */}
        <div className="xl:col-span-6 rounded-3xl bg-white border border-slate-900/10 p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Receipt className="w-5 h-5 text-[#EA580C]" strokeWidth={1.75} />
              <div>
                <h3 className="text-lg font-bold text-[#0F172A]">
                  All Bills at {cafe.name}
                </h3>
                <p className="text-xs text-[#64748B]">
                  Complete paid &amp; unpaid billing ledger
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 bg-[#F8F7F4] p-1 rounded-full border border-slate-900/10">
              {(
                [
                  { id: "all", label: `All (${allCafeBills.length})` },
                  { id: "paid", label: `Paid (${paidBills.length})` },
                  { id: "unpaid", label: `Unpaid (${unpaidBills.length})` },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilter(pill.id)}
                  className={`min-h-[32px] px-3 rounded-full text-xs font-semibold cursor-pointer transition ${
                    filter === pill.id
                      ? "bg-[#0F172A] text-white shadow-xs"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          {filteredBills.length === 0 ? (
            <div className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-6 text-center text-sm text-[#64748B]">
              No {filter === "all" ? "" : filter} bills recorded at {cafe.name} yet.
            </div>
          ) : (
            <div className="space-y-3 max-h-[68vh] overflow-y-auto custom-scrollbar-crema pr-1">
              {filteredBills.map((b) => {
                const mergedOrder = buildSyntheticOrderForBill(b, allCafeOrders);
                const billPayments = allCafePayments.filter((p) => p.bill_id === b.id);
                const isPaid = b.status === "paid";
                const isPartial = b.status === "partially_paid";
                const waText = encodeURIComponent(
                  buildWhatsappInvoiceMessage({
                    order: mergedOrder,
                    bill: b,
                    cafe,
                    payments: billPayments,
                  })
                );

                return (
                  <div
                    key={b.id}
                    className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#0F172A]">
                            {b.invoice_no}
                          </span>
                          <span className="mono-label text-[10px] px-2 py-0.5 rounded-full bg-[#EFECE6] text-[#0F172A]">
                            {b.table_label}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#64748B] mt-0.5">
                          {new Date(b.created_at).toLocaleString("en-IN", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${
                            isPaid
                              ? "bg-[#10B981]/15 text-[#059669]"
                              : isPartial
                              ? "bg-[#F59E0B]/15 text-[#B45309]"
                              : "bg-[#EF4444]/15 text-[#DC2626]"
                          }`}
                        >
                          {isPaid
                            ? "PAID"
                            : isPartial
                            ? `PARTIAL ₹${b.paid_amount}/${b.total}`
                            : "UNPAID"}
                        </span>
                        <span className="text-base font-extrabold text-[#0F172A] tabular-nums">
                          ₹{b.total}
                        </span>
                      </div>
                    </div>

                    {mergedOrder.items.length > 0 && (
                      <div className="text-xs text-[#64748B] bg-white rounded-xl px-3 py-2 border border-slate-900/5">
                        {mergedOrder.items
                          .filter((i) => i.status !== "cancelled")
                          .map((i) => `${i.name} ×${i.qty}`)
                          .join(" · ")}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                      <span>
                        Subtotal ₹{b.subtotal} · GST ₹{b.tax}
                        {(b.loyalty_discount ?? 0) > 0
                          ? ` · Loyalty −₹${b.loyalty_discount}`
                          : ""}
                        {b.tip > 0 ? ` · Tip ₹${b.tip}` : ""}
                      </span>
                      {(b.loyalty_points_awarded ?? 0) > 0 && (
                        <span className="font-semibold text-[#059669]">
                          +{b.loyalty_points_awarded} pts earned
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewTarget({
                            order: mergedOrder,
                            bill: b,
                            payments: billPayments,
                          })
                        }
                        className="min-h-[36px] px-3 rounded-full bg-white hover:bg-[#EFECE6] border border-slate-900/10 text-xs font-semibold text-[#0F172A] flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#EA580C]" />
                        View GST Bill
                      </button>
                      <button
                        type="button"
                        disabled={printingBillId === b.id}
                        onClick={() => handlePrintBill(b, mergedOrder, billPayments)}
                        className="min-h-[36px] px-3 rounded-full bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Printer className="w-3.5 h-3.5 text-[#FB923C]" />
                        {printingBillId === b.id ? "Generating..." : "PDF"}
                      </button>
                      <a
                        href={`https://wa.me/?text=${waText}`}
                        target="_blank"
                        rel="noreferrer"
                        className="min-h-[36px] px-3 rounded-full bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {previewTarget && (
        <GstInvoicePreviewModal
          open={true}
          order={previewTarget.order}
          bill={previewTarget.bill}
          cafe={cafe}
          payments={previewTarget.payments}
          onClose={() => setPreviewTarget(null)}
        />
      )}
    </div>
  );
}
