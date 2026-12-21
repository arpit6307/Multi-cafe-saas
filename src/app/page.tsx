import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Flame,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tablet,
} from "lucide-react";
import { HomeLivePortal } from "@/components/HomeLivePortal";
import { HomeShell } from "@/components/HomeShell";
import { HeroCoffeeCanvas } from "@/components/ui/HeroCoffeeCanvas";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";

export default function HomePage() {
  return (
    <HomeShell>
      {/* Interactive Hero Section with Subtle Three.js 3D Background */}
      <section className="relative overflow-hidden border-b border-white/[0.08]">
        <HeroCoffeeCanvas
          variant="dark"
          className="absolute inset-0 w-full h-full opacity-80 sm:opacity-95"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0B0D11]/25 via-[#0B0D11]/55 to-[#0B0D11]"
        />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#141821]/85 backdrop-blur-xl border border-white/10 px-3.5 py-1.5 text-xs text-[#CBD5E1] shadow-lg shadow-black/25">
                <ShieldCheck className="w-4 h-4 text-[#10B981]" strokeWidth={1.85} />
                <span>Multi-Cafe Cloud SaaS · Role-Based Login · Paytm UPI</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-[-0.025em] leading-[1.06] text-white">
                Smart Cafe Ordering &amp; Management{" "}
                <span className="bg-gradient-to-r from-[#EA580C] via-[#FB923C] to-[#D4A373] bg-clip-text text-transparent">
                  Platform.
                </span>
              </h1>
              <p className="text-base sm:text-lg text-[#CBD5E1]/90 max-w-2xl leading-relaxed">
                Multi-cafe QR table ordering, automated Kitchen Display (KDS), waiter calls,
                split bills, GPS anti-fake shield &amp; live profit analytics — har cafe ke liye
                alag isolated workspace.
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                {[
                  "QR TABLE SCAN",
                  "KITCHEN DISPLAY",
                  "WAITER ALERTS",
                  "GPS GEO-FENCE",
                  "PROFIT LEDGER",
                  "PAYTM UPI QR",
                ].map((pill) => (
                  <span
                    key={pill}
                    className="mono-label px-3.5 py-2 rounded-full bg-[#141821]/85 backdrop-blur-md border border-white/10 text-[#CBD5E1]"
                  >
                    {pill}
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap gap-3 pt-3">
                <Link
                  href="/customer"
                  className="btn-modern min-h-[52px] px-7 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white font-semibold text-base flex items-center gap-2 shadow-lg shadow-[#EA580C]/25"
                >
                  <QrCode className="w-4 h-4" strokeWidth={2} />
                  Scan Table QR (Guest)
                  <ArrowRight className="w-4 h-4" strokeWidth={2} />
                </Link>
                <Link
                  href="/login"
                  className="btn-modern min-h-[52px] px-6 rounded-full bg-[#141821]/90 hover:bg-[#1C2230] border border-white/15 text-[#F8FAFC] font-semibold text-base flex items-center gap-2 backdrop-blur-xl"
                >
                  <Sparkles className="w-4 h-4 text-[#FB923C]" strokeWidth={2} />
                  Sign In / Setup Cafe
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="mono-label text-[#D4A373]">ROLE PORTALS</span>
                <SectionInfoButton
                  title="Smart Cafe Role Portals"
                  description="Guests can scan table QRs and browse freely; all operational portals require verified login."
                  steps={[
                    "Customer Portal lets guests scan any table QR, pick items, and build a cart — login is required at order placement.",
                    "Staff, Bar & Kitchen, and Owner portals strictly verify your account and cafe assignment.",
                    "New Cafe Owners can subscribe and launch their dedicated workspace from Sign In / Setup Cafe.",
                  ]}
                  theme="dark"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Link
                href="/customer"
                className="card-interactive rounded-2xl bg-[#F8F7F4]/95 backdrop-blur-xl text-[#0F172A] p-5 border border-white/60 hover:border-[#EA580C] space-y-2.5 block shadow-xl shadow-black/25"
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-full bg-gradient-to-br from-[#EA580C] to-[#F97316] text-white font-bold flex items-center justify-center text-sm shadow-sm">
                    A
                  </span>
                  <Smartphone className="w-5 h-5 text-[#EA580C]" strokeWidth={1.75} />
                </div>
                <h2 className="font-bold text-lg tracking-tight">Customer QR Portal</h2>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Scan table QR to select your table &amp; build cart freely; sign in only when
                  placing your order.
                </p>
              </Link>

              <Link
                href="/staff"
                className="card-interactive rounded-2xl bg-[#141821]/90 backdrop-blur-xl p-5 border border-white/10 hover:border-[#EA580C] space-y-2.5 block shadow-xl shadow-black/30"
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-full bg-[#1C2230] border border-white/15 text-[#FB923C] font-bold flex items-center justify-center text-sm">
                    B
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#94A3B8]">
                    <Lock className="w-3 h-3 text-[#D4A373]" />
                    LOGIN
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-lg text-white tracking-tight">Staff Tablet</h2>
                  <Tablet className="w-4 h-4 text-[#D4A373]" strokeWidth={1.75} />
                </div>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  Live Waiter Alerts, Floor Map, Walk-in Orders &amp; PIN Payment Confirm.
                </p>
              </Link>

              <Link
                href="/kitchen"
                className="card-interactive rounded-2xl bg-[#141821]/90 backdrop-blur-xl p-5 border border-white/10 hover:border-[#EA580C] space-y-2.5 block shadow-xl shadow-black/30"
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-full bg-[#1C2230] border border-white/15 text-[#FB923C] font-bold flex items-center justify-center text-sm">
                    C
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#94A3B8]">
                    <Lock className="w-3 h-3 text-[#F59E0B]" />
                    LOGIN
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-lg text-white tracking-tight">Bar &amp; Kitchen</h2>
                  <Flame className="w-4 h-4 text-[#F59E0B]" strokeWidth={1.75} />
                </div>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  Auto-confirmed Station Tickets, Green/Amber/Red Timers &amp; Stock Toggle.
                </p>
              </Link>

              <Link
                href="/owner"
                className="card-interactive rounded-2xl bg-[#141821]/90 backdrop-blur-xl p-5 border border-white/10 hover:border-[#EA580C] space-y-2.5 block shadow-xl shadow-black/30"
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-full bg-[#1C2230] border border-white/15 text-[#FB923C] font-bold flex items-center justify-center text-sm">
                    D
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#94A3B8]">
                    <Lock className="w-3 h-3 text-[#10B981]" />
                    LOGIN
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-lg text-white tracking-tight">Owner &amp; Admin</h2>
                  <BarChart3 className="w-4 h-4 text-[#10B981]" strokeWidth={1.75} />
                </div>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  Live Sales, Profit Ledger, Customer CRM, QR Generator &amp; Paytm Reconcile.
                </p>
              </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 flex-1">
        <HomeLivePortal />
      </main>
    </HomeShell>
  );
}
