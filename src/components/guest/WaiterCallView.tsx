"use client";

import React, { useState } from "react";
import { Bell, CheckCircle2, Droplets, Receipt, Sparkles } from "lucide-react";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import { getAuthHeaders } from "@/lib/firebase-client";
import type { WaiterCall, WaiterCallReason } from "@/lib/types";
import type { GuestCopy } from "@/lib/i18n";

interface WaiterCallViewProps {
  tableToken: string;
  tableLabel: string;
  activeCall: WaiterCall | null;
  copy: GuestCopy;
}

export function WaiterCallView({
  tableToken,
  tableLabel,
  activeCall,
  copy,
}: WaiterCallViewProps) {
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  async function sendCall(reason: WaiterCallReason) {
    setError("");
    setFeedback("");
    setSending(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/waiter-calls", {
        method: "POST",
        headers,
        body: JSON.stringify({ table_token: tableToken, reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not call waiter");
      }
      setFeedback(`${copy.waiterCalled} (${reason})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to alert waiter");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="rounded-3xl bg-white border border-slate-900/10 shadow-sm p-6 text-center space-y-6">
      <div>
        <p className="mono-label text-[#64748B]">{tableLabel}</p>
        <div className="flex items-center justify-center gap-2 mt-1">
          <h2 className="text-2xl font-bold text-[#0F172A] tracking-tight">{copy.needSomething}</h2>
          <SectionInfoButton
            title="Call Waiter"
            description="Send an instant real-time request straight to the Staff Tablet."
            steps={[
              "Tap the main Call Waiter button for general assistance, or pick Water, Napkins, or Bill.",
              "Your request immediately alerts staff with your table number and live wait timer.",
              "This panel updates live as soon as a waiter taps 'On my way'.",
            ]}
            theme="crema"
          />
        </div>
      </div>

      <div className="flex justify-center py-2">
        <button
          type="button"
          disabled={sending}
          onClick={() => sendCall("General")}
          className="w-40 h-40 rounded-full bg-gradient-to-br from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white flex flex-col items-center justify-center gap-2 animate-bell-pulse cursor-pointer disabled:opacity-70 transition shadow-lg shadow-[#EA580C]/25"
        >
          <Bell className="w-9 h-9" strokeWidth={1.75} />
          <span className="text-base font-bold">{copy.callWaiter}</span>
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          disabled={sending}
          onClick={() => sendCall("Water")}
          className="min-h-[48px] rounded-full bg-[#EFECE6] hover:bg-[#E5E0D7] text-sm font-semibold text-[#0F172A] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Droplets className="w-4 h-4 text-[#3B82F6]" strokeWidth={1.75} />
          Water
        </button>
        <button
          type="button"
          disabled={sending}
          onClick={() => sendCall("Napkins")}
          className="min-h-[48px] rounded-full bg-[#EFECE6] hover:bg-[#E5E0D7] text-sm font-semibold text-[#0F172A] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-[#EA580C]" strokeWidth={1.75} />
          Napkins
        </button>
        <button
          type="button"
          disabled={sending}
          onClick={() => sendCall("Bill")}
          className="min-h-[48px] rounded-full bg-[#EFECE6] hover:bg-[#E5E0D7] text-sm font-semibold text-[#0F172A] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Receipt className="w-4 h-4 text-[#10B981]" strokeWidth={1.75} />
          Bill
        </button>
      </div>

      {activeCall && activeCall.status !== "resolved" && (
        <div className="rounded-2xl bg-[#EA580C]/10 border border-[#EA580C]/30 p-3.5 text-sm text-[#0F172A] flex items-center justify-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#EA580C]" strokeWidth={2} />
          <span>
            {activeCall.status === "acked"
              ? `Staff (${activeCall.acked_by || "Waiter"}) is on the way for ${activeCall.reason}!`
              : `Alert active (${activeCall.reason}) — staff notified`}
          </span>
        </div>
      )}

      {feedback && (
        <p className="text-sm font-medium text-[#10B981]">{feedback}</p>
      )}
      {error && (
        <p className="text-sm font-medium text-[#EF4444]" role="alert">
          {error}
        </p>
      )}

      <p className="text-xs text-[#64748B]">{copy.waiterEta}</p>
    </div>
  );
}
