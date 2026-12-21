"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  Camera,
  CheckCircle2,
  Clock,
  Coffee,
  Globe,
  LayoutGrid,
  Leaf,
  LogIn,
  LogOut,
  Minus,
  Plus,
  QrCode,
  Receipt,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  User,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { computeTableAvailability } from "@/lib/cafe-security";
import {
  getAuthHeaders,
  getFirebaseAuth,
  getFirebaseDb,
  onAuthStateChanged,
  performInstantSignOut,
  signOut,
} from "@/lib/firebase-client";
import { getGuestCopy } from "@/lib/i18n";
import { computeItemUnitPrice, isHappyHourActive, pointsToRupees } from "@/lib/pricing";
import type {
  CafeConfig,
  CafeTable,
  LanguageMode,
  LoyaltyAccount,
  MenuCategory,
  MenuItem,
  Order,
} from "@/lib/types";
import { AppSideShell } from "@/components/ui/AppSideShell";
import { CafeIllustration } from "@/components/ui/CafeIllustration";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import { VegIndicator } from "@/components/ui/VegIndicator";
import { ItemDetailSheet, type CartDraftItem } from "./ItemDetailSheet";
import { CafePresenceVerifyCard } from "./CafePresenceVerifyCard";
import { QrScannerModal } from "./QrScannerModal";

export function CustomerPortal() {
  const router = useRouter();
  const [authReady, setAuthReady] = useState(false);
  const [uid, setUid] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");

  const [cafes, setCafes] = useState<CafeConfig[]>([]);
  const [selectedCafeId, setSelectedCafeId] = useState<string>("");
  const [allTables, setAllTables] = useState<CafeTable[]>([]);
  const [allCategories, setAllCategories] = useState<MenuCategory[]>([]);
  const [allMenuItems, setAllMenuItems] = useState<MenuItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loyaltyPoints, setLoyaltyPoints] = useState(0);

  // Seamless 1-page ordering controls
  const [selectedTableId, setSelectedTableId] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanNotice, setScanNotice] = useState("");
  const [showQrInput, setShowQrInput] = useState(false);
  const [tokenInput, setTokenInput] = useState("");

  const [lang, setLang] = useState<LanguageMode>("hinglish");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [vegOnly, setVegOnly] = useState(false);

  const [detailItem, setDetailItem] = useState<MenuItem | null>(null);
  const [cart, setCart] = useState<CartDraftItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [guestCount, setGuestCount] = useState(2);
  const [orderNote, setOrderNote] = useState("");
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [presenceState, setPresenceState] = useState<{
    antiFakeEnabled: boolean;
    verified: boolean;
    hasGeoFence: boolean;
    geoRadiusM: number;
    method: string | null;
  }>({
    antiFakeEnabled: false,
    verified: true,
    hasGeoFence: false,
    geoRadiusM: 150,
    method: null,
  });

  useEffect(() => {
    const id = window.setTimeout(() => setNowMs(Date.now()), 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      window.clearTimeout(id);
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user || user.isAnonymous) {
        if (user?.isAnonymous) await signOut(auth);
        setUid("");
        setDisplayName("");
        setEmail("");
        setAuthReady(true);
        return;
      }
      setUid(user.uid);
      setDisplayName(user.displayName || user.email?.split("@")[0] || "Customer");
      setEmail(user.email || "");
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!uid) return;
    const db = getFirebaseDb();

    const unsubCafes = onSnapshot(collection(db, "cafes"), (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CafeConfig, "id">) }))
        .filter((c) => c.subscription_status !== "suspended" && c.subscription_status !== "expired");
      setCafes(list);
      setSelectedCafeId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list.find((c) => c.id === DEFAULT_CAFE_ID)?.id || list[0]?.id || DEFAULT_CAFE_ID;
      });
    });

    const unsubTables = onSnapshot(collection(db, "tables"), (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CafeTable, "id">) }))
        .filter((t) => t.is_active);
      list.sort((a, b) => (a.number ?? 99) - (b.number ?? 99));
      setAllTables(list);
    });

    const unsubCategories = onSnapshot(collection(db, "menu_categories"), (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MenuCategory, "id">),
      }));
      list.sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
      setAllCategories(list);
    });

    const unsubItems = onSnapshot(collection(db, "menu_items"), (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MenuItem, "id">),
      }));
      list.sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
      setAllMenuItems(list);
    });

    const unsubOrders = onSnapshot(
      query(collection(db, "orders"), where("guest_uid", "==", uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Order, "id">),
        }));
        list.sort((a, b) => b.order_number - a.order_number);
        setOrders(list);
      }
    );

    return () => {
      unsubCafes();
      unsubTables();
      unsubCategories();
      unsubItems();
      unsubOrders();
    };
  }, [uid]);

  const activeCafeId = selectedCafeId || cafes[0]?.id || DEFAULT_CAFE_ID;

  // Track customer visit inside the currently selected cafe + listen to cafe-scoped loyalty points
  useEffect(() => {
    if (!uid || !activeCafeId) return;
    const db = getFirebaseDb();

    getAuthHeaders()
      .then((headers) =>
        fetch(`/api/auth/me?cafeId=${encodeURIComponent(activeCafeId)}`, {
          method: "POST",
          headers,
          body: JSON.stringify({ cafe_id: activeCafeId }),
        })
      )
      .catch(() => {});

    const unsubLoyalty = onSnapshot(
      query(collection(db, "loyalty_accounts"), where("guest_uid", "==", uid)),
      (snap) => {
        const matching = snap.docs
          .map((d) => d.data() as LoyaltyAccount)
          .filter((a) => (a.cafe_id || DEFAULT_CAFE_ID) === activeCafeId);
        const pts = matching.reduce((max, a) => Math.max(max, a.points || 0), 0);
        setLoyaltyPoints(pts);
      },
      () => {}
    );

    return () => {
      unsubLoyalty();
    };
  }, [uid, activeCafeId]);

  const cafe = useMemo(
    () => cafes.find((c) => c.id === activeCafeId) ?? null,
    [cafes, activeCafeId]
  );

  const tables = useMemo(
    () => allTables.filter((t) => (t.cafe_id || DEFAULT_CAFE_ID) === activeCafeId),
    [allTables, activeCafeId]
  );

  const categories = useMemo(
    () => allCategories.filter((c) => (c.cafe_id || DEFAULT_CAFE_ID) === activeCafeId),
    [allCategories, activeCafeId]
  );

  const menuItems = useMemo(
    () => allMenuItems.filter((m) => (m.cafe_id || DEFAULT_CAFE_ID) === activeCafeId),
    [allMenuItems, activeCafeId]
  );

  const effectiveCafe: CafeConfig = useMemo(
    () =>
      cafe ?? {
        id: activeCafeId,
        name: "Smart Cafe",
        tagline: "Live QR Table Ordering · Bar & Kitchen",
        logo_url: "/icon.svg",
        gstin: "",
        gst_rate_pct: 5,
        wifi_name: "",
        wifi_pass: "",
        instagram_handle: "",
        upi_vpa: "",
        upi_name: "Smart Cafe",
        happy_hour_enabled: false,
        happy_hour_discount_pct: 0,
        happy_hour_start: "15:00",
        happy_hour_end: "18:00",
        updated_at: "",
      },
    [cafe, activeCafeId]
  );

  const copy = getGuestCopy(lang);
  const nowDate = useMemo(
    () => (nowMs !== null ? new Date(nowMs) : null),
    [nowMs]
  );
  const happyHour = useMemo(
    () => (nowDate ? isHappyHourActive(effectiveCafe, nowDate) : false),
    [effectiveCafe, nowDate]
  );

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== "paid" && o.status !== "cancelled"),
    [orders]
  );

  const activeCustomerOrder = useMemo(
    () =>
      activeOrders.find(
        (o) => (o.cafe_id || DEFAULT_CAFE_ID) === activeCafeId
      ) ??
      activeOrders[0] ??
      null,
    [activeOrders, activeCafeId]
  );

  const effectiveNowMs = nowMs ?? 0;

  // Resolve selected table automatically without redundant effects:
  // explicit selection -> active order's table -> first available dine-in / takeaway table
  const selectedTable = useMemo(() => {
    if (tables.length === 0) return null;
    if (selectedTableId) {
      const match = tables.find((t) => t.id === selectedTableId);
      if (match) return match;
    }
    if (activeCustomerOrder) {
      const fromOrder = tables.find((t) => t.id === activeCustomerOrder.table_id);
      if (fromOrder) return fromOrder;
    }
    const firstOpenDineIn = tables.find(
      (t) =>
        !t.is_takeaway &&
        computeTableAvailability(t, uid, effectiveNowMs).selectable
    );
    return firstOpenDineIn ?? tables.find((t) => !t.is_takeaway) ?? tables[0];
  }, [tables, selectedTableId, activeCustomerOrder, uid, effectiveNowMs]);

  const selectedTableAvail = useMemo(
    () =>
      selectedTable
        ? computeTableAvailability(selectedTable, uid, effectiveNowMs)
        : null,
    [selectedTable, uid, effectiveNowMs]
  );

  const selectedTableIdResolved = selectedTable?.id ?? "";

  useEffect(() => {
    if (!uid || !activeCafeId || !selectedTableIdResolved) return;
    let active = true;
    getAuthHeaders()
      .then((headers) =>
        fetch(
          `/api/orders/verify-presence?cafeId=${encodeURIComponent(
            activeCafeId
          )}&tableId=${encodeURIComponent(selectedTableIdResolved)}`,
          { headers }
        )
      )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setPresenceState({
          antiFakeEnabled: Boolean(data.anti_fake_order_enabled),
          verified: Boolean(data.verified),
          hasGeoFence: Boolean(data.has_geo_fence),
          geoRadiusM: Number(data.geo_radius_m) || 150,
          method: data.method ?? null,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [uid, activeCafeId, selectedTableIdResolved]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCategory !== "all" && item.category_id !== selectedCategory) {
        return false;
      }
      if (vegOnly && !item.is_veg) return false;
      if (q) {
        const text = `${item.name} ${item.name_hi} ${item.desc} ${item.desc_hi}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [menuItems, selectedCategory, vegOnly, searchQuery]);

  function addToCart(draft: CartDraftItem) {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.cartKey === draft.cartKey);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + draft.qty };
        return next;
      }
      return [...prev, draft];
    });
  }

  function quickAddItem(item: MenuItem) {
    if (!item.is_available) return;
    const defaultIds = (item.options ?? [])
      .filter((o) => o.is_default)
      .map((o) => o.id);
    const pricing = computeItemUnitPrice(
      item,
      defaultIds,
      effectiveCafe,
      nowDate ?? new Date()
    );
    addToCart({
      cartKey: `${item.id}::${[...defaultIds].sort().join(",")}::false::`,
      item,
      qty: 1,
      selectedOptionIds: defaultIds,
      includeDeal: false,
      note: "",
      unitPrice: pricing.unitPrice,
      dealPrice: 0,
    });
  }

  function updateItemQtyInCart(itemId: string, delta: number) {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.item.id === itemId);
      if (idx < 0) return prev;
      const nextQty = prev[idx].qty + delta;
      if (nextQty <= 0) {
        return prev.filter((_, i) => i !== idx);
      }
      const next = [...prev];
      next[idx] = { ...next[idx], qty: nextQty };
      return next;
    });
  }

  function getItemTotalQtyInCart(itemId: string) {
    return cart
      .filter((c) => c.item.id === itemId)
      .reduce((sum, c) => sum + c.qty, 0);
  }

  const cartItemCount = cart.reduce(
    (sum, c) => sum + c.qty * (c.includeDeal ? 2 : 1),
    0
  );
  const cartSubtotal = cart.reduce(
    (sum, c) => sum + (c.unitPrice + c.dealPrice) * c.qty,
    0
  );
  const estimatedGst = Math.round(
    (cartSubtotal * (effectiveCafe.gst_rate_pct || 5)) / 100
  );
  const estimatedTotal = cartSubtotal + estimatedGst;

  async function placeOrder() {
    if (cart.length === 0 || placingOrder) return;
    if (!selectedTable) {
      setOrderError("Please select your table first.");
      return;
    }
    if (selectedTableAvail && !selectedTableAvail.selectable) {
      setOrderError(
        selectedTableAvail.state === "clearing"
          ? `${selectedTable.label} is clearing after the previous guest. Available in ${selectedTableAvail.cooldownSec}s.`
          : `${selectedTable.label} is currently busy with another guest. Please select an available table.`
      );
      return;
    }
    if (
      presenceState.antiFakeEnabled &&
      presenceState.hasGeoFence &&
      !presenceState.verified
    ) {
      setOrderError(
        `Please verify your GPS location inside ${effectiveCafe.name} (${presenceState.geoRadiusM}m) before placing your order.`
      );
      return;
    }

    setOrderError("");
    setPlacingOrder(true);
    try {
      const headers = await getAuthHeaders();
      const idemKey = `cp_${selectedTable.qr_token}_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      const res = await fetch("/api/orders", {
        method: "POST",
        headers,
        body: JSON.stringify({
          table_token: selectedTable.qr_token,
          idem_key: idemKey,
          guest_name: displayName,
          guest_count: selectedTable.is_takeaway ? 1 : guestCount,
          note: orderNote,
          items: cart.map((c) => ({
            item_id: c.item.id,
            qty: c.qty,
            selected_option_ids: c.selectedOptionIds,
            include_deal: c.includeDeal,
            note: c.note,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.code === "PRESENCE_REQUIRED") {
          setPresenceState((prev) => ({ ...prev, verified: false }));
        }
        throw new Error(data.error || "Could not place order");
      }

      setCart([]);
      setOrderNote("");
      setCartOpen(false);
      router.push(`/t/${encodeURIComponent(selectedTable.qr_token)}?tab=track`);
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : "Order failed");
    } finally {
      setPlacingOrder(false);
    }
  }

  function handleSwitchCafe(nextCafeId: string) {
    if (nextCafeId === activeCafeId) return;
    setSelectedCafeId(nextCafeId);
    setSelectedTableId("");
    setSelectedCategory("all");
    setCart([]);
    setScanNotice("");
    setOrderError("");
  }

  function handleQrDetected(token: string) {
    setScannerOpen(false);
    const matched = allTables.find(
      (t) => t.qr_token.toLowerCase() === token.toLowerCase()
    );
    if (matched) {
      const targetCafeId = matched.cafe_id || DEFAULT_CAFE_ID;
      const targetCafeName =
        cafes.find((c) => c.id === targetCafeId)?.name || "Cafe";
      if (targetCafeId !== activeCafeId) {
        setSelectedCafeId(targetCafeId);
        setCart([]);
      }
      setSelectedTableId(matched.id);
      setScanNotice(
        `${targetCafeName} · ${matched.label} selected from QR scan — add items to order!`
      );
      setOrderError("");
    } else {
      router.push(`/t/${encodeURIComponent(token)}`);
    }
  }

  function openTableToken(e: React.FormEvent) {
    e.preventDefault();
    const clean = tokenInput.trim().replace(/^.*\/t\//, "");
    if (!clean) return;
    const matched = allTables.find(
      (t) => t.qr_token.toLowerCase() === clean.toLowerCase()
    );
    if (matched) {
      const targetCafeId = matched.cafe_id || DEFAULT_CAFE_ID;
      const targetCafeName =
        cafes.find((c) => c.id === targetCafeId)?.name || "Cafe";
      if (targetCafeId !== activeCafeId) {
        setSelectedCafeId(targetCafeId);
        setCart([]);
      }
      setSelectedTableId(matched.id);
      setShowQrInput(false);
      setTokenInput("");
      setScanNotice(`${targetCafeName} · ${matched.label} selected!`);
    } else {
      router.push(`/t/${encodeURIComponent(clean)}`);
    }
  }

  async function handleSignOut() {
    await performInstantSignOut("/login");
  }

  if (!authReady) {
    return (
      <div className="min-h-dvh guest-surface flex items-center justify-center p-6 text-sm text-[#64748B]">
        <div className="flex items-center gap-2.5">
          <Coffee className="w-5 h-5 text-[#EA580C] animate-pulse" />
          Checking session...
        </div>
      </div>
    );
  }

  if (!uid) {
    return (
      <AppSideShell
        theme="crema"
        brandName="Smart Cafe"
        subtitle="SCAN TABLE QR"
        brandHref="/"
        footerMeta={{
          tagline: "MULTI-CAFE QR TABLE ORDERING",
          location: "Scan any cafe table QR to start ordering",
          openingHours: "Instant Table Menu · Live Kitchen Sync",
        }}
        showFooter
        sections={[
          {
            heading: "Guest Access",
            items: [
              {
                id: "scan-qr",
                label: "Scan Table QR",
                icon: QrCode,
                active: true,
                onClick: () => setScannerOpen(true),
              },
              {
                id: "guest-login",
                label: "Sign In / Register",
                icon: LogIn,
                href: "/login?next=/customer",
                accent: true,
              },
            ],
          },
        ]}
        topRightSlot={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="btn-modern min-h-[38px] px-3.5 rounded-full bg-[#EFECE6] border border-slate-900/10 text-xs font-semibold text-[#0F172A] flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-[#EA580C]" />
              Scan QR
            </button>
            <Link
              href="/login?next=/customer"
              className="btn-modern min-h-[38px] px-4 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In
            </Link>
          </div>
        }
      >
        <div className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 flex items-center">
          <div className="w-full rounded-3xl bg-white border border-slate-900/10 p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#10B981]/10 border border-[#10B981]/25 px-3 py-1 text-xs font-semibold text-[#059669]">
                  <QrCode className="w-3.5 h-3.5" />
                  No Login Needed to Scan &amp; Browse
                </span>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
                  Scan Your Table QR Code to Start Ordering
                </h1>
                <p className="text-sm text-[#64748B] leading-relaxed">
                  Scan the QR code placed on your cafe table to view that cafe&apos;s live
                  menu, choose your table options, and customize items. You will only be asked to
                  sign in when you place your order.
                </p>
              </div>
              <SectionInfoButton
                title="Customer QR Ordering"
                description="Multi-cafe privacy: each cafe's menu & tables stay hidden until you scan that cafe's table QR or sign in."
                steps={[
                  "Tap Scan Table QR with Camera or paste a Table QR token.",
                  "Browse the cafe's menu, pick customizations, and add items to your cart.",
                  "Tap Sign In to Place Order — your cart stays saved automatically.",
                ]}
                theme="crema"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="btn-modern min-h-[54px] px-5 rounded-2xl bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-[#EA580C]/25"
              >
                <Camera className="w-5 h-5" />
                Open Camera QR Scanner
              </button>
              <Link
                href="/login?next=/customer"
                className="min-h-[54px] px-5 rounded-2xl bg-[#F8F7F4] border border-slate-900/15 hover:border-[#EA580C] text-[#0F172A] font-semibold text-sm flex items-center justify-center gap-2 transition"
              >
                <LogIn className="w-4 h-4 text-[#EA580C]" />
                Sign In to Account
              </Link>
            </div>

            <form
              onSubmit={openTableToken}
              className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-4 space-y-2.5"
            >
              <label className="mono-label text-[10px] text-[#64748B] block">
                OR ENTER TABLE QR TOKEN / LINK
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Paste table token (e.g. t1_abc123) or /t/... URL"
                  className="flex-1 min-h-[44px] rounded-xl bg-white border border-slate-900/15 px-3.5 text-sm font-mono text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                />
                <button
                  type="submit"
                  disabled={!tokenInput.trim()}
                  className="min-h-[44px] px-5 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  Open Table Menu
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          </div>
        </div>

        {scannerOpen && (
          <QrScannerModal
            onClose={() => setScannerOpen(false)}
            onDetected={handleQrDetected}
          />
        )}
      </AppSideShell>
    );
  }

  const tableOptions = tables.map((t) => {
    const avail = computeTableAvailability(t, uid, effectiveNowMs);
    return {
      value: t.id,
      label: t.label,
      badge: t.is_takeaway
        ? "COUNTER"
        : avail.state === "available"
        ? `AVAILABLE · ${t.seats}s`
        : avail.badge,
    };
  });

  const renderCartBody = (isModal: boolean) => (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-[#0F172A]">Your Order</h2>
            {cartItemCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#EA580C]/15 text-[#EA580C] text-xs font-bold tabular-nums">
                {cartItemCount} item{cartItemCount > 1 ? "s" : ""}
              </span>
            )}
            <SectionInfoButton
              title="Order Cart & Instant Placement"
              description="Confirm your table, check quantities, and send your order directly to Bar & Kitchen."
              steps={[
                "Verify or switch your selected table using the dropdown.",
                "Add an optional note for less sugar, extra hot, or allergies.",
                "Tap Place Order — it confirms automatically and opens live tracking.",
              ]}
              theme="crema"
            />
          </div>
          <p className="text-xs text-[#64748B]">
            Ready in minutes · Auto-confirmed straight to Kitchen
          </p>
        </div>
        {isModal && (
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            aria-label="Close cart"
            className="w-10 h-10 rounded-full bg-[#EFECE6] flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        )}
      </div>

      {/* Selected Table Picker inside Cart */}
      <div className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="mono-label text-[#64748B]">DINING AT</span>
          {selectedTable && (
            <Link
              href={`/t/${selectedTable.qr_token}?tab=track`}
              className="text-[11px] font-semibold text-[#EA580C] hover:underline"
            >
              Table Tracker →
            </Link>
          )}
        </div>
        <CustomSelect
          theme="crema"
          size="sm"
          ariaLabel="Select table for order"
          value={selectedTable?.id ?? ""}
          onChange={setSelectedTableId}
          placeholder={tables.length === 0 ? "No active tables yet" : "Select a table..."}
          options={tableOptions}
          disabled={tables.length === 0}
        />
        {!selectedTable?.is_takeaway && selectedTable && (
          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-[#64748B]">Guests at table</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setGuestCount((g) => Math.max(1, g - 1))}
                aria-label="Decrease guest count"
                className="w-7 h-7 rounded-full bg-[#EFECE6] text-[#0F172A] flex items-center justify-center text-xs font-bold cursor-pointer"
              >
                −
              </button>
              <span className="text-xs font-bold w-4 text-center tabular-nums">
                {guestCount}
              </span>
              <button
                type="button"
                onClick={() => setGuestCount((g) => Math.min(12, g + 1))}
                aria-label="Increase guest count"
                className="w-7 h-7 rounded-full bg-[#EFECE6] text-[#0F172A] flex items-center justify-center text-xs font-bold cursor-pointer"
              >
                +
              </button>
            </div>
          </div>
        )}
      </div>

      {cart.length === 0 ? (
        <div className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-6 text-center space-y-2">
          <ShoppingBag className="w-8 h-8 text-[#94A3B8] mx-auto" strokeWidth={1.5} />
          <p className="text-sm font-medium text-[#0F172A]">Your cart is empty</p>
          <p className="text-xs text-[#64748B]">
            Tap <strong>+ Add</strong> on any item from the menu to start ordering.
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-2.5 max-h-[34dvh] overflow-y-auto custom-scrollbar-crema pr-1">
            {cart.map((c) => (
              <div
                key={c.cartKey}
                className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-sm truncate text-[#0F172A]">
                    {lang === "hi" ? c.item.name_hi : c.item.name}
                    {c.includeDeal && c.item.upsell_deal
                      ? ` + ${lang === "hi" ? c.item.upsell_deal.label_hi : c.item.upsell_deal.label}`
                      : ""}
                  </p>
                  <p className="text-[11px] text-[#64748B] truncate">
                    {(c.item.options ?? [])
                      .filter((o) => c.selectedOptionIds.includes(o.id))
                      .map((o) => o.label)
                      .join(" · ") || "Standard"}
                    {c.note ? ` · "${c.note}"` : ""}
                  </p>
                  <p className="text-xs font-bold text-[#EA580C] mt-0.5 tabular-nums">
                    ₹{(c.unitPrice + c.dealPrice) * c.qty}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setCart((prev) =>
                        prev
                          .map((line) =>
                            line.cartKey === c.cartKey
                              ? { ...line, qty: line.qty - 1 }
                              : line
                          )
                          .filter((line) => line.qty > 0)
                      )
                    }
                    aria-label="Decrease quantity"
                    className="w-8 h-8 rounded-full bg-[#EFECE6] text-[#0F172A] flex items-center justify-center font-bold cursor-pointer"
                  >
                    −
                  </button>
                  <span className="w-5 text-center text-xs font-bold tabular-nums">
                    {c.qty}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCart((prev) =>
                        prev.map((line) =>
                          line.cartKey === c.cartKey
                            ? { ...line, qty: line.qty + 1 }
                            : line
                        )
                      )
                    }
                    aria-label="Increase quantity"
                    className="w-8 h-8 rounded-full bg-[#EA580C] text-white flex items-center justify-center font-bold cursor-pointer"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCart((prev) =>
                        prev.filter((line) => line.cartKey !== c.cartKey)
                      )
                    }
                    aria-label="Remove item"
                    className="w-8 h-8 rounded-full text-[#EF4444] hover:bg-[#EF4444]/10 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <input
            type="text"
            value={orderNote}
            onChange={(e) => setOrderNote(e.target.value)}
            placeholder={copy.specialNotePlaceholder}
            className="w-full min-h-[42px] rounded-xl bg-[#F8F7F4] border border-slate-900/10 px-3.5 text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
          />

          <div className="rounded-xl bg-[#F8F7F4] border border-slate-900/10 px-3.5 py-2.5 text-xs space-y-1">
            <div className="flex justify-between text-[#64748B]">
              <span>Items Subtotal</span>
              <span className="tabular-nums font-medium">₹{cartSubtotal}</span>
            </div>
            <div className="flex justify-between text-[#64748B]">
              <span>GST ({effectiveCafe.gst_rate_pct || 5}%)</span>
              <span className="tabular-nums font-medium">₹{estimatedGst}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-[#0F172A] pt-1 border-t border-slate-900/10">
              <span>Total Payable</span>
              <span className="tabular-nums text-[#EA580C]">₹{estimatedTotal}</span>
            </div>
          </div>

          {selectedTable && (
            <CafePresenceVerifyCard
              cafeId={activeCafeId}
              tableId={selectedTable.id}
              cafeName={effectiveCafe.name}
              antiFakeEnabled={presenceState.antiFakeEnabled}
              verified={presenceState.verified}
              hasGeoFence={presenceState.hasGeoFence}
              geoRadiusM={presenceState.geoRadiusM}
              method={presenceState.method}
              onVerified={(method) =>
                setPresenceState((prev) => ({ ...prev, verified: true, method }))
              }
            />
          )}

          {selectedTable && selectedTableAvail && !selectedTableAvail.selectable && (
            <p className="text-xs font-semibold text-[#DC2626] bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-xl px-3 py-2">
              {selectedTableAvail.state === "clearing"
                ? `${selectedTable.label} clearing — available in ${selectedTableAvail.cooldownSec}s`
                : `${selectedTable.label} is currently BUSY. Please choose another available table above.`}
            </p>
          )}

          {orderError && (
            <p className="text-xs text-[#DC2626] bg-[#EF4444]/10 rounded-xl px-3 py-2">
              {orderError}
            </p>
          )}

          <button
            type="button"
            disabled={
              placingOrder ||
              !selectedTable ||
              Boolean(selectedTableAvail && !selectedTableAvail.selectable) ||
              (presenceState.antiFakeEnabled &&
                presenceState.hasGeoFence &&
                !presenceState.verified)
            }
            onClick={placeOrder}
            className="w-full min-h-[50px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] disabled:opacity-55 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-[#EA580C]/25"
          >
            {placingOrder ? (
              "Sending to Bar & Kitchen..."
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" strokeWidth={2} />
                {copy.placeOrder} ({selectedTable?.label || "Select Table"}) · ₹{estimatedTotal}
              </>
            )}
          </button>
        </>
      )}
    </div>
  );

  return (
    <AppSideShell
      theme="crema"
      brandName={effectiveCafe.name}
      brandLogoUrl={effectiveCafe.logo_url}
      subtitle="ORDER FRESH"
      brandHref="/customer"
      footerMeta={{
        tagline: effectiveCafe.tagline,
        contactEmail: effectiveCafe.contact_email,
        contactPhone: effectiveCafe.contact_phone,
        location: effectiveCafe.location,
        openingHours: effectiveCafe.opening_hours,
      }}
      showFooter
      sections={[
        {
          heading: "Ordering",
          items: [
            {
              id: "customer-menu",
              label: "Table & Live Menu",
              icon: UtensilsCrossed,
              href: "/customer",
              active: true,
              badge: menuItems.length > 0 ? menuItems.length : undefined,
            },
            ...(selectedTable
              ? [
                  {
                    id: "active-table-view",
                    label: `${selectedTable.label} · Track Order`,
                    icon: LayoutGrid,
                    href: `/t/${selectedTable.qr_token}?tab=track`,
                  },
                  {
                    id: "cafe-bills-view",
                    label: "Bills & History",
                    icon: Receipt,
                    href: `/t/${selectedTable.qr_token}?tab=bill`,
                  },
                ]
              : []),
            {
              id: "customer-profile",
              label: "My Profile & Offers",
              icon: User,
              href: "/customer/profile",
              badge: loyaltyPoints > 0 ? `${loyaltyPoints} pts` : undefined,
            },
          ],
        },
      ]}
      topRightSlot={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setLang((l) =>
                l === "hinglish" ? "en" : l === "en" ? "hi" : "hinglish"
              )
            }
            aria-label="Switch language between Hinglish, English, and Hindi"
            className="min-h-[38px] px-3 rounded-full bg-[#EFECE6] border border-slate-900/10 text-xs font-semibold text-[#0F172A] flex items-center gap-1.5 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-[#EA580C]" strokeWidth={1.75} />
            <span className="hidden sm:inline">
              {lang === "hinglish" ? "Hinglish" : lang === "en" ? "EN" : "हिंदी"}
            </span>
          </button>
          <Link
            href="/customer/profile"
            className="btn-modern min-h-[38px] px-3.5 rounded-full bg-[#EFECE6] text-xs font-semibold text-[#0F172A] flex items-center gap-1.5"
          >
            <User className="w-3.5 h-3.5 text-[#EA580C]" strokeWidth={1.85} />
            <span className="hidden sm:inline">Profile</span>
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
        <div className="space-y-2">
          <div className="rounded-xl bg-[#EFECE6] border border-slate-900/10 px-3 py-2 text-xs">
            <p className="font-semibold text-[#0F172A] truncate">{displayName}</p>
            <p className="text-[10px] text-[#64748B] truncate">{email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full min-h-[38px] rounded-xl bg-[#0F172A] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.85} />
            Sign Out
          </button>
        </div>
      }
    >
      <div className="w-full px-4 sm:px-6 lg:px-8 pt-4 pb-24 lg:pb-8 space-y-5 flex-1">
        {/* Streamlined Full-Width Cafe & Table Header Bar (Zero Clutter) */}
        <section className="rounded-3xl bg-white border border-slate-900/10 p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F8F7F4] border border-slate-900/10 px-3 py-1 text-xs font-medium text-[#0F172A]">
                  <Sparkles className="w-3.5 h-3.5 text-[#EA580C]" />
                  Hi, {displayName}
                </span>
                <Link
                  href="/customer/profile"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0F172A] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1E293B] transition"
                >
                  <Award className="w-3.5 h-3.5 text-[#D4A373]" />
                  {loyaltyPoints} pts (₹{pointsToRupees(loyaltyPoints)})
                </Link>
                {happyHour && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#EA580C]/10 px-3 py-1 text-xs font-semibold text-[#EA580C]">
                    <Sparkles className="w-3.5 h-3.5" />
                    {copy.happyHourBadge} ({effectiveCafe.happy_hour_discount_pct}% OFF)
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A]">
                  {effectiveCafe.name} —{" "}
                  <span className="text-[#EA580C]">
                    {selectedTable ? selectedTable.label : "Fresh Menu"}
                  </span>
                </h1>
                <SectionInfoButton
                  title="Quick Ordering Guide"
                  description="Pick your table below, tap + Add on any dish or drink, and hit Place Order."
                  steps={[
                    "Tap any table pill below or scan the QR code placed on your table.",
                    "Browse dishes, customize size/milk/notes if needed, and add to cart.",
                    "Hit Place Order to send directly to Bar & Kitchen and pay when ready.",
                  ]}
                  theme="crema"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {cafes.length > 1 && (
                <CustomSelect
                  theme="crema"
                  size="sm"
                  className="w-full sm:w-52"
                  ariaLabel="Select cafe"
                  value={activeCafeId}
                  onChange={handleSwitchCafe}
                  options={cafes.map((c) => ({
                    value: c.id,
                    label: c.name,
                    badge: c.id === activeCafeId ? "ACTIVE" : undefined,
                  }))}
                />
              )}
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Scan Table QR</span>
              </button>
              <button
                type="button"
                onClick={() => setShowQrInput((v) => !v)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#EFECE6] text-xs font-semibold text-[#0F172A] flex items-center gap-1.5 cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>Enter Code</span>
              </button>
              {activeCustomerOrder && (
                <Link
                  href={`/t/${activeCustomerOrder.qr_token}?tab=track`}
                  className="btn-modern min-h-[40px] rounded-xl bg-[#0B0D11] text-white px-3.5 flex items-center gap-2 text-xs font-semibold border border-white/10"
                >
                  <span className="w-2 h-2 rounded-full bg-[#10B981] animate-live-dot" />
                  <span>
                    Order #{activeCustomerOrder.order_number} ·{" "}
                    {activeCustomerOrder.status.toUpperCase()}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#FB923C]" />
                </Link>
              )}
            </div>
          </div>

          {scanNotice && (
            <div className="rounded-2xl bg-[#10B981]/10 border border-[#10B981]/30 px-3.5 py-2 text-xs font-semibold text-[#047857] flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {scanNotice}
              </span>
              <button
                type="button"
                onClick={() => setScanNotice("")}
                className="text-[11px] underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {showQrInput && (
            <form
              onSubmit={openTableToken}
              className="flex flex-wrap items-center gap-2 rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-3"
            >
              <input
                type="text"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Paste table QR token or URL..."
                className="flex-1 min-w-[200px] min-h-[40px] rounded-xl bg-white border border-slate-900/15 px-3.5 text-xs font-mono text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
              />
              <button
                type="submit"
                disabled={!tokenInput.trim()}
                className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                Open Table
              </button>
            </form>
          )}

          {/* Clean 1-Tap Table Strip */}
          {tables.length === 0 ? (
            <div className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 px-4 py-3 text-xs text-[#64748B]">
              No active tables configured yet. Ask the cafe owner to add tables in{" "}
              <strong>Owner → Tables &amp; QR</strong>.
            </div>
          ) : (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
              <span className="mono-label text-[10px] text-[#64748B] shrink-0 mr-1">
                TABLE:
              </span>
              {tables.map((t) => {
                const isSelected = selectedTable?.id === t.id;
                const avail = computeTableAvailability(t, uid, effectiveNowMs);
                const disabledChip = !avail.selectable;

                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={disabledChip}
                    title={
                      avail.state === "clearing"
                        ? `Clearing after previous guest (${avail.cooldownSec}s)`
                        : avail.state === "busy_other"
                        ? "Currently occupied by another guest"
                        : "Available to order"
                    }
                    onClick={() => {
                      setSelectedTableId(t.id);
                      setScanNotice("");
                    }}
                    className={`no-btn-fx min-h-[38px] px-3.5 rounded-full border flex items-center gap-2 shrink-0 transition ${
                      disabledChip
                        ? "bg-[#EFECE6]/70 border-slate-900/10 text-[#64748B] opacity-75 cursor-not-allowed"
                        : isSelected
                        ? "bg-gradient-to-r from-[#EA580C] to-[#F97316] border-[#EA580C] text-white shadow-sm cursor-pointer"
                        : "bg-[#F8F7F4] border-slate-900/10 text-[#0F172A] hover:border-[#EA580C]/60 cursor-pointer"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        avail.state === "clearing"
                          ? "bg-[#F59E0B] animate-ping"
                          : avail.state === "busy_other"
                          ? "bg-[#EF4444]"
                          : isSelected
                          ? "bg-white"
                          : "bg-[#10B981]"
                      }`}
                    />
                    <span className="font-bold text-xs tracking-wide">{t.label}</span>
                    <span
                      className={`text-[10px] font-semibold ${
                        avail.state === "busy_other"
                          ? "text-[#DC2626]"
                          : avail.state === "clearing"
                          ? "text-[#B45309]"
                          : isSelected
                          ? "text-white/90"
                          : "text-[#059669]"
                      }`}
                    >
                      {t.is_takeaway
                        ? "Counter"
                        : avail.state === "busy_other"
                        ? "Busy"
                        : avail.state === "busy_self"
                        ? "Yours · Busy"
                        : avail.state === "clearing"
                        ? `${avail.cooldownSec}s`
                        : "Available"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Full-Screen Menu Grid + Sticky Order Cart */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <main className="lg:col-span-8 xl:col-span-9 space-y-4">
            {/* Search & Category Filter Strip */}
            <div className="rounded-2xl bg-white border border-slate-900/10 p-3 space-y-2.5 shadow-sm">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-[#64748B] absolute left-4 top-1/2 -translate-y-1/2"
                    strokeWidth={1.75}
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={copy.searchPlaceholder}
                    className="w-full min-h-[44px] rounded-full bg-[#F8F7F4] border border-slate-900/10 pl-11 pr-4 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setVegOnly((v) => !v)}
                  className={`min-h-[44px] px-4 rounded-full text-xs sm:text-sm font-semibold shrink-0 border flex items-center justify-center gap-1.5 cursor-pointer ${
                    vegOnly
                      ? "bg-[#10B981]/15 border-[#10B981] text-[#059669]"
                      : "bg-[#F8F7F4] border-slate-900/10 text-[#0F172A]"
                  }`}
                >
                  <Leaf className="w-4 h-4 text-[#10B981]" strokeWidth={2} />
                  {copy.vegOnly}
                </button>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setSelectedCategory("all")}
                  className={`min-h-[36px] px-4 rounded-full text-xs sm:text-sm font-semibold shrink-0 cursor-pointer ${
                    selectedCategory === "all"
                      ? "bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white shadow-xs"
                      : "bg-[#EFECE6] text-[#0F172A] hover:bg-[#E5E0D7]"
                  }`}
                >
                  {copy.allItems}
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[36px] px-4 rounded-full text-xs sm:text-sm font-semibold shrink-0 cursor-pointer ${
                      selectedCategory === cat.id
                        ? "bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white shadow-xs"
                        : "bg-[#EFECE6] text-[#0F172A] hover:bg-[#E5E0D7]"
                    }`}
                  >
                    {lang === "hi" ? cat.name_hi : cat.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Menu Cards (3-col on wide desktop for full-screen visual browsing) */}
            {filteredItems.length === 0 ? (
              <div className="rounded-3xl bg-white border border-slate-900/10 p-10 text-center space-y-2 shadow-sm">
                <Coffee className="w-8 h-8 text-[#94A3B8] mx-auto" strokeWidth={1.5} />
                <p className="font-semibold text-sm text-[#0F172A]">
                  {menuItems.length === 0
                    ? "No menu items added yet"
                    : "No matching items found"}
                </p>
                <p className="text-xs text-[#64748B]">
                  {menuItems.length === 0
                    ? "Once the cafe adds dishes and drinks in Menu Manager, they appear here live."
                    : "Try clearing your search or category filter."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-4">
                {filteredItems.map((item) => {
                  const name = lang === "hi" ? item.name_hi : item.name;
                  const desc = lang === "hi" ? item.desc_hi : item.desc;
                  const priceInfo = computeItemUnitPrice(
                    item,
                    [],
                    effectiveCafe,
                    nowDate ?? new Date(0)
                  );
                  const soldOut = !item.is_available;
                  const qtyInCart = getItemTotalQtyInCart(item.id);
                  const hasOptions = (item.options ?? []).length > 0;

                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        if (!soldOut) setDetailItem(item);
                      }}
                      className={`rounded-2xl bg-white border border-slate-900/10 p-4 flex items-center gap-3.5 shadow-sm ${
                        soldOut
                          ? "opacity-50 grayscale cursor-not-allowed"
                          : "card-interactive cursor-pointer hover:border-[#EA580C]/60"
                      }`}
                    >
                      <CafeIllustration
                        type={item.illustration_type}
                        photoUrl={item.photo_url}
                        alt={name}
                        size="sm"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <VegIndicator isVeg={item.is_veg} />
                          <h3 className="font-bold text-base text-[#0F172A] truncate">
                            {name}
                          </h3>
                        </div>
                        <p className="text-xs text-[#64748B] line-clamp-2 mt-0.5 leading-relaxed">
                          {desc}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5">
                          <span className="font-bold text-sm text-[#EA580C] tabular-nums">
                            ₹{priceInfo.unitPrice}
                          </span>
                          {priceInfo.discountPerUnit > 0 && (
                            <span className="text-xs line-through text-[#64748B]">
                              ₹{item.price}
                            </span>
                          )}
                          {hasOptions && !soldOut && (
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#F8F7F4] text-[#64748B] border border-slate-900/10">
                              Customizable
                            </span>
                          )}
                          {soldOut && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#EF4444]/15 text-[#DC2626]">
                              {copy.soldOut}
                            </span>
                          )}
                        </div>
                      </div>

                      {qtyInCart > 0 && !soldOut ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-1 bg-[#F8F7F4] border border-[#EA580C]/35 rounded-full p-1 shrink-0"
                        >
                          <button
                            type="button"
                            onClick={() => updateItemQtyInCart(item.id, -1)}
                            aria-label={`Remove one ${name}`}
                            className="w-8 h-8 rounded-full bg-[#EFECE6] text-[#0F172A] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" strokeWidth={2.5} />
                          </button>
                          <span className="w-5 text-center text-xs font-bold tabular-nums text-[#0F172A]">
                            {qtyInCart}
                          </span>
                          <button
                            type="button"
                            onClick={() => quickAddItem(item)}
                            aria-label={`Add one more ${name}`}
                            className="w-8 h-8 rounded-full bg-[#EA580C] text-white flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={soldOut}
                          onClick={(e) => {
                            e.stopPropagation();
                            quickAddItem(item);
                          }}
                          aria-label={`Add ${name} to order`}
                          className="min-h-[40px] px-3.5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] disabled:bg-[#EFECE6] text-white text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer shadow-xs"
                        >
                          <Plus className="w-4 h-4" strokeWidth={2.25} />
                          Add
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </main>

          {/* Desktop Sticky Cart Sidebar */}
          <aside className="hidden lg:block lg:col-span-4 xl:col-span-3 sticky top-20 rounded-3xl bg-white border border-slate-900/10 p-5 shadow-sm">
            {renderCartBody(false)}
          </aside>
        </div>

        {/* Current Active Orders (clears automatically when bill is paid) */}
        <section className="rounded-3xl bg-white border border-slate-900/10 p-5 sm:p-6 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="mono-label text-[#64748B] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#EA580C]" strokeWidth={1.75} />
              CURRENT ACTIVE ORDERS ({activeOrders.length})
              <SectionInfoButton
                title="Current Active Orders"
                description="Track live preparation, call a waiter, and view your bill once served."
                steps={[
                  "Click any active order card to open live Order Tracking & Waiter Call.",
                  "Once marked Served, View Bill & Pay unlocks directly on the tracking page.",
                ]}
                theme="crema"
              />
            </div>
          </div>
          {activeOrders.length === 0 ? (
            <p className="text-sm text-[#64748B] py-2">
              No current order. Pick your table above and add items from the menu!
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeOrders.slice(0, 10).map((ord) => (
                <Link
                  key={ord.id}
                  href={`/t/${ord.qr_token}?tab=track`}
                  className="card-interactive rounded-2xl bg-[#F8F7F4] border border-slate-900/10 hover:border-[#EA580C] p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[#0F172A]">
                      #{ord.order_number} · {ord.table_label}
                      {ord.cafe_name ? (
                        <span className="ml-1.5 text-[11px] font-semibold text-[#EA580C]">
                          ({ord.cafe_name})
                        </span>
                      ) : null}
                    </p>
                    <p className="text-xs text-[#64748B] mt-0.5 truncate">
                      {ord.items
                        .filter((i) => i.status !== "cancelled")
                        .map((i) => `${i.name} ×${i.qty}`)
                        .join(", ")}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-sm text-[#EA580C] tabular-nums">
                      ₹{ord.total}
                    </p>
                    <span className="mono-label text-[#64748B]">{ord.status}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Mobile Floating View Cart Pill */}
      {cart.length > 0 && (
        <div className="lg:hidden fixed bottom-4 left-0 right-0 z-30 px-4 pointer-events-none">
          <div className="max-w-md mx-auto pointer-events-auto">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="w-full min-h-[54px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white px-5 flex items-center justify-between font-semibold shadow-xl cursor-pointer"
            >
              <span className="flex items-center gap-2 text-sm">
                <ShoppingBag className="w-5 h-5" strokeWidth={1.75} />
                {cartItemCount} item{cartItemCount > 1 ? "s" : ""} ·{" "}
                {selectedTable?.label || "Table"} · ₹{estimatedTotal}
              </span>
              <span className="text-sm">{copy.viewCart} →</span>
            </button>
          </div>
        </div>
      )}

      {/* Item Customization Modal */}
      {detailItem && (
        <ItemDetailSheet
          item={detailItem}
          cafe={effectiveCafe}
          lang={lang}
          copy={copy}
          onClose={() => setDetailItem(null)}
          onAdd={addToCart}
        />
      )}

      {/* Mobile Cart & Instant Place Order Drawer */}
      {cartOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Your order cart"
        >
          <div className="w-full max-w-md max-h-[88dvh] overflow-y-auto custom-scrollbar-crema rounded-t-[24px] bg-white text-[#0F172A] p-5 animate-sheet-up">
            {renderCartBody(true)}
          </div>
        </div>
      )}

      {/* Live Camera Table QR Scanner Modal */}
      {scannerOpen && (
        <QrScannerModal
          onClose={() => setScannerOpen(false)}
          onDetected={handleQrDetected}
        />
      )}
    </AppSideShell>
  );
}
