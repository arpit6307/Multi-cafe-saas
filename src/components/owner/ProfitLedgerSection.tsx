"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Download,
  IndianRupee,
  Receipt,
  Search,
  Smartphone,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import type {
  PaidOrderProfitRow,
  PaidOrdersProfitSummary,
} from "@/app/api/admin/reports/route";

interface ProfitLedgerSectionProps {
  rows: PaidOrderProfitRow[];
  summary: PaidOrdersProfitSummary;
  cafeName: string;
}

type DateFilter = "today" | "7d" | "month" | "all";
type MethodFilter = "all" | "upi" | "cash";

function getIstDateKey(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function ProfitLedgerSection({
  rows,
  summary,
  cafeName,
}: ProfitLedgerSectionProps) {
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [methodFilter, setMethodFilter] = useState<MethodFilter>("all");
  const [queryText, setQueryText] = useState("");
  const [expandedOrderIds, setExpandedOrderIds] = useState<Record<string, boolean>>(
    () => (rows[0] ? { [rows[0].order_id]: true } : {})
  );
  const [anchorNowMs] = useState<number>(() => Date.now());

  const todayIst = useMemo(
    () => getIstDateKey(new Date(anchorNowMs).toISOString()),
    [anchorNowMs]
  );

  const filteredRows = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const sevenDaysAgoMs = anchorNowMs - 7 * 24 * 60 * 60 * 1000;
    const thirtyDaysAgoMs = anchorNowMs - 30 * 24 * 60 * 60 * 1000;

    return rows.filter((row) => {
      if (dateFilter === "today") {
        if (getIstDateKey(row.paid_at) !== todayIst) return false;
      } else if (dateFilter === "7d") {
        if (new Date(row.paid_at).getTime() < sevenDaysAgoMs) return false;
      } else if (dateFilter === "month") {
        if (new Date(row.paid_at).getTime() < thirtyDaysAgoMs) return false;
      }

      if (methodFilter === "cash" && !row.payment_methods.includes("cash")) {
        return false;
      }
      if (methodFilter === "upi" && !row.payment_methods.includes("upi")) {
        return false;
      }

      if (q) {
        const itemNames = row.items.map((i) => i.name).join(" ");
        const hay = `${row.order_number} ${row.invoice_no} ${row.table_label} ${row.guest_name} ${row.confirmed_by} ${itemNames}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [rows, dateFilter, methodFilter, queryText, todayIst, anchorNowMs]);

  const filteredTotals = useMemo(() => {
    const selling = filteredRows.reduce((s, r) => s + r.selling_subtotal, 0);
    const tax = filteredRows.reduce((s, r) => s + r.tax, 0);
    const totalPaid = filteredRows.reduce((s, r) => s + r.order_total, 0);
    const cost = filteredRows.reduce((s, r) => s + r.making_cost, 0);
    const profit = selling - cost;
    const marginPct = selling > 0 ? Math.round((profit / selling) * 100) : 0;
    const costSharePct = selling > 0 ? Math.round((cost / selling) * 100) : 0;
    return { selling, tax, totalPaid, cost, profit, marginPct, costSharePct };
  }, [filteredRows]);

  const itemProfitBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        item_id: string;
        name: string;
        qty: number;
        selling: number;
        cost: number;
        profit: number;
      }
    >();

    for (const r of filteredRows) {
      for (const item of r.items) {
        const cleanName = item.name.replace(" (Deal)", "");
        const prev = map.get(item.item_id) ?? {
          item_id: item.item_id,
          name: cleanName,
          qty: 0,
          selling: 0,
          cost: 0,
          profit: 0,
        };
        prev.qty += item.qty;
        prev.selling += item.line_sell;
        prev.cost += item.line_cost;
        prev.profit += item.line_profit;
        map.set(item.item_id, prev);
      }
    }

    return Array.from(map.values()).sort((a, b) => b.profit - a.profit);
  }, [filteredRows]);

  function toggleExpand(orderId: string) {
    setExpandedOrderIds((prev) => ({ ...prev, [orderId]: !prev[orderId] }));
  }

  function exportProfitCsv() {
    const headers = [
      "Order #",
      "Invoice No",
      "Paid Date & Time",
      "Table",
      "Customer",
      "Payment Method",
      "Confirmed By",
      "Selling Amount (INR)",
      "GST (INR)",
      "Total Paid (INR)",
      "Making Cost (INR)",
      "Net Profit (INR)",
      "Margin %",
    ];
    const csvRows = [
      headers.join(","),
      ...filteredRows.map((r) =>
        [
          r.order_number,
          `"${(r.invoice_no || "").replace(/"/g, '""')}"`,
          `"${new Date(r.paid_at).toLocaleString("en-IN")}"`,
          `"${r.table_label.replace(/"/g, '""')}"`,
          `"${r.guest_name.replace(/"/g, '""')}"`,
          `"${r.payment_methods.join(" + ").toUpperCase()}"`,
          `"${r.confirmed_by.replace(/"/g, '""')}"`,
          r.selling_subtotal,
          r.tax,
          r.order_total,
          r.making_cost,
          r.profit,
          `${r.margin_pct}%`,
        ].join(",")
      ),
    ];
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${cafeName.toLowerCase().replace(/\s+/g, "-")}-profit-ledger.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Header + Controls */}
      <div className="rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="mono-label text-[#D4A373]">
              PAID ORDERS &amp; MARGIN INTELLIGENCE
            </p>
            <div className="flex items-center gap-2 mt-1">
              <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Payments, Cost Price &amp; Net Profit Ledger
              </h2>
              <SectionInfoButton
                title="Paid Orders & Profit Analytics"
                description="Tracks every completed order payment, exact item-level making cost, selling revenue, and net profit earned."
                steps={[
                  "Filter by Today, Last 7 Days, This Month, or Payment Mode (UPI / Cash).",
                  "Click any paid order card to expand item-by-item Selling vs Making Cost profit.",
                  "Set exact making cost (Cost Price) in Menu Manager for 100% accurate profit margins.",
                ]}
                theme="dark"
              />
            </div>
            <p className="text-xs text-[#94A3B8] mt-1">
              Har paid order ka real payment, making cost, selling value aur profit breakdown
            </p>
          </div>

          <button
            type="button"
            disabled={filteredRows.length === 0}
            onClick={exportProfitCsv}
            className="min-h-[42px] px-4 rounded-full bg-[#0B0D11] hover:bg-[#1C2230] border border-white/15 text-xs font-semibold text-[#CBD5E1] flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-[#FB923C]" />
            Export Profit CSV
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Date Filter Pills */}
          <div className="flex items-center gap-1 bg-[#0B0D11] p-1 rounded-full border border-white/10">
            {(
              [
                { id: "today", label: "Today" },
                { id: "7d", label: "7 Days" },
                { id: "month", label: "30 Days" },
                { id: "all", label: "All Time" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDateFilter(opt.id)}
                className={`min-h-[34px] px-3.5 rounded-full text-xs font-semibold cursor-pointer transition ${
                  dateFilter === opt.id
                    ? "bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white"
                    : "text-[#94A3B8] hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Payment Mode Filter Pills */}
          <div className="flex items-center gap-1 bg-[#0B0D11] p-1 rounded-full border border-white/10">
            {(
              [
                { id: "all", label: "All Payments" },
                { id: "upi", label: "Paytm UPI" },
                { id: "cash", label: "Cash" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMethodFilter(opt.id)}
                className={`min-h-[34px] px-3.5 rounded-full text-xs font-semibold cursor-pointer transition ${
                  methodFilter === opt.id
                    ? "bg-[#10B981] text-white"
                    : "text-[#94A3B8] hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative flex-1 min-w-[210px]">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search order #, invoice, guest, table, item..."
              className="w-full min-h-[40px] rounded-full bg-[#0B0D11] border border-white/15 pl-10 pr-4 text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
            />
          </div>
        </div>
      </div>

      {/* 6 Executive KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div className="rounded-2xl bg-[#141821] border border-white/10 p-4">
          <p className="mono-label text-[10px] text-[#94A3B8] flex items-center gap-1">
            <Receipt className="w-3.5 h-3.5 text-[#FB923C]" />
            PAID ORDERS
          </p>
          <p className="text-2xl font-extrabold text-white mt-1.5 tabular-nums">
            {filteredRows.length}
          </p>
          <p className="text-[11px] text-[#94A3B8] mt-0.5 tabular-nums">
            Billed ₹{filteredTotals.totalPaid.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="rounded-2xl bg-[#141821] border border-white/10 p-4">
          <p className="mono-label text-[10px] text-[#94A3B8] flex items-center gap-1">
            <IndianRupee className="w-3.5 h-3.5 text-[#D4A373]" />
            SELLING (EX-GST)
          </p>
          <p className="text-2xl font-extrabold text-white mt-1.5 tabular-nums">
            ₹{filteredTotals.selling.toLocaleString("en-IN")}
          </p>
          <p className="text-[11px] text-[#94A3B8] mt-0.5 tabular-nums">
            +₹{filteredTotals.tax.toLocaleString("en-IN")} GST
          </p>
        </div>

        <div className="rounded-2xl bg-[#141821] border border-white/10 p-4">
          <p className="mono-label text-[10px] text-[#F59E0B]">MAKING COST</p>
          <p className="text-2xl font-extrabold text-[#FBBF24] mt-1.5 tabular-nums">
            ₹{filteredTotals.cost.toLocaleString("en-IN")}
          </p>
          <p className="text-[11px] text-[#94A3B8] mt-0.5 tabular-nums">
            {filteredTotals.costSharePct}% of selling
          </p>
        </div>

        <div className="rounded-2xl bg-[#10B981]/10 border border-[#10B981]/35 p-4">
          <p className="mono-label text-[10px] text-[#34D399] flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5" />
            NET PROFIT
          </p>
          <p className="text-2xl font-extrabold text-[#34D399] mt-1.5 tabular-nums">
            +₹{filteredTotals.profit.toLocaleString("en-IN")}
          </p>
          <p className="text-[11px] text-[#34D399]/90 mt-0.5 font-semibold tabular-nums">
            {filteredTotals.marginPct}% profit margin
          </p>
        </div>

        <div className="rounded-2xl bg-[#141821] border border-white/10 p-4">
          <p className="mono-label text-[10px] text-[#94A3B8] flex items-center gap-1">
            <Smartphone className="w-3.5 h-3.5 text-[#FB923C]" />
            UPI COLLECTED
          </p>
          <p className="text-2xl font-extrabold text-white mt-1.5 tabular-nums">
            ₹{summary.upiCollected.toLocaleString("en-IN")}
          </p>
          <p className="text-[11px] text-[#94A3B8] mt-0.5">All-time verified UPI</p>
        </div>

        <div className="rounded-2xl bg-[#141821] border border-white/10 p-4">
          <p className="mono-label text-[10px] text-[#94A3B8] flex items-center gap-1">
            <Wallet className="w-3.5 h-3.5 text-[#10B981]" />
            CASH COLLECTED
          </p>
          <p className="text-2xl font-extrabold text-white mt-1.5 tabular-nums">
            ₹{summary.cashCollected.toLocaleString("en-IN")}
          </p>
          <p className="text-[11px] text-[#94A3B8] mt-0.5">All-time verified Cash</p>
        </div>
      </div>

      {/* Cost vs Profit Visual Split Bar */}
      {filteredTotals.selling > 0 && (
        <div className="rounded-2xl bg-[#141821] border border-white/10 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#CBD5E1]">
              Cost vs Profit Split on ₹{filteredTotals.selling.toLocaleString("en-IN")}{" "}
              Selling Value
            </span>
            <span className="font-mono text-[#34D399] font-bold">
              Profit {filteredTotals.marginPct}% · Cost {filteredTotals.costSharePct}%
            </span>
          </div>
          <div className="h-3 w-full rounded-full bg-[#0B0D11] overflow-hidden flex">
            <div
              className="h-full bg-[#F59E0B] transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(0, filteredTotals.costSharePct))}%` }}
              title={`Making Cost: ₹${filteredTotals.cost}`}
            />
            <div
              className="h-full bg-[#10B981] transition-all duration-500"
              style={{
                width: `${Math.max(0, 100 - Math.min(100, filteredTotals.costSharePct))}%`,
              }}
              title={`Net Profit: ₹${filteredTotals.profit}`}
            />
          </div>
        </div>
      )}

      {/* Main 2-Column Ledger */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Order-by-Order Paid Ledger */}
        <div className="xl:col-span-8 rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <p className="mono-label text-[#94A3B8]">
              PAID ORDER BREAKDOWN ({filteredRows.length})
            </p>
            <span className="text-[11px] text-[#94A3B8]">
              Click any order to view item-wise cost &amp; profit
            </span>
          </div>

          {filteredRows.length === 0 ? (
            <div className="rounded-xl bg-[#0B0D11] border border-white/[0.08] p-8 text-center text-sm text-[#94A3B8]">
              No paid orders match the selected filter yet.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRows.map((row) => {
                const isOpen = Boolean(expandedOrderIds[row.order_id]);
                return (
                  <div
                    key={row.order_id}
                    className="rounded-2xl bg-[#0B0D11] border border-white/10 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleExpand(row.order_id)}
                      className="w-full p-4 text-left hover:bg-[#1C2230]/50 transition cursor-pointer space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-[#EA580C] text-white font-mono text-xs font-bold">
                            #{row.order_number}
                          </span>
                          <span className="text-sm font-bold text-white">
                            {row.table_label} · {row.guest_name}
                          </span>
                          {row.invoice_no && (
                            <span className="font-mono text-[11px] text-[#94A3B8]">
                              {row.invoice_no}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {row.payment_methods.map((m) => (
                            <span
                              key={m}
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                m === "cash"
                                  ? "bg-[#10B981]/20 text-[#34D399]"
                                  : "bg-[#EA580C]/20 text-[#FB923C]"
                              }`}
                            >
                              {m === "upi" ? "PAYTM UPI" : m}
                            </span>
                          ))}
                          <span className="text-[11px] text-[#94A3B8]">
                            {new Date(row.paid_at).toLocaleString("en-IN", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </span>
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4 text-[#94A3B8]" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#94A3B8]" />
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                        <div className="rounded-xl bg-[#141821] px-3 py-2">
                          <p className="text-[10px] text-[#94A3B8] uppercase">
                            Total Paid (incl. GST)
                          </p>
                          <p className="text-sm font-bold text-white tabular-nums">
                            ₹{row.order_total}
                          </p>
                        </div>
                        <div className="rounded-xl bg-[#141821] px-3 py-2">
                          <p className="text-[10px] text-[#94A3B8] uppercase">
                            Selling Value
                          </p>
                          <p className="text-sm font-bold text-[#CBD5E1] tabular-nums">
                            ₹{row.selling_subtotal}
                          </p>
                        </div>
                        <div className="rounded-xl bg-[#141821] px-3 py-2">
                          <p className="text-[10px] text-[#F59E0B] uppercase">
                            Making Cost
                          </p>
                          <p className="text-sm font-bold text-[#FBBF24] tabular-nums">
                            ₹{row.making_cost}
                          </p>
                        </div>
                        <div className="rounded-xl bg-[#10B981]/15 border border-[#10B981]/30 px-3 py-2">
                          <p className="text-[10px] text-[#34D399] uppercase font-bold">
                            Net Profit
                          </p>
                          <p className="text-sm font-extrabold text-[#34D399] tabular-nums">
                            +₹{row.profit}{" "}
                            <span className="text-[11px] font-semibold">
                              ({row.margin_pct}%)
                            </span>
                          </p>
                        </div>
                      </div>
                    </button>

                    {isOpen && (
                      <div className="border-t border-white/[0.08] bg-[#141821]/75 px-4 py-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
                          <span>
                            Confirmed by:{" "}
                            <strong className="text-white">{row.confirmed_by}</strong>
                            {row.upi_refs.length > 0
                              ? ` · Ref: ${row.upi_refs.join(", ")}`
                              : ""}
                          </span>
                          <span>GST ₹{row.tax}</span>
                        </div>
                        <div className="space-y-1.5">
                          {row.items.map((item, idx) => (
                            <div
                              key={`${row.order_id}_${item.item_id}_${idx}`}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0B0D11] px-3 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-white">
                                  {item.name} ×{item.qty}
                                </span>
                                {item.used_default_cost && (
                                  <span
                                    title="No explicit Cost Price set in Menu Manager — estimated at 35% of selling price"
                                    className="text-[10px] px-1.5 py-0.5 rounded bg-[#F59E0B]/15 text-[#FBBF24]"
                                  >
                                    Est. cost
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-3 font-mono tabular-nums">
                                <span className="text-[#CBD5E1]">
                                  Sell ₹{item.line_sell}
                                </span>
                                <span className="text-[#FBBF24]">
                                  Cost ₹{item.line_cost}
                                </span>
                                <span className="font-bold text-[#34D399]">
                                  +₹{item.line_profit}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Top Profitable Menu Items */}
        <div className="xl:col-span-4 rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-3.5">
          <p className="mono-label text-[#94A3B8]">
            TOP PROFIT BY ITEM (PAID ORDERS)
          </p>
          {itemProfitBreakdown.length === 0 ? (
            <p className="text-sm text-[#94A3B8]">No item profit data yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-[68vh] overflow-y-auto custom-scrollbar pr-1">
              {itemProfitBreakdown.map((item) => {
                const margin =
                  item.selling > 0
                    ? Math.round((item.profit / item.selling) * 100)
                    : 0;
                return (
                  <div
                    key={item.item_id}
                    className="rounded-xl bg-[#0B0D11] border border-white/[0.08] p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white truncate">
                        {item.name}
                      </span>
                      <span className="font-mono text-xs font-bold text-[#34D399] shrink-0">
                        +₹{item.profit} ({margin}%)
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#94A3B8] font-mono tabular-nums">
                      <span>{item.qty} sold</span>
                      <span>
                        Sell ₹{item.selling} − Cost ₹{item.cost}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
