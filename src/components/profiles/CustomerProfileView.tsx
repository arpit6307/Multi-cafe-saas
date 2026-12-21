"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Award,
  CheckCircle2,
  Clock,
  FileText,
  LayoutGrid,
  LogOut,
  Mail,
  Star,
  Tag,
  User,
} from "lucide-react";
import { AppSideShell } from "@/components/ui/AppSideShell";
import { GstInvoicePreviewModal } from "@/components/ui/GstInvoiceCard";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import { updateProfile } from "firebase/auth";
import { collection, doc, onSnapshot, query, setDoc, where } from "firebase/firestore";
import {
  formatFirebaseAuthError,
  getAuthHeaders,
  getFirebaseAuth,
  getFirebaseDb,
  onAuthStateChanged,
  performInstantSignOut,
  sendPasswordResetEmail,
  signOut,
} from "@/lib/firebase-client";
import type {
  CafeConfig,
  CustomerOffer,
  CustomerProfile,
  LoyaltyAccount,
  Order,
  Review,
} from "@/lib/types";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { LOYALTY_MIN_REDEEM_POINTS, pointsToRupees } from "@/lib/pricing";

export function CustomerProfileView() {
  const router = useRouter();
  const [authReady, setAuthReady] = useState(false);
  const [uid, setUid] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");

  const [customerDoc, setCustomerDoc] = useState<CustomerProfile | null>(null);
  const [cafes, setCafes] = useState<CafeConfig[]>([]);
  const [loyalty, setLoyalty] = useState<LoyaltyAccount | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [offers, setOffers] = useState<CustomerOffer[]>([]);

  const [saving, setSaving] = useState(false);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user || user.isAnonymous) {
        if (user?.isAnonymous) await signOut(auth);
        setAuthReady(true);
        router.replace("/login?next=/customer/profile");
        return;
      }
      setUid(user.uid);
      setEmail(user.email || "");
      setName(user.displayName || user.email?.split("@")[0] || "Customer");
      setPhotoUrl(user.photoURL || "");
      setAuthReady(true);
    });
    return () => unsub();
  }, [router]);

  useEffect(() => {
    if (!uid) return;
    const db = getFirebaseDb();

    getAuthHeaders()
      .then((headers) => fetch("/api/auth/me", { headers }))
      .catch(() => {});

    const unsubCustomer = onSnapshot(
      doc(db, "customers", uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as CustomerProfile;
          setCustomerDoc(data);
          setName(data.name || "");
          setPhone(data.phone || "");
        }
      },
      () => {}
    );

    const unsubLoyalty = onSnapshot(
      query(collection(db, "loyalty_accounts"), where("guest_uid", "==", uid)),
      (snap) => {
        if (!snap.empty) {
          const accounts = snap.docs.map((d) => d.data() as LoyaltyAccount);
          // Deduplicate scoped ({cafeId}_{uid}) + legacy ({uid}) docs per cafe
          const byCafe = new Map<string, LoyaltyAccount>();
          for (const acc of accounts) {
            const cId = acc.cafe_id || DEFAULT_CAFE_ID;
            const prev = byCafe.get(cId);
            if (!prev || (acc.points || 0) >= (prev.points || 0)) {
              byCafe.set(cId, acc);
            }
          }
          const uniqueCafeAccounts = Array.from(byCafe.values());
          const totalPoints = uniqueCafeAccounts.reduce(
            (s, a) => s + (a.points || 0),
            0
          );
          const totalVisits = uniqueCafeAccounts.reduce(
            (s, a) => Math.max(s, a.visits || 0),
            0
          );
          setLoyalty({
            ...uniqueCafeAccounts[0],
            points: totalPoints,
            visits: totalVisits,
          });
        }
      },
      () => {}
    );

    const unsubOrders = onSnapshot(
      query(collection(db, "orders"), where("guest_uid", "==", uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Order, "id">),
        }));
        list.sort((a, b) => b.order_number - a.order_number);
        setOrders(list);
      },
      () => {}
    );

    const unsubReviews = onSnapshot(
      query(collection(db, "reviews"), where("guest_uid", "==", uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Review, "id">),
        }));
        list.sort((a, b) => b.created_at.localeCompare(a.created_at));
        setReviews(list);
      },
      () => {}
    );

    const unsubOffers = onSnapshot(
      query(collection(db, "customer_offers"), where("customer_uid", "==", uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CustomerOffer, "id">),
        }));
        list.sort((a, b) => b.created_at.localeCompare(a.created_at));
        setOffers(list);
      },
      () => {}
    );

    const unsubCafes = onSnapshot(
      collection(db, "cafes"),
      (snap) => {
        setCafes(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CafeConfig, "id">),
          }))
        );
      },
      () => {}
    );

    return () => {
      unsubCafes();
      unsubCustomer();
      unsubLoyalty();
      unsubOrders();
      unsubReviews();
      unsubOffers();
    };
  }, [uid]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!uid || !name.trim()) return;
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const auth = getFirebaseAuth();
      if (auth.currentUser) {
        await updateProfile(auth.currentUser, { displayName: name.trim() });
      }

      const nowIso = new Date().toISOString();
      const db = getFirebaseDb();

    getAuthHeaders()
      .then((headers) => fetch("/api/auth/me", { headers }))
      .catch(() => {});
      const totalOrders = customerDoc?.total_orders ?? orders.length;
      const totalSpent =
        customerDoc?.total_spent ??
        orders
          .filter((o) => o.status !== "cancelled")
          .reduce((s, o) => s + o.total, 0);

      const payload: CustomerProfile = {
        id: uid,
        uid,
        name: name.trim().slice(0, 80),
        email: (email || customerDoc?.email || "").slice(0, 120),
        phone: phone.trim().slice(0, 24),
        photo_url: (photoUrl || customerDoc?.photo_url || "").slice(0, 500),
        visits: customerDoc?.visits ?? (orders.length > 0 ? 1 : 0),
        total_orders: totalOrders,
        total_spent: totalSpent,
        loyalty_points: loyalty?.points ?? customerDoc?.loyalty_points ?? 0,
        favorite_items: customerDoc?.favorite_items ?? [],
        notes: customerDoc?.notes ?? "",
        tags: customerDoc?.tags ?? [],
        last_order_at: customerDoc?.last_order_at ?? orders[0]?.placed_at ?? null,
        created_at: customerDoc?.created_at ?? nowIso,
        updated_at: nowIso,
      };

      await setDoc(doc(db, "customers", uid), payload);
      setStatusMsg("Customer profile saved to Firestore.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save profile");
    } finally {
      setSaving(false);
    }
  }

  async function sendReset() {
    if (!email) return;
    setStatusMsg("");
    setErrorMsg("");
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), email);
      setStatusMsg(`Password reset email sent to ${email}.`);
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    }
  }

  async function handleSignOut() {
    await performInstantSignOut("/login");
  }

  if (!authReady || !uid) {
    return (
      <div className="min-h-dvh guest-surface flex items-center justify-center p-6 text-sm text-[#64748B]">
        Loading customer profile...
      </div>
    );
  }

  const totalSpent = orders
    .filter((o) => o.status !== "cancelled")
    .reduce((s, o) => s + o.total, 0);

  const activeCafe =
    cafes.find((c) => c.id === (orders[0]?.cafe_id || DEFAULT_CAFE_ID)) ??
    cafes[0] ??
    null;

  return (
    <AppSideShell
      theme="crema"
      brandName={activeCafe?.name || name || "Customer"}
      brandLogoUrl={activeCafe?.logo_url}
      subtitle="CUSTOMER PROFILE"
      brandHref="/customer"
      footerMeta={
        activeCafe
          ? {
              tagline: activeCafe.tagline,
              contactEmail: activeCafe.contact_email,
              contactPhone: activeCafe.contact_phone,
              location: activeCafe.location,
              openingHours: activeCafe.opening_hours,
            }
          : undefined
      }
      showFooter
      sections={[
        {
          heading: "Guest Experience",
          items: [
            {
              id: "customer-portal",
              label: "Tables & Orders",
              icon: LayoutGrid,
              href: "/customer",
            },
            {
              id: "customer-profile",
              label: "My Profile & Offers",
              icon: User,
              href: "/customer/profile",
              active: true,
              badge:
                (loyalty?.points ?? customerDoc?.loyalty_points ?? 0) > 0
                  ? `${loyalty?.points ?? customerDoc?.loyalty_points ?? 0} pts`
                  : undefined,
            },
          ],
        },
      ]}
      topRightSlot={
        <div className="flex items-center gap-2">
          <Link
            href="/customer"
            className="btn-modern min-h-[38px] px-3.5 rounded-full bg-[#EFECE6] text-xs font-semibold text-[#0F172A] flex items-center gap-1.5"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[#EA580C]" />
            <span className="hidden sm:inline">Tables &amp; Orders</span>
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="min-h-[38px] px-3.5 rounded-full bg-[#0F172A] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.85} />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      }
      sidebarFooterSlot={
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full min-h-[38px] rounded-xl bg-[#0F172A] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" strokeWidth={1.85} />
          Sign Out
        </button>
      }
    >

      <main className="w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 flex-1">
        {statusMsg && (
          <div className="rounded-xl bg-[#10B981]/10 border border-[#10B981]/35 px-4 py-2.5 text-sm text-[#047857] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2} />
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/35 px-4 py-2.5 text-sm text-[#B91C1C]"
          >
            {errorMsg}
          </div>
        )}

        {/* Full-Width Stats Summary */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-3xl bg-white border border-slate-900/10 p-5 shadow-sm space-y-1.5">
            <p className="mono-label text-[#64748B]">LOYALTY POINTS</p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#EA580C] tabular-nums flex items-center gap-1.5">
              <Award className="w-5 h-5" strokeWidth={1.75} />
              {loyalty?.points ?? customerDoc?.loyalty_points ?? 0}
            </p>
            <p className="text-xs text-[#64748B]">
              Worth ₹
              {pointsToRupees(loyalty?.points ?? customerDoc?.loyalty_points ?? 0)} ·{" "}
              {(loyalty?.points ?? customerDoc?.loyalty_points ?? 0) >=
              LOYALTY_MIN_REDEEM_POINTS
                ? "Ready to redeem!"
                : "Redeem at ₹50"}
            </p>
            <div className="h-1.5 w-full rounded-full bg-[#EFECE6] overflow-hidden pt-0">
              <div
                className="h-full rounded-full bg-[#EA580C] transition-all"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      ((loyalty?.points ?? customerDoc?.loyalty_points ?? 0) /
                        LOYALTY_MIN_REDEEM_POINTS) *
                        100
                    )
                  )}%`,
                }}
              />
            </div>
          </div>
          <div className="rounded-3xl bg-white border border-slate-900/10 p-5 shadow-sm">
            <p className="mono-label text-[#64748B]">TOTAL ORDERS</p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] mt-1 tabular-nums">
              {orders.length}
            </p>
            <p className="text-xs text-[#64748B] mt-1">Across all visits</p>
          </div>
          <div className="rounded-3xl bg-white border border-slate-900/10 p-5 shadow-sm">
            <p className="mono-label text-[#64748B]">TOTAL SPENT</p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] mt-1 tabular-nums">
              ₹{totalSpent.toLocaleString("en-IN")}
            </p>
            <p className="text-xs text-[#64748B] mt-1">Incl. GST &amp; add-ons</p>
          </div>
          <div className="rounded-3xl bg-white border border-slate-900/10 p-5 shadow-sm">
            <p className="mono-label text-[#64748B]">REVIEWS</p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] mt-1 tabular-nums">
              {reviews.length}
            </p>
            <p className="text-xs text-[#64748B] mt-1">Verified cafe feedback</p>
          </div>
        </section>

        {/* Full-Width 2-Column Stage */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Column: Your Details + Offers + Reviews */}
          <div className="xl:col-span-5 space-y-5">
            <form
              onSubmit={saveProfile}
              className="rounded-3xl bg-white border border-slate-900/10 p-5 sm:p-6 space-y-4 shadow-sm"
            >
              <h2 className="text-lg font-bold text-[#0F172A] flex items-center gap-2">
                <User className="w-5 h-5 text-[#EA580C]" strokeWidth={1.75} />
                Your Details
                <SectionInfoButton
                  title="Customer Profile & Rewards"
                  description="Manage your contact details and view your live loyalty points, cafe offers, and order history."
                  steps={[
                    "Save your Full Name and WhatsApp Phone Number so the cafe can send digital receipts and exclusive offers.",
                    "Review your active discount codes under My Offers and revisit any past order on the right.",
                  ]}
                  theme="crema"
                />
              </h2>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#64748B] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-[#F8F7F4] border border-slate-900/15 px-3.5 text-sm text-[#0F172A]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#64748B] mb-1">
                      Email
                    </label>
                    <input
                      type="email"
                      disabled
                      value={email}
                      className="w-full min-h-[44px] rounded-xl bg-[#EFECE6] border border-slate-900/10 px-3.5 text-sm text-[#64748B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#64748B] mb-1">
                      Phone / WhatsApp
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Phone number"
                      className="w-full min-h-[44px] rounded-xl bg-[#F8F7F4] border border-slate-900/15 px-3.5 text-sm text-[#0F172A]"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-modern min-h-[44px] px-6 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Profile"}
                </button>
                {email && (
                  <button
                    type="button"
                    onClick={sendReset}
                    className="min-h-[44px] px-4 rounded-full bg-[#EFECE6] text-xs font-semibold text-[#0F172A] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Mail className="w-4 h-4" strokeWidth={1.75} />
                    Send Password Reset Email
                  </button>
                )}
              </div>
            </form>

            <section className="rounded-3xl bg-white border border-slate-900/10 p-5 sm:p-6 space-y-3 shadow-sm">
              <p className="mono-label text-[#64748B] flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-[#EA580C]" strokeWidth={1.75} />
                MY OFFERS ({offers.length})
              </p>
              {offers.length === 0 ? (
                <p className="text-sm text-[#64748B]">No active cafe offers right now.</p>
              ) : (
                <div className="space-y-2.5">
                  {offers.map((offer) => (
                    <div
                      key={offer.id}
                      className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-3.5 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-[#EA580C]">
                          {offer.code}
                        </span>
                        <span className="text-xs font-semibold text-[#10B981]">
                          {offer.discount_label}
                        </span>
                      </div>
                      <p className="text-xs text-[#0F172A]">{offer.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-3xl bg-white border border-slate-900/10 p-5 sm:p-6 space-y-3 shadow-sm">
              <p className="mono-label text-[#64748B] flex items-center gap-1.5">
                <Star className="w-3.5 h-3.5 text-[#EA580C]" strokeWidth={1.75} />
                MY REVIEWS ({reviews.length})
              </p>
              {reviews.length === 0 ? (
                <p className="text-sm text-[#64748B]">No reviews submitted yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {reviews.slice(0, 5).map((rev) => (
                    <div
                      key={rev.id}
                      className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-3.5 space-y-1"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#0F172A]">
                          Order #{rev.order_number} · {rev.table_label}
                        </span>
                        <span className="font-bold text-[#EA580C] flex items-center gap-1">
                          {rev.stars}
                          <Star className="w-3.5 h-3.5 fill-[#EA580C]" />
                        </span>
                      </div>
                      <p className="text-xs text-[#64748B]">
                        {rev.comment || "No comment"}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Order History & GST Receipts */}
          <section className="xl:col-span-7 rounded-3xl bg-white border border-slate-900/10 p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="mono-label text-[#64748B] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#EA580C]" strokeWidth={1.75} />
                ORDER HISTORY &amp; GST BILLS ({orders.length})
              </p>
            </div>
            {orders.length === 0 ? (
              <p className="text-sm text-[#64748B] py-4">No orders placed yet.</p>
            ) : (
              <div className="space-y-3 max-h-[75vh] overflow-y-auto custom-scrollbar-crema pr-1">
                {orders.slice(0, 20).map((ord) => {
                  const isPaid = ord.status === "paid";
                  const targetUrl = isPaid
                    ? `/t/${ord.qr_token}?tab=bill`
                    : `/t/${ord.qr_token}?tab=track`;

                  return (
                    <div
                      key={ord.id}
                      className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 hover:border-[#EA580C] p-4 flex flex-wrap items-center justify-between gap-3 transition"
                    >
                      <Link href={targetUrl} className="flex-1 min-w-[200px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-sm text-[#0F172A]">
                            Order #{ord.order_number} · {ord.table_label}
                          </p>
                          {ord.cafe_name ? (
                            <span className="text-[11px] font-semibold text-[#EA580C]">
                              ({ord.cafe_name})
                            </span>
                          ) : null}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              isPaid
                                ? "bg-[#10B981]/15 text-[#059669]"
                                : "bg-[#F59E0B]/15 text-[#B45309]"
                            }`}
                          >
                            {ord.status}
                          </span>
                        </div>
                        <p className="text-xs text-[#64748B] mt-1">
                          {ord.items
                            .filter((i) => i.status !== "cancelled")
                            .map((i) => `${i.name} ×${i.qty}`)
                            .join(" · ")}
                        </p>
                        <p className="text-[11px] text-[#64748B]/80 mt-0.5">
                          {new Date(ord.placed_at).toLocaleString("en-IN", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </p>
                      </Link>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setInvoiceOrder(ord)}
                          className="min-h-[38px] px-3.5 rounded-full bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#FB923C]" />
                          GST PDF
                        </button>
                        <div className="text-right">
                          <p className="font-extrabold text-base text-[#EA580C] tabular-nums">
                            ₹{ord.total}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>

      {invoiceOrder && (
        <GstInvoicePreviewModal
          open={Boolean(invoiceOrder)}
          onClose={() => setInvoiceOrder(null)}
          order={invoiceOrder}
          cafe={
            cafes.find((c) => c.id === (invoiceOrder.cafe_id || DEFAULT_CAFE_ID)) ??
            activeCafe ?? {
              id: invoiceOrder.cafe_id || DEFAULT_CAFE_ID,
              name: invoiceOrder.cafe_name || "Smart Cafe",
              tagline: "Specialty Coffee & Fresh Kitchen",
              logo_url: "/icon.svg",
              gstin: "",
              gst_rate_pct: 5,
              upi_vpa: "",
              upi_name: invoiceOrder.cafe_name || "Smart Cafe",
              wifi_name: "",
              wifi_pass: "",
              instagram_handle: "",
              happy_hour_enabled: false,
              happy_hour_discount_pct: 0,
              happy_hour_start: "16:00",
              happy_hour_end: "18:00",
              updated_at: invoiceOrder.placed_at,
            }
          }
        />
      )}
    </AppSideShell>
  );
}
