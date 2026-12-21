"use client";

import React, { useMemo, useState } from "react";
import {
  Award,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  ExternalLink,
  Gift,
  MapPin,
  MessageCircle,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  TrendingUp,
  UserCheck,
  X,
} from "lucide-react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import { getAuthHeaders } from "@/lib/firebase-client";
import { pointsToRupees } from "@/lib/pricing";
import { buildWhatsAppOfferUrl } from "@/lib/whatsapp";
import type {
  CustomerRegularityTier,
  CustomerTrackingRow,
} from "@/app/api/admin/customers/route";

interface CustomerTrackingSectionProps {
  customers: CustomerTrackingRow[];
  cafeName: string;
  onOfferSent: () => Promise<void>;
}

type CustomerFilter = "all" | "regular" | "logged_in" | "with_phone";

const REGULARITY_BADGE: Record<
  CustomerRegularityTier,
  { label: string; className: string }
> = {
  vip_regular: {
    label: "★ VIP REGULAR",
    className: "bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/35",
  },
  regular: {
    label: "● REGULAR CUSTOMER",
    className: "bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/35",
  },
  new_customer: {
    label: "NEW VISITOR (1 ORDER)",
    className: "bg-[#3B82F6]/15 text-[#93C5FD] border border-[#3B82F6]/35",
  },
  logged_in_only: {
    label: "● LOGGED IN · NO ORDERS YET",
    className: "bg-[#EA580C]/15 text-[#FB923C] border border-[#EA580C]/35",
  },
};

function formatIstDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

function formatIstDateOnly(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function CustomerTrackingSection({
  customers,
  cafeName,
  onOfferSent,
}: CustomerTrackingSectionProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<CustomerFilter>("all");
  const [expandedUid, setExpandedUid] = useState<string | null>(null);

  const [offerTarget, setOfferTarget] = useState<CustomerTrackingRow | null>(null);
  const [offerPhone, setOfferPhone] = useState("");
  const [offerCode, setOfferCode] = useState("WELCOME15");
  const [discountLabel, setDiscountLabel] = useState("15% OFF");
  const [offerMessage, setOfferMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [offerError, setOfferError] = useState("");
  const [sentWaUrl, setSentWaUrl] = useState("");

  // Owner Gift Loyalty Points state
  const [giftUid, setGiftUid] = useState("");
  const [giftPointsAmount, setGiftPointsAmount] = useState("100");
  const [giftReason, setGiftReason] = useState("VIP Loyalty Bonus");
  const [giftingPoints, setGiftingPoints] = useState(false);
  const [giftStatus, setGiftStatus] = useState("");
  const [giftError, setGiftError] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (
        filter === "regular" &&
        c.regularity_tier !== "vip_regular" &&
        c.regularity_tier !== "regular"
      ) {
        return false;
      }
      if (filter === "logged_in" && c.regularity_tier !== "logged_in_only") {
        return false;
      }
      if (filter === "with_phone" && !c.phone.trim()) {
        return false;
      }
      if (!q) return true;
      const text = `${c.name} ${c.email} ${c.phone} ${c.usual_visit_slot} ${c.preferred_table || ""} ${c.favorite_items.join(" ")}`.toLowerCase();
      return text.includes(q);
    });
  }, [customers, search, filter]);

  const summary = useMemo(() => {
    const regularCount = customers.filter(
      (c) => c.regularity_tier === "vip_regular" || c.regularity_tier === "regular"
    ).length;
    const loggedInOnlyCount = customers.filter(
      (c) => c.regularity_tier === "logged_in_only"
    ).length;
    const totalOrders = customers.reduce((s, c) => s + c.order_count, 0);
    const totalOffers = customers.reduce((s, c) => s + c.offers.length, 0);
    return {
      totalCustomers: customers.length,
      regularCount,
      loggedInOnlyCount,
      totalOrders,
      totalOffers,
    };
  }, [customers]);

  function openOfferComposer(customer: CustomerTrackingRow) {
    const defaultCode =
      customer.regularity_tier === "vip_regular" || customer.regularity_tier === "regular"
        ? "VIP15"
        : "WELCOME15";
    const defaultDiscount = "15% OFF";
    const brand = cafeName || "our cafe";
    setOfferTarget(customer);
    setOfferPhone(customer.phone || "");
    setOfferCode(defaultCode);
    setDiscountLabel(defaultDiscount);
    setOfferMessage(
      `Hi ${customer.name}! Thanks for visiting ${brand}. Enjoy ${defaultDiscount} on your next order with code ${defaultCode}. See you soon!`
    );
    setOfferError("");
    setSentWaUrl("");
  }

  function updateTemplate(nextCode: string, nextDiscount: string) {
    if (!offerTarget) return;
    const brand = cafeName || "our cafe";
    setOfferMessage(
      `Hi ${offerTarget.name}! Thanks for visiting ${brand}. Enjoy ${nextDiscount} on your next order with code ${nextCode}. See you soon!`
    );
  }

  async function handleSendOffer(e: React.FormEvent) {
    e.preventDefault();
    if (!offerTarget || sending) return;
    setOfferError("");
    setSending(true);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/customers", {
        method: "POST",
        headers,
        body: JSON.stringify({
          customer_uid: offerTarget.uid,
          customer_name: offerTarget.name,
          customer_phone: offerPhone.trim(),
          code: offerCode.trim(),
          discount_label: discountLabel.trim(),
          message: offerMessage.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not record WhatsApp offer");
      }

      const waUrl = buildWhatsAppOfferUrl(offerPhone, offerMessage);
      setSentWaUrl(waUrl);
      window.open(waUrl, "_blank", "noopener,noreferrer");
      await onOfferSent();
    } catch (err) {
      setOfferError(err instanceof Error ? err.message : "Failed to send offer");
    } finally {
      setSending(false);
    }
  }

  async function handleGiftPoints(e: React.FormEvent) {
    e.preventDefault();
    const targetCustomer =
      customers.find((c) => c.uid === giftUid) ?? customers[0] ?? null;
    if (!targetCustomer) {
      setGiftError("Select a customer first.");
      return;
    }
    const pts = Math.floor(Number(giftPointsAmount) || 0);
    if (pts < 1 || pts > 100000) {
      setGiftError("Enter points between 1 and 100,000.");
      return;
    }
    setGiftingPoints(true);
    setGiftError("");
    setGiftStatus("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/customers/points", {
        method: "POST",
        headers,
        body: JSON.stringify({
          customer_uid: targetCustomer.uid,
          customer_name: targetCustomer.name,
          points: pts,
          reason: giftReason.trim() || "Owner Gift",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not send points");
      setGiftStatus(
        `Sent +${data.addedPoints} pts (₹${pointsToRupees(data.addedPoints)}) to ${data.customerName}! New balance: ${data.newPoints} pts (₹${data.valueInr}).`
      );
      await onOfferSent();
    } catch (err) {
      setGiftError(err instanceof Error ? err.message : "Failed to send loyalty points");
    } finally {
      setGiftingPoints(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="rounded-2xl bg-[#141821] border border-white/10 p-4">
          <p className="mono-label text-[#94A3B8]">LOGGED-IN CUSTOMERS</p>
          <p className="text-2xl font-bold text-white mt-1.5 tabular-nums">
            {summary.totalCustomers}
          </p>
        </div>
        <div className="rounded-2xl bg-[#141821] border border-white/10 p-4">
          <p className="mono-label text-[#94A3B8]">REGULAR / REPEAT</p>
          <p className="text-2xl font-bold text-[#10B981] mt-1.5 tabular-nums">
            {summary.regularCount}
          </p>
        </div>
        <div className="rounded-2xl bg-[#141821] border border-white/10 p-4">
          <p className="mono-label text-[#94A3B8]">SIGNED UP (0 ORDERS)</p>
          <p className="text-2xl font-bold text-[#F59E0B] mt-1.5 tabular-nums">
            {summary.loggedInOnlyCount}
          </p>
        </div>
        <div className="rounded-2xl bg-[#141821] border border-white/10 p-4">
          <p className="mono-label text-[#94A3B8]">TRACKED ORDERS</p>
          <p className="text-2xl font-bold text-white mt-1.5 tabular-nums">
            {summary.totalOrders}
          </p>
        </div>
        <div className="rounded-2xl bg-[#141821] border border-white/10 p-4">
          <p className="mono-label text-[#94A3B8]">WHATSAPP OFFERS</p>
          <p className="text-2xl font-bold text-[#FB923C] mt-1.5 tabular-nums">
            {summary.totalOffers}
          </p>
        </div>
      </div>

      {/* Owner Custom Loyalty Points Gifting Card (1 pt = 50 paise) */}
      {customers.length > 0 && (
        <form
          onSubmit={handleGiftPoints}
          className="rounded-2xl bg-[#141821] border border-[#D4A373]/30 p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#D4A373]/15 border border-[#D4A373]/30 text-[#D4A373] flex items-center justify-center shrink-0">
                <Gift className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white">
                    Send Custom Loyalty Points to Any Customer
                  </h3>
                  <SectionInfoButton
                    title="Send Custom Loyalty Points"
                    description="Select any customer and send them bonus loyalty points anytime. Each point equals ₹0.50 (50 paise), redeemable once they collect ₹50 (100 pts)."
                    theme="dark"
                  />
                </div>
                <p className="text-[11px] text-[#94A3B8]">
                  1 Point = ₹0.50 (50 paise) · Redeemable at checkout once customer has ₹50+
                  (100+ pts)
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-[#94A3B8] mb-1">
                Select Customer *
              </label>
              <CustomSelect
                ariaLabel="Select customer for loyalty points"
                value={giftUid || customers[0]?.uid || ""}
                onChange={(val) => setGiftUid(val)}
                options={customers.map((c) => ({
                  value: c.uid,
                  label: `${c.name} (${c.loyalty_points} pts · ₹${pointsToRupees(c.loyalty_points)})`,
                }))}
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#94A3B8] mb-1">
                Points to Send (₹{pointsToRupees(Number(giftPointsAmount) || 0)} value)
              </label>
              <input
                type="number"
                min={1}
                max={100000}
                required
                value={giftPointsAmount}
                onChange={(e) => setGiftPointsAmount(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#94A3B8] mb-1">
                Reason / Note
              </label>
              <input
                type="text"
                maxLength={80}
                value={giftReason}
                onChange={(e) => setGiftReason(e.target.value)}
                placeholder="e.g. Birthday Gift / VIP Bonus"
                className="w-full min-h-[42px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-xs text-white"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={giftingPoints}
                className="w-full min-h-[42px] rounded-xl bg-[#D4A373] hover:bg-[#C39160] text-[#0B0D11] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Award className="w-4 h-4" />
                {giftingPoints ? "Sending Points..." : "Send Loyalty Points ✨"}
              </button>
            </div>
          </div>

          {giftStatus && (
            <p className="rounded-xl bg-[#10B981]/15 border border-[#10B981]/40 px-3.5 py-2 text-xs text-emerald-200">
              {giftStatus}
            </p>
          )}
          {giftError && (
            <p
              role="alert"
              className="rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 px-3.5 py-2 text-xs text-red-200"
            >
              {giftError}
            </p>
          )}
        </form>
      )}

      {/* Search, Filters & Customer Intelligence Cards */}
      <div className="rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="mono-label text-[#D4A373] flex items-center gap-2">
              CUSTOMER DIRECTORY, VISITS &amp; ORDER HISTORY ({filtered.length})
              <SectionInfoButton
                title="Live Customer Directory & Tracking"
                description="Shows everyone who logged in or created a customer account, whether they are Regular/VIP, what items they order, when they usually visit, and direct WhatsApp offers."
                steps={[
                  "All signed-in and newly registered customers appear here automatically in real time.",
                  "Check their Regularity badge, Last Login/Activity time, Usual Visit Time Slot, Preferred Table, and top ordered items.",
                  "Click History & Details to inspect every past order, or click Send Offer on WhatsApp.",
                ]}
                theme="dark"
              />
            </div>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              See who logged in, whether they are a regular customer, when they visit, what they order, and send WhatsApp offers.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2"
              strokeWidth={1.75}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone, item..."
              className="w-full min-h-[42px] rounded-full bg-[#0B0D11] border border-white/15 pl-10 pr-4 text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
            />
          </div>
        </div>

        {/* Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {(
            [
              { id: "all", label: `All (${customers.length})` },
              { id: "regular", label: `Regulars & VIP (${summary.regularCount})` },
              { id: "logged_in", label: `Logged In · 0 Orders (${summary.loggedInOnlyCount})` },
              {
                id: "with_phone",
                label: `With WhatsApp (${customers.filter((c) => Boolean(c.phone.trim())).length})`,
              },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setFilter(chip.id)}
              className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold shrink-0 cursor-pointer transition ${
                filter === chip.id
                  ? "bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white"
                  : "bg-[#0B0D11] text-[#94A3B8] border border-white/10 hover:text-white"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <UserCheck className="w-8 h-8 text-[#64748B] mx-auto" strokeWidth={1.5} />
            <p className="text-sm font-medium text-white">
              {customers.length === 0
                ? "No customer logins or orders recorded yet."
                : "No customers match the current search/filter."}
            </p>
            <p className="text-xs text-[#94A3B8]">
              Whenever a customer signs up or logs in, their profile, visit time, and order stats appear here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((cust) => {
              const isExpanded = expandedUid === cust.uid;
              const badge = REGULARITY_BADGE[cust.regularity_tier];
              const initials = cust.name
                .split(/\s+/)
                .map((p) => p[0] || "")
                .join("")
                .slice(0, 2)
                .toUpperCase();

              return (
                <div
                  key={cust.uid}
                  className="rounded-2xl bg-[#0B0D11] border border-white/10 p-4 space-y-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {cust.photo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={cust.photo_url}
                          alt={cust.name}
                          className="w-11 h-11 rounded-full object-cover border border-white/15 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-[#141821] border border-white/15 flex items-center justify-center text-xs font-bold text-[#FB923C] shrink-0">
                          {initials || "C"}
                        </div>
                      )}

                      <div className="min-w-0 space-y-1.5 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-bold text-white">{cust.name}</h3>
                          <span
                            className={`mono-label text-[10px] px-2.5 py-0.5 rounded-full ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#D4A373]">
                            <Award className="w-3.5 h-3.5" strokeWidth={1.75} />
                            {cust.loyalty_points} pts (₹{pointsToRupees(cust.loyalty_points)})
                          </span>
                        </div>

                        <p className="text-xs text-[#94A3B8] break-all">
                          {cust.email || "No email"} ·{" "}
                          <span className="font-mono text-[#CBD5E1]">
                            {cust.phone || "No phone saved"}
                          </span>
                        </p>

                        {/* Timing, Visit Pattern & Important Insights */}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#94A3B8] pt-0.5">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-[#FB923C]" />
                            Last active:{" "}
                            <strong className="text-white">
                              {formatIstDateTime(cust.last_active_at)}
                            </strong>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5 text-[#D4A373]" />
                            Visits:{" "}
                            <strong className="text-[#CBD5E1]">
                              {cust.usual_visit_slot}
                            </strong>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="w-3.5 h-3.5 text-[#10B981]" />
                            Joined:{" "}
                            <strong className="text-[#CBD5E1]">
                              {formatIstDateOnly(cust.joined_at)}
                            </strong>
                          </span>
                          {cust.preferred_table && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-[#FB923C]" />
                              Prefers:{" "}
                              <strong className="text-[#CBD5E1]">
                                {cust.preferred_table}
                              </strong>
                            </span>
                          )}
                          {cust.avg_order_value > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <TrendingUp className="w-3.5 h-3.5 text-[#10B981]" />
                              Avg bill:{" "}
                              <strong className="text-[#34D399] font-mono">
                                ₹{cust.avg_order_value}
                              </strong>
                            </span>
                          )}
                        </div>

                        {/* What They Order (Item Breakdown) */}
                        {cust.item_breakdown.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="mono-label text-[10px] text-[#94A3B8] inline-flex items-center gap-1 mr-1">
                              <Coffee className="w-3 h-3 text-[#FB923C]" />
                              ORDERS:
                            </span>
                            {cust.item_breakdown.slice(0, 6).map((item) => (
                              <span
                                key={item.name}
                                className="px-2.5 py-0.5 rounded-full bg-[#141821] border border-white/10 text-[11px] text-[#CBD5E1]"
                              >
                                {item.name}{" "}
                                <span className="font-mono text-[#FB923C] font-semibold">
                                  ×{item.count}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div className="grid grid-cols-3 gap-3 text-center bg-[#141821] rounded-xl px-3.5 py-2 border border-white/[0.08]">
                        <div>
                          <span className="mono-label text-[10px] text-[#94A3B8] block">
                            VISITS
                          </span>
                          <span className="font-mono font-bold text-sm text-white">
                            {cust.visits}
                          </span>
                        </div>
                        <div>
                          <span className="mono-label text-[10px] text-[#94A3B8] block">
                            ORDERS
                          </span>
                          <span className="font-mono font-bold text-sm text-[#FB923C]">
                            {cust.order_count}
                          </span>
                        </div>
                        <div>
                          <span className="mono-label text-[10px] text-[#94A3B8] block">
                            SPENT
                          </span>
                          <span className="font-mono font-bold text-sm text-[#34D399]">
                            ₹{cust.total_spent.toLocaleString("en-IN")}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedUid(isExpanded ? null : cust.uid)
                          }
                          className="min-h-[42px] px-3.5 rounded-full bg-[#141821] border border-white/15 text-xs font-semibold text-[#CBD5E1] flex items-center gap-1.5 cursor-pointer"
                        >
                          <ShoppingBag className="w-3.5 h-3.5 text-[#FB923C]" />
                          History ({cust.orders.length})
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setGiftUid(cust.uid);
                            setGiftStatus("");
                            setGiftError("");
                          }}
                          className="min-h-[42px] px-3.5 rounded-full bg-[#D4A373]/15 border border-[#D4A373]/40 hover:bg-[#D4A373] hover:text-[#0B0D11] text-[#D4A373] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <Gift className="w-3.5 h-3.5" />
                          Send Points
                        </button>

                        <button
                          type="button"
                          onClick={() => openOfferComposer(cust)}
                          className="min-h-[42px] px-4 rounded-full bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                          Send Offer on WhatsApp
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Expanded Order History & Sent Offers */}
                  {isExpanded && (
                    <div className="pt-3 border-t border-white/10 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-[#141821] rounded-xl p-3 border border-white/[0.08]">
                        <div>
                          <span className="mono-label text-[10px] text-[#94A3B8] block">
                            ACCOUNT CREATED / FIRST SEEN
                          </span>
                          <span className="text-white font-medium">
                            {formatIstDateTime(cust.joined_at)}
                          </span>
                        </div>
                        <div>
                          <span className="mono-label text-[10px] text-[#94A3B8] block">
                            LAST LOGIN / ACTIVITY
                          </span>
                          <span className="text-white font-medium">
                            {formatIstDateTime(cust.last_active_at)}
                          </span>
                        </div>
                        <div>
                          <span className="mono-label text-[10px] text-[#94A3B8] block">
                            LAST ORDER PLACED
                          </span>
                          <span className="text-white font-medium">
                            {cust.last_order_at
                              ? formatIstDateTime(cust.last_order_at)
                              : "No orders placed yet"}
                          </span>
                        </div>
                      </div>

                      <div>
                        <p className="mono-label text-[#94A3B8] mb-2 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#FB923C]" />
                          ORDER HISTORY ({cust.orders.length})
                        </p>
                        {cust.orders.length === 0 ? (
                          <p className="text-xs text-[#64748B]">
                            Customer has logged in / registered, but hasn&apos;t placed an order yet.
                          </p>
                        ) : (
                          <div className="space-y-1.5 max-h-60 overflow-y-auto custom-scrollbar pr-1">
                            {cust.orders.map((ord) => (
                              <div
                                key={ord.id}
                                className="rounded-xl bg-[#141821] border border-white/[0.08] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div>
                                  <span className="font-mono font-bold text-white">
                                    #{ord.order_number}
                                  </span>{" "}
                                  <span className="text-[#94A3B8]">
                                    · {ord.table_label} ·{" "}
                                    {formatIstDateTime(ord.placed_at)}
                                  </span>
                                  <p className="text-[#CBD5E1] mt-0.5">
                                    {ord.items_summary || "Items"}
                                  </p>
                                </div>
                                <div className="text-right shrink-0">
                                  <span className="font-mono font-bold text-[#FB923C]">
                                    ₹{ord.total}
                                  </span>
                                  <span className="ml-2 mono-label px-2 py-0.5 rounded bg-[#0B0D11] text-[#94A3B8]">
                                    {ord.status}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {cust.offers.length > 0 && (
                        <div>
                          <p className="mono-label text-[#10B981] mb-1.5 flex items-center gap-1.5">
                            <Tag className="w-3.5 h-3.5" />
                            SENT WHATSAPP OFFERS ({cust.offers.length})
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {cust.offers.slice(0, 5).map((off) => (
                              <span
                                key={off.id}
                                className="rounded-xl bg-[#141821] border border-[#10B981]/30 px-3 py-1.5 text-xs text-[#CBD5E1]"
                              >
                                <strong className="font-mono text-[#34D399]">
                                  {off.code}
                                </strong>{" "}
                                ({off.discount_label}) ·{" "}
                                {formatIstDateOnly(off.created_at)}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* WhatsApp Offer Composer Modal */}
      {offerTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Send WhatsApp offer to ${offerTarget.name}`}
        >
          <form
            onSubmit={handleSendOffer}
            className="w-full max-w-lg rounded-3xl bg-[#141821] border border-white/15 p-6 space-y-4 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="mono-label text-[#34D399]">WHATSAPP DIRECT OFFER</p>
                <h3 className="text-xl font-bold mt-0.5">
                  Send Offer to {offerTarget.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOfferTarget(null)}
                aria-label="Close offer modal"
                className="w-10 h-10 rounded-full bg-[#0B0D11] border border-white/15 flex items-center justify-center text-[#94A3B8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">
                  Customer WhatsApp No.
                </label>
                <input
                  type="tel"
                  value={offerPhone}
                  onChange={(e) => setOfferPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full min-h-[42px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">
                  Discount Label
                </label>
                <input
                  type="text"
                  required
                  value={discountLabel}
                  onChange={(e) => {
                    setDiscountLabel(e.target.value);
                    updateTemplate(offerCode, e.target.value);
                  }}
                  placeholder="15% OFF"
                  className="w-full min-h-[42px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">
                  Offer Code
                </label>
                <input
                  type="text"
                  required
                  value={offerCode}
                  onChange={(e) => {
                    const nextCode = e.target.value.toUpperCase();
                    setOfferCode(nextCode);
                    updateTemplate(nextCode, discountLabel);
                  }}
                  placeholder="VIP15"
                  className="w-full min-h-[42px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm font-mono text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">
                Pre-filled WhatsApp Message
              </label>
              <textarea
                rows={4}
                required
                maxLength={600}
                value={offerMessage}
                onChange={(e) => setOfferMessage(e.target.value)}
                className="w-full rounded-xl bg-[#0B0D11] border border-white/15 p-3 text-sm text-white"
              />
            </div>

            {!offerPhone.trim() && (
              <p className="text-xs text-[#FBBF24]">
                No phone saved for this customer yet — WhatsApp will open contact
                picker with your pre-filled message, or enter a number above for
                direct chat.
              </p>
            )}

            {offerError && (
              <p className="text-xs text-red-200" role="alert">
                {offerError}
              </p>
            )}

            {sentWaUrl && (
              <div className="rounded-xl bg-[#10B981]/15 border border-[#10B981]/35 p-3 flex items-center justify-between gap-2 text-xs">
                <span className="text-emerald-200">Offer logged in Firestore!</span>
                <a
                  href={sentWaUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-white underline inline-flex items-center gap-1"
                >
                  Open WhatsApp Link
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={sending}
                className="flex-1 min-h-[48px] rounded-full bg-[#10B981] hover:bg-[#059669] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <MessageCircle className="w-4 h-4" strokeWidth={2} />
                {sending ? "Opening WhatsApp..." : "Send Offer on WhatsApp"}
              </button>
              <button
                type="button"
                onClick={() => setOfferTarget(null)}
                className="min-h-[48px] px-5 rounded-full bg-[#0B0D11] border border-white/15 text-xs font-semibold text-[#CBD5E1] cursor-pointer"
              >
                Close
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
