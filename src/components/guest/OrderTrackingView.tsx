"use client";

import React, { useEffect, useState } from "react";
import { Camera, Check, CheckCircle2, Clock, Copy, Eye, EyeOff, Plus, Receipt, Wifi } from "lucide-react";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import { computeTicketUrgency } from "@/lib/pricing";
import { WaiterCallView } from "./WaiterCallView";
import type { Bill, CafeConfig, Order, WaiterCall } from "@/lib/types";
import type { GuestCopy } from "@/lib/i18n";

interface OrderTrackingViewProps {
  order: Order | null;
  orders?: Order[];
  bill?: Bill | null;
  cafe: CafeConfig;
  tableToken: string;
  tableLabel: string;
  activeCall: WaiterCall | null;
  canShowBill: boolean;
  copy: GuestCopy;
  onGoToMenu: () => void;
  onGoToBill: () => void;
}

const STEPS: Array<{ key: Order["status"]; labelKey: keyof Pick<GuestCopy, "placed" | "confirmed" | "preparing" | "ready"> }> = [
  { key: "placed", labelKey: "placed" },
  { key: "confirmed", labelKey: "confirmed" },
  { key: "preparing", labelKey: "preparing" },
  { key: "ready", labelKey: "ready" },
];

function getStepIndex(status: Order["status"]): number {
  switch (status) {
    case "placed":
      return 0;
    case "confirmed":
      return 1;
    case "preparing":
      return 2;
    case "ready":
    case "served":
    case "paid":
      return 3;
    default:
      return 0;
  }
}

export function OrderTrackingView({
  order,
  orders = [],
  bill = null,
  cafe,
  tableToken,
  tableLabel,
  activeCall,
  canShowBill,
  copy,
  onGoToMenu,
  onGoToBill,
}: OrderTrackingViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showPass, setShowPass] = useState(false);
  const [copiedWifi, setCopiedWifi] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  async function copyWifi() {
    try {
      await navigator.clipboard.writeText(cafe.wifi_pass);
      setCopiedWifi(true);
      setTimeout(() => setCopiedWifi(false), 2000);
    } catch {
      setShowPass(true);
    }
  }

  const wifiCard = cafe.wifi_name ? (
    <div className="rounded-2xl bg-white border border-slate-900/10 shadow-sm p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <p className="mono-label text-[#EA580C] flex items-center gap-1.5">
            <Wifi className="w-3.5 h-3.5" strokeWidth={1.75} />
            {copy.freeWifi}
          </p>
          <p className="text-base font-bold text-[#0F172A] mt-0.5">{cafe.wifi_name}</p>
        </div>
        {cafe.wifi_pass && (
          <button
            type="button"
            onClick={copyWifi}
            className="min-h-[44px] px-3.5 rounded-full bg-[#EFECE6] text-xs font-semibold text-[#0F172A] flex items-center gap-1.5 cursor-pointer"
          >
            {copiedWifi ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={2} />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                Copy
              </>
            )}
          </button>
        )}
      </div>
      {cafe.wifi_pass && (
        <div className="flex items-center justify-between pt-2 border-t border-slate-900/10">
          <span className="mono-label text-[#64748B]">{copy.password}</span>
          <button
            type="button"
            onClick={() => setShowPass((v) => !v)}
            className="flex items-center gap-1.5 font-mono text-sm font-medium text-[#0F172A] cursor-pointer"
          >
            <span>{showPass ? cafe.wifi_pass : "••••••••"}</span>
            {showPass ? (
              <EyeOff className="w-4 h-4 text-[#64748B]" strokeWidth={1.75} />
            ) : (
              <Eye className="w-4 h-4 text-[#64748B]" strokeWidth={1.75} />
            )}
          </button>
        </div>
      )}
      {cafe.instagram_handle && (
        <a
          href={`https://instagram.com/${cafe.instagram_handle.replace(/^@/, "")}`}
          target="_blank"
          rel="noreferrer"
          className="w-full min-h-[44px] rounded-xl bg-[#F8F7F4] hover:bg-[#EFECE6] px-4 flex items-center justify-center gap-2 text-sm font-medium text-[#0F172A] transition"
        >
          <Camera className="w-4 h-4 text-[#EA580C]" strokeWidth={1.75} />
          {copy.followInstagram} ({cafe.instagram_handle})
        </a>
      )}
    </div>
  ) : null;

  const activeOrders =
    orders.length > 0 ? orders : order ? [order] : [];
  const combinedBillTotal =
    bill?.total ??
    activeOrders.reduce((sum, o) => sum + o.total, 0);

  if (activeOrders.length === 0 || !order) {
    return (
      <div className="w-full grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 space-y-5">
          <div className="rounded-3xl bg-white border border-slate-900/10 p-8 sm:p-10 text-center space-y-4 shadow-sm">
            <p className="mono-label text-[#64748B]">{tableLabel}</p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
              No Current Order
            </h2>
            <p className="text-sm sm:text-base text-[#64748B] max-w-lg mx-auto leading-relaxed">
              Abhi koi current order nahi hai. Menu se apni favourite coffee ya snack
              order karein — live kitchen tracking aur waiter call yahin dikhega.
            </p>
            <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onGoToMenu}
                className="btn-modern min-h-[48px] px-7 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white font-semibold text-base cursor-pointer shadow-md shadow-[#EA580C]/25"
              >
                Browse Menu &amp; Order
              </button>
            </div>
          </div>
          {wifiCard}
        </div>

        <div className="xl:col-span-5">
          <WaiterCallView
            tableToken={tableToken}
            tableLabel={tableLabel}
            activeCall={activeCall}
            copy={copy}
          />
        </div>
      </div>
    );
  }

  const isDonePreparing =
    order.status === "ready" || order.status === "served" || order.status === "paid";
  const totalEtaSecs = Math.max(60, (order.prep_eta_minutes || 8) * 60);
  const kitchenStartIso = order.confirmed_at || order.placed_at;
  const kitchenEndMs =
    isDonePreparing && order.ready_at ? new Date(order.ready_at).getTime() : nowMs;
  const kitchenTimer = computeTicketUrgency(kitchenStartIso, kitchenEndMs);
  const elapsedSecs = kitchenTimer.elapsedSeconds;
  const remainingSecs = isDonePreparing ? 0 : Math.max(0, totalEtaSecs - elapsedSecs);
  const overtimeSecs = isDonePreparing ? 0 : Math.max(0, elapsedSecs - totalEtaSecs);
  const isOvertime = !isDonePreparing && overtimeSecs > 0;

  const displaySecs = isOvertime ? overtimeSecs : remainingSecs;
  const mins = Math.floor(displaySecs / 60);
  const secs = displaySecs % 60;
  const countdownText = `${isOvertime ? "+" : ""}${String(mins).padStart(2, "0")}:${String(
    secs
  ).padStart(2, "0")}`;

  const etaMinsTotal = Math.max(1, Math.round(totalEtaSecs / 60));
  const etaFormatted = `${String(etaMinsTotal).padStart(2, "0")}:00`;

  const progress = Math.min(1, Math.max(0.08, elapsedSecs / totalEtaSecs));
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const dashOffset =
    isDonePreparing || isOvertime ? 0 : circumference * (1 - progress);

  const ringStrokeColor = isDonePreparing
    ? "#10B981"
    : isOvertime
    ? overtimeSecs >= 180
      ? "#EF4444"
      : "#F59E0B"
    : "#EA580C";

  const stepIndex = getStepIndex(order.status);

  const headline =
    order.status === "ready"
      ? copy.orderReadyTitle
      : order.status === "served" || order.status === "paid"
      ? copy.orderServedTitle
      : copy.orderBrewingTitle;

  return (
    <div className="w-full grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <div className="xl:col-span-7 space-y-5">
        <div className="rounded-3xl bg-white border border-slate-900/10 p-5 sm:p-6 space-y-5 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="mono-label text-[#64748B] flex items-center gap-2">
            {order.table_label} · ORDER #{order.order_number}
            <SectionInfoButton
              title="Live Order Tracker"
              description="Watch your order progress from Confirmed to Preparing and Ready in real time."
              steps={[
                "The circular timer estimates remaining prep time based on kitchen queue.",
                "Each step checks off automatically as Bar & Kitchen stations mark items ready.",
                "Tap View Bill & Split anytime to settle your bill via Paytm UPI or Cash.",
              ]}
              theme="crema"
            />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EA580C]/10 px-3 py-1 text-xs font-semibold text-[#EA580C]">
            <span className="w-2 h-2 rounded-full bg-[#EA580C] animate-live-dot" />
            LIVE
          </span>
        </div>

        <h2 className="text-2xl font-bold text-[#0F172A] text-center tracking-tight">{headline}</h2>

        <div className="flex flex-col items-center gap-3">
          <div className="relative w-36 h-36 flex items-center justify-center">
            <svg className="w-36 h-36 -rotate-90" viewBox="0 0 132 132">
              <circle
                cx="66"
                cy="66"
                r={radius}
                fill="none"
                stroke="#EFECE6"
                strokeWidth="10"
              />
              <circle
                cx="66"
                cy="66"
                r={radius}
                fill="none"
                stroke={ringStrokeColor}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-700"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span
                className={`font-mono text-2xl font-bold tabular-nums ${
                  isOvertime ? "text-[#DC2626]" : "text-[#0F172A]"
                }`}
              >
                {isDonePreparing ? "READY" : countdownText}
              </span>
              {!isDonePreparing && (
                <span
                  className={`mono-label mt-0.5 text-[10px] font-bold ${
                    isOvertime ? "text-[#DC2626]" : "text-[#64748B]"
                  }`}
                >
                  {isOvertime ? "TIME OVER" : copy.minLeft}
                </span>
              )}
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-semibold tabular-nums ${
              isDonePreparing
                ? "bg-[#10B981]/10 border-[#10B981]/30 text-[#059669]"
                : isOvertime
                ? "bg-[#EF4444]/10 border-[#EF4444]/30 text-[#DC2626]"
                : "bg-[#F8F7F4] border-slate-900/10 text-[#64748B]"
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isDonePreparing
                ? `Prepared in ${kitchenTimer.formatted}`
                : isOvertime
                ? `Kitchen Time: ${kitchenTimer.formatted} (Est. ${etaFormatted} · Over by ${countdownText})`
                : `Kitchen Time: ${kitchenTimer.formatted} · Est. ${etaFormatted}`}
            </span>
          </div>
        </div>

        <ol className="space-y-3 pt-1">
          {STEPS.map((st, idx) => {
            const reached = idx <= stepIndex;
            const current = idx === stepIndex;
            return (
              <li key={st.key} className="flex items-center gap-3">
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                    reached
                      ? current && st.key !== "ready"
                        ? "bg-[#EA580C] text-white"
                        : "bg-[#10B981] text-white"
                      : "bg-[#EFECE6] text-[#64748B]"
                  }`}
                >
                  {reached ? <Check className="w-3.5 h-3.5" strokeWidth={2.5} /> : idx + 1}
                </span>
                <span
                  className={`text-sm ${
                    reached ? "font-semibold text-[#0F172A]" : "text-[#64748B]"
                  }`}
                >
                  {copy[st.labelKey]}
                </span>
              </li>
            );
          })}
        </ol>

        <div className="pt-3 border-t border-slate-900/10 space-y-3">
          {activeOrders.map((ord) => (
            <div key={ord.id} className="space-y-1.5">
              {activeOrders.length > 1 && (
                <div className="flex items-center justify-between text-xs font-bold text-[#64748B]">
                  <span>ORDER #{ord.order_number}</span>
                  <span className="uppercase">{ord.status}</span>
                </div>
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
                    <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-[#EFECE6]">
                      {ord.status === "served" ? "served" : line.status}
                    </span>
                  </div>
                ))}
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={onGoToMenu}
            className="min-h-[48px] px-5 rounded-full bg-[#EFECE6] hover:bg-[#E5E0D7] text-[#0F172A] font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={2.2} />
            Add More Items
          </button>

          {canShowBill ? (
            <button
              type="button"
              onClick={onGoToBill}
              className="btn-modern flex-1 min-h-[48px] px-6 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white font-semibold text-base flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-[#EA580C]/25"
            >
              <Receipt className="w-4 h-4" strokeWidth={2} />
              View Bill &amp; Pay · ₹{combinedBillTotal}
            </button>
          ) : (
            <div className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[#F8F7F4] border border-slate-900/10 flex items-center justify-center gap-2 text-xs font-medium text-[#64748B] text-center">
              <CheckCircle2 className="w-4 h-4 text-[#EA580C] shrink-0" />
              <span>
                Bill button will appear here once your order is marked served.
              </span>
            </div>
          )}
        </div>
        </div>
      </div>

      {/* Right Column: Waiter Call Controls + Wi-Fi */}
      <div className="xl:col-span-5 space-y-5">
        <WaiterCallView
          tableToken={tableToken}
          tableLabel={tableLabel}
          activeCall={activeCall}
          copy={copy}
        />
        {wifiCard}
      </div>
    </div>
  );
}
