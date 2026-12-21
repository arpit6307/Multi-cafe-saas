"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  BellRing,
  Camera,
  ChefHat,
  CreditCard,
  Lock,
  QrCode,
  Receipt,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingUp,
} from "lucide-react";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import { QrScannerModal } from "@/components/guest/QrScannerModal";

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Scan Table QR (No Login)",
    desc: "Customers scan any table QR code, choose their table & customization add-ons, and build their cart freely without logging in.",
    icon: QrCode,
    accent: "text-[#FB923C]",
    bg: "bg-[#EA580C]/15 border-[#EA580C]/30",
  },
  {
    step: "02",
    title: "Sign In & Place Order",
    desc: "At checkout, guests sign in cleanly with Google or Email (cart stays saved) and verify optional cafe GPS geo-fence before sending.",
    icon: ShieldCheck,
    accent: "text-[#34D399]",
    bg: "bg-[#10B981]/15 border-[#10B981]/30",
  },
  {
    step: "03",
    title: "Live Kitchen & Waiter Sync",
    desc: "Confirmed tickets ring the Kitchen Display until accepted, track prep timers, ring ready bells, and alert waiters for table calls.",
    icon: ChefHat,
    accent: "text-[#FBBF24]",
    bg: "bg-[#F59E0B]/15 border-[#F59E0B]/30",
  },
  {
    step: "04",
    title: "GST Bill, Loyalty & Profit",
    desc: "Split bills up to 3 ways, verify Cash or 0%-fee Paytm UPI with staff PIN, download A4 GST PDF invoices, and update profit ledgers.",
    icon: Receipt,
    accent: "text-[#60A5FA]",
    bg: "bg-[#3B82F6]/15 border-[#3B82F6]/30",
  },
];

const PLATFORM_PILLARS = [
  {
    icon: Lock,
    title: "Strict Auth & Multi-Tenant Isolation",
    desc: "Every cafe's menu, tables, staff, revenue ledger, and customer CRM stays 100% private. Operational portals require verified login.",
    color: "text-[#FB923C]",
  },
  {
    icon: BellRing,
    title: "Instant Sound Alerts & Table Locks",
    desc: "Persistent chef ticket bells, 10s waiter call alarms, occupied table locks, and a 10-second post-settlement clearing cooldown.",
    color: "text-[#FBBF24]",
  },
  {
    icon: CreditCard,
    title: "Direct 0%-Fee Paytm UPI & Trial SaaS",
    desc: "New cafes launch in 24 hours via direct platform UPI subscription or Founder-granted free trial periods with Cloudinary brand logos.",
    color: "text-[#34D399]",
  },
  {
    icon: TrendingUp,
    title: "Loyalty Points, WhatsApp CRM & Profit",
    desc: "Guests earn & redeem 50-paise loyalty points while owners track visit history, send 1-click WhatsApp offers, and audit net profit.",
    color: "text-[#D4A373]",
  },
];

export function HomeLivePortal() {
  const router = useRouter();
  const [tokenInput, setTokenInput] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);

  function openToken(e: React.FormEvent) {
    e.preventDefault();
    const clean = tokenInput.trim().replace(/^.*\/t\//, "");
    if (!clean) return;
    router.push(`/t/${encodeURIComponent(clean)}`);
  }

  function handleQrDetected(token: string) {
    setScannerOpen(false);
    router.push(`/t/${encodeURIComponent(token)}`);
  }

  return (
    <div className="space-y-6">
      {/* Guest Table QR Scanner & Direct Entry (Zero Tenant Leaks) */}
      <section className="rounded-2xl bg-[#141821] border border-white/[0.08] p-5 sm:p-6 space-y-4 shadow-xl shadow-black/25">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="mono-label text-[#D4A373] flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#EA580C]" strokeWidth={1.75} />
              GUEST TABLE QR ACCESS · NO LOGIN NEEDED TO BROWSE
              <SectionInfoButton
                title="Customer Table QR Access"
                description="Customers seated at any participating cafe can scan their table QR code to view that cafe's menu, choose table options, and customize items before signing in."
                steps={[
                  "Tap Scan Table QR (Camera) or paste the table QR token from your table tent card.",
                  "Browse the cafe's live menu, customize items, and add them to your cart without logging in.",
                  "Sign in with Google or Email only when you click Place Order — your cart stays saved.",
                ]}
                theme="dark"
              />
            </div>
            <p className="text-xs sm:text-sm text-[#94A3B8] max-w-2xl">
              Sitting at a cafe table? Scan the table QR or enter your table token to open that
              cafe&apos;s menu and build your order. Staff, Kitchen &amp; Owner dashboards remain
              strictly login-protected.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="btn-modern min-h-[44px] px-4 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer shadow-md shadow-[#EA580C]/25"
            >
              <Camera className="w-4 h-4" />
              Scan Table QR
            </button>

            <form onSubmit={openToken} className="flex items-center gap-2">
              <input
                type="text"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Paste table QR token..."
                className="min-h-[44px] w-44 sm:w-52 rounded-full bg-[#0B0D11] border border-white/15 px-4 text-xs font-mono text-white placeholder:text-[#94A3B8]/60 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
              />
              <button
                type="submit"
                disabled={!tokenInput.trim()}
                className="min-h-[44px] px-4 rounded-full bg-[#1C2230] hover:bg-[#EA580C] disabled:opacity-50 border border-white/10 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
              >
                Open
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Complete Web App Workflow & Architecture Guide */}
      <section className="rounded-2xl bg-[#141821] border border-white/[0.08] p-5 sm:p-6 space-y-5 shadow-xl shadow-black/25">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="mono-label text-[#D4A373] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#EA580C]" />
              ABOUT SMART CAFE OS · HOW THIS PLATFORM WORKS
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-[#F8FAFC] mt-1 tracking-tight">
              Complete Multi-Cafe Ordering, Kitchen &amp; Revenue Operating System
            </h2>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0B0D11] border border-white/10 hover:border-[#EA580C] text-xs font-semibold text-[#F8FAFC] transition"
          >
            <Store className="w-3.5 h-3.5 text-[#EA580C]" />
            Launch Your Cafe on Platform
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* 4-Step Real-Time Flow */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {WORKFLOW_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="rounded-2xl bg-[#0B0D11] border border-white/10 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center ${item.bg} ${item.accent}`}
                  >
                    <Icon className="w-4 h-4" strokeWidth={1.85} />
                  </span>
                  <span className="font-mono text-xs font-bold text-[#64748B]">
                    STEP {item.step}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-[#F8FAFC]">{item.title}</h3>
                <p className="text-xs text-[#94A3B8] leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>

        {/* 4 Platform Architecture Highlights */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
          {PLATFORM_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="rounded-2xl bg-[#0B0D11]/80 border border-white/[0.08] p-4 flex items-start gap-3.5"
              >
                <div className="w-10 h-10 rounded-xl bg-[#141821] border border-white/10 flex items-center justify-center shrink-0">
                  <Icon className={`w-5 h-5 ${pillar.color}`} strokeWidth={1.8} />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-[#F8FAFC]">{pillar.title}</h4>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">{pillar.desc}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl bg-[#0B0D11] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-[#CBD5E1]">
            <Award className="w-4 h-4 text-[#D4A373] shrink-0" />
            <span>
              <strong>Privacy &amp; Security Guaranteed:</strong> Only signed-in Cafe Owners,
              Staff, Kitchen Chefs, and authenticated Customers can access live cafe operations or
              place orders.
            </span>
          </div>
          <Link
            href="/login"
            className="text-[#FB923C] font-semibold hover:underline inline-flex items-center gap-1 shrink-0"
          >
            Sign In / Register <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      {scannerOpen && (
        <QrScannerModal
          onClose={() => setScannerOpen(false)}
          onDetected={handleQrDetected}
        />
      )}
    </div>
  );
}
