"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  CheckCircle2,
  Download,
  FileText,
  Printer,
  ShieldCheck,
  Wifi,
  X,
} from "lucide-react";
import {
  computeInvoiceData,
  formatInr,
  generateInvoiceQrDataUrl,
  openPrintablePdfInvoice,
  type InvoiceContext,
} from "@/lib/invoice-pdf";

interface GstInvoiceCardProps extends InvoiceContext {
  compact?: boolean;
  onOpenFullModal?: () => void;
}

export function GstInvoiceCard({
  order,
  bill,
  cafe,
  payments,
  compact = false,
  onOpenFullModal,
}: GstInvoiceCardProps) {
  const data = useMemo(
    () => computeInvoiceData({ order, bill, cafe, payments }),
    [order, bill, cafe, payments]
  );
  const [qrUrl, setQrUrl] = useState<string>("");
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    let active = true;
    generateInvoiceQrDataUrl(data.verificationText)
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [data.verificationText]);

  async function handlePrintPdf() {
    setPrinting(true);
    try {
      await openPrintablePdfInvoice({ order, bill, cafe, payments });
    } finally {
      setPrinting(false);
    }
  }

  return (
    <div className="rounded-2xl bg-white border border-slate-900/10 shadow-[0_16px_40px_-20px_rgba(11,13,17,0.3)] overflow-hidden text-[#0F172A]">
      {/* Executive gradient stripe */}
      <div className="h-1.5 bg-gradient-to-r from-[#0B0D11] via-[#EA580C] to-[#D4A373]" />

      {/* Obsidian Bistro Invoice Header */}
      <div className="bg-[#0B0D11] text-[#F8FAFC] px-4 sm:px-6 py-4 sm:py-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {data.cafeLogoUrl ? (
            <div className="w-12 h-12 rounded-xl overflow-hidden border-2 border-[#EA580C]/55 bg-[#141821] shrink-0">
              <Image
                src={data.cafeLogoUrl}
                alt={data.cafeName}
                width={48}
                height={48}
                unoptimized
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#EA580C] to-[#F97316] text-white flex items-center justify-center text-xl font-extrabold shrink-0">
              {data.cafeName.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h3 className="text-lg sm:text-xl font-extrabold tracking-tight text-white truncate">
              {data.cafeName}
            </h3>
            <p className="text-[11px] text-[#D4A373] truncate">{data.cafeTagline}</p>
            <p className="text-[10.5px] text-[#94A3B8] mt-1 truncate">
              {data.cafeAddress}
              {data.cafePhone ? ` · ${data.cafePhone}` : ""}
            </p>
            <p className="text-[10px] text-[#94A3B8] font-mono mt-0.5">
              GSTIN: {data.gstin}
            </p>
          </div>
        </div>

        <div className="text-left sm:text-right shrink-0">
          <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#EA580C]/20 border border-[#EA580C]/45 text-[10px] font-bold tracking-[0.12em] uppercase text-[#FB923C]">
            GST Tax Invoice
          </span>
          <p className="font-mono text-sm font-bold text-white mt-1.5">{data.invoiceNo}</p>
          <p className="text-[11px] text-[#94A3B8]">
            Order #{data.orderNumber} · {data.issuedAtFormatted}
          </p>
        </div>
      </div>

      {/* Meta Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 px-4 sm:px-6 py-3.5 bg-[#F8F7F4] border-b border-slate-900/10">
        <div className="rounded-xl bg-white border border-slate-900/10 px-3 py-2">
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">
            Billed To
          </p>
          <p className="text-xs font-bold text-[#0F172A] mt-0.5 truncate">{data.guestName}</p>
          <p className="text-[10.5px] text-[#64748B]">
            {data.guestCount} Guest{data.guestCount > 1 ? "s" : ""}
          </p>
        </div>
        <div className="rounded-xl bg-white border border-slate-900/10 px-3 py-2">
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">
            Service &amp; Table
          </p>
          <p className="text-xs font-bold text-[#0F172A] mt-0.5 truncate">
            {data.serviceType}
          </p>
          <p className="text-[10.5px] text-[#64748B]">SAC {data.fssaiNote.split("·")[0]}</p>
        </div>
        <div className="rounded-xl bg-white border border-slate-900/10 px-3 py-2">
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">
            Payment Status
          </p>
          <span
            className={`inline-flex items-center gap-1 mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
              data.isFullyPaid
                ? "bg-[#10B981]/15 text-[#059669]"
                : "bg-[#F59E0B]/15 text-[#B45309]"
            }`}
          >
            {data.isFullyPaid && <CheckCircle2 className="w-3 h-3" />}
            {data.statusLabel}
          </span>
          <p className="text-[10.5px] text-[#64748B] mt-0.5 tabular-nums">
            Paid {formatInr(data.paidAmount)} · Due {formatInr(data.balanceDue)}
          </p>
        </div>
      </div>

      {/* Itemized Table */}
      <div className="px-4 sm:px-6 py-4 space-y-4">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#141821] text-[#F8FAFC] text-[10px] uppercase tracking-wider">
                <th className="py-2 px-2.5 rounded-tl-lg">#</th>
                <th className="py-2 px-2.5">Item &amp; Customizations</th>
                {!compact && <th className="py-2 px-2.5 text-center">SAC</th>}
                <th className="py-2 px-2.5 text-center">Qty</th>
                <th className="py-2 px-2.5 text-right">Rate</th>
                <th className="py-2 px-2.5 text-right rounded-tr-lg">Amount</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr
                  key={`${item.sno}_${item.name}`}
                  className="border-b border-slate-900/10 even:bg-[#F8F7F4]"
                >
                  <td className="py-2.5 px-2.5 text-[#64748B] font-semibold">{item.sno}</td>
                  <td className="py-2.5 px-2.5">
                    <div className="font-bold text-[#0F172A] flex flex-wrap items-center gap-1.5">
                      <span>{item.name}</span>
                      {item.isDeal && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[#EA580C]/10 text-[#EA580C] text-[9px] font-extrabold">
                          COMBO DEAL
                        </span>
                      )}
                    </div>
                    {item.detail && (
                      <p className="text-[10.5px] text-[#64748B] mt-0.5">{item.detail}</p>
                    )}
                  </td>
                  {!compact && (
                    <td className="py-2.5 px-2.5 text-center font-mono text-[10.5px] text-[#64748B]">
                      {item.hsn}
                    </td>
                  )}
                  <td className="py-2.5 px-2.5 text-center font-bold">{item.qty}</td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums text-[#334155]">
                    {formatInr(item.unitPrice)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums font-bold text-[#0F172A]">
                    {formatInr(item.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Bottom 2-column summary: Verification QR & Payment + Tax Totals */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-6 space-y-2.5">
            <div className="rounded-xl border border-slate-900/10 bg-[#F8F7F4] p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B] mb-1.5">
                Settlement Breakdown
              </p>
              <div className="space-y-1.5 text-[11px]">
                {data.paymentLines.map((p, idx) => (
                  <div
                    key={`${p.ref}_${idx}`}
                    className="flex items-start justify-between gap-2 pb-1.5 border-b border-dashed border-slate-300 last:border-b-0 last:pb-0"
                  >
                    <div>
                      <p className="font-semibold text-[#0F172A]">
                        {p.label} · {p.method}
                      </p>
                      <p className="text-[10px] text-[#64748B]">
                        Ref: {p.ref}
                        {p.utr ? ` · ${p.utr}` : ""}
                        {p.confirmedBy ? ` · Verified by ${p.confirmedBy}` : ""}
                      </p>
                    </div>
                    <span className="font-bold tabular-nums">{formatInr(p.amount)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-900/10 bg-[#F8F7F4] p-3 flex items-center gap-3">
              {qrUrl ? (
                <Image
                  src={qrUrl}
                  alt="Digital Invoice Verification QR"
                  width={60}
                  height={60}
                  unoptimized
                  className="w-15 h-15 rounded-lg border border-slate-900/10 bg-white p-0.5 shrink-0"
                />
              ) : (
                <div className="w-15 h-15 rounded-lg bg-[#EFECE6] shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#059669] flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Verified E-Invoice
                </p>
                <p className="text-[10.5px] text-[#64748B] mt-0.5 leading-snug">
                  Invoice <strong className="text-[#0F172A]">{data.invoiceNo}</strong> · Scan QR
                  to verify receipt details.
                </p>
                {data.wifiName && (
                  <p className="text-[10px] text-[#334155] mt-1 flex items-center gap-1 truncate">
                    <Wifi className="w-3 h-3 text-[#EA580C] shrink-0" />
                    Wi-Fi: <strong>{data.wifiName}</strong>
                    {data.wifiPass ? ` (${data.wifiPass})` : ""}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="md:col-span-6 rounded-xl border-2 border-[#0F172A] bg-white p-3.5 space-y-1.5 text-xs">
            <div className="flex justify-between text-[#475569]">
              <span>Taxable Subtotal</span>
              <span className="tabular-nums font-medium">{formatInr(data.taxableValue)}</span>
            </div>
            {data.discount > 0 && (
              <div className="flex justify-between text-[#059669] font-semibold">
                <span>Discount / Deal Savings</span>
                <span className="tabular-nums">−{formatInr(data.discount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#475569]">
              <span>CGST ({data.cgstRatePct}%)</span>
              <span className="tabular-nums">{formatInr(data.cgstAmount)}</span>
            </div>
            <div className="flex justify-between text-[#475569]">
              <span>SGST ({data.sgstRatePct}%)</span>
              <span className="tabular-nums">{formatInr(data.sgstAmount)}</span>
            </div>
            {data.tipAmount > 0 && (
              <div className="flex justify-between text-[#475569]">
                <span>Staff Tip</span>
                <span className="tabular-nums">{formatInr(data.tipAmount)}</span>
              </div>
            )}
            {data.loyaltyDiscount > 0 && (
              <div className="flex justify-between text-[#059669] font-semibold">
                <span>Loyalty Points Redeemed ({data.loyaltyPointsUsed} pts)</span>
                <span className="tabular-nums">−{formatInr(data.loyaltyDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-2 mt-1 border-t border-dashed border-slate-300">
              <span className="text-sm font-extrabold text-[#0F172A]">Grand Total</span>
              <span className="text-xl font-extrabold text-[#EA580C] tabular-nums">
                {formatInr(data.grandTotal)}
              </span>
            </div>
            <div className="rounded-lg bg-[#F8F7F4] px-2.5 py-1.5 text-[10.5px] text-[#475569]">
              <span className="block text-[9px] font-bold uppercase tracking-wider text-[#64748B]">
                Amount in Words
              </span>
              {data.amountInWords}
            </div>
            {data.loyaltyPointsAwarded > 0 && (
              <div className="rounded-lg bg-[#10B981]/15 px-2.5 py-1.5 text-[10.5px] text-[#059669] font-semibold">
                ✓ Earned +{data.loyaltyPointsAwarded} Loyalty Points (Worth ₹
                {(data.loyaltyPointsAwarded * 0.5).toFixed(2)})
              </div>
            )}
          </div>
        </div>

        {/* Action Strip (Screen Only) */}
        <div className="no-print flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            disabled={printing}
            onClick={handlePrintPdf}
            className="flex-1 min-h-[42px] px-4 rounded-full bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
          >
            <Download className="w-3.5 h-3.5 text-[#FB923C]" />
            {printing ? "Preparing A4 PDF..." : "Save as PDF / Print Invoice"}
          </button>
          {onOpenFullModal && (
            <button
              type="button"
              onClick={onOpenFullModal}
              className="min-h-[42px] px-4 rounded-full bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#0F172A] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <FileText className="w-3.5 h-3.5" />
              Full A4 View
            </button>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="bg-[#F8F7F4] border-t border-slate-900/10 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#64748B]">
        <span>
          Thank you for visiting <strong className="text-[#0F172A]">{data.cafeName}</strong>!
        </span>
        <span className="font-mono">Authorized E-Invoice · Valid without signature</span>
      </div>
    </div>
  );
}

interface GstInvoicePreviewModalProps extends InvoiceContext {
  open: boolean;
  onClose: () => void;
}

export function GstInvoicePreviewModal({
  open,
  onClose,
  order,
  bill,
  cafe,
  payments,
}: GstInvoicePreviewModalProps) {
  const [printing, setPrinting] = useState(false);

  if (!open) return null;

  async function handleSavePdf() {
    setPrinting(true);
    try {
      await openPrintablePdfInvoice({ order, bill, cafe, payments });
    } finally {
      setPrinting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Full A4 GST Tax Invoice Preview"
    >
      <div className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-3xl bg-[#F8F7F4] border border-white/15 shadow-2xl overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 bg-[#0B0D11] text-white flex flex-wrap items-center justify-between gap-2 shrink-0 border-b border-white/10">
          <div>
            <p className="mono-label text-[10px] text-[#EA580C]">EXECUTIVE A4 TAX INVOICE</p>
            <p className="text-xs text-[#94A3B8]">
              Select <strong>Save as PDF</strong> in the print dialog for a crisp A4 PDF copy.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={printing}
              onClick={handleSavePdf}
              className="min-h-[38px] px-4 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              {printing ? "Preparing..." : "Print / Save PDF"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice preview"
              className="w-9 h-9 rounded-full bg-[#141821] border border-white/10 flex items-center justify-center text-[#94A3B8] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="p-3 sm:p-5 overflow-y-auto custom-scrollbar-crema">
          <GstInvoiceCard order={order} bill={bill} cafe={cafe} payments={payments} />
        </div>
      </div>
    </div>
  );
}
