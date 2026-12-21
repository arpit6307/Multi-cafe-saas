"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Award,
  Camera,
  CheckCircle2,
  Clock,
  Coffee,
  Gamepad2,
  Globe,
  LayoutGrid,
  Leaf,
  LogIn,
  LogOut,
  Minus,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import {
  completeGoogleRedirectIfAny,
  getAuthHeaders,
  getFirebaseAuth,
  getFirebaseDb,
  onAuthStateChanged,
  performInstantSignOut,
  signOut,
} from "@/lib/firebase-client";
import { getGuestCopy } from "@/lib/i18n";
import { computeItemUnitPrice, isHappyHourActive } from "@/lib/pricing";
import { computeTableAvailability } from "@/lib/cafe-security";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { playReadyBell } from "@/lib/sound";
import type {
  Bill,
  CafeConfig,
  CafeTable,
  LanguageMode,
  LoyaltyAccount,
  MenuCategory,
  MenuItem,
  Order,
  Payment,
  PublicTableSnapshot,
  WaiterCall,
} from "@/lib/types";
import { AppSideShell } from "@/components/ui/AppSideShell";
import { CafeIllustration } from "@/components/ui/CafeIllustration";
import { HeroCoffeeCanvas } from "@/components/ui/HeroCoffeeCanvas";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import { VegIndicator } from "@/components/ui/VegIndicator";
import { ItemDetailSheet, type CartDraftItem } from "./ItemDetailSheet";
import { CafePresenceVerifyCard } from "./CafePresenceVerifyCard";
import { OrderTrackingView } from "./OrderTrackingView";
import { CoffeeQuizView } from "./CoffeeQuizView";
import { CafeBillsPageView } from "./CafeBillsPageView";
import { QrScannerModal } from "./QrScannerModal";

type GuestTab = "menu" | "track" | "quiz" | "bill";

export function GuestApp({ tableToken }: { tableToken: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get("tab");
  const [authChecking, setAuthChecking] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [guestUid, setGuestUid] = useState("");

  const [lang, setLang] = useState<LanguageMode>("hinglish");
  const [tab, setTab] = useState<GuestTab>(() =>
    initialTabParam === "track" ||
    initialTabParam === "quiz" ||
    initialTabParam === "bill"
      ? initialTabParam
      : "menu"
  );

  const [cafe, setCafe] = useState<CafeConfig | null>(null);
  const [table, setTable] = useState<CafeTable | null>(null);
  const [publicTable, setPublicTable] = useState<PublicTableSnapshot | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [vegOnly, setVegOnly] = useState(false);

  const [detailItem, setDetailItem] = useState<MenuItem | null>(null);
  const [cart, setCart] = useState<CartDraftItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [guestCount, setGuestCount] = useState(2);
  const [orderNote, setOrderNote] = useState("");
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");

  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  const [allCafeOrders, setAllCafeOrders] = useState<Order[]>([]);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [activeBill, setActiveBill] = useState<Bill | null>(null);
  const [allCafeBills, setAllCafeBills] = useState<Bill[]>([]);
  const [orderPayments, setOrderPayments] = useState<Payment[]>([]);
  const [allCafePayments, setAllCafePayments] = useState<Payment[]>([]);
  const [activeCall, setActiveCall] = useState<WaiterCall | null>(null);
  const [loyaltyPoints, setLoyaltyPoints] = useState(0);
  const [justSettledNotice, setJustSettledNotice] = useState("");
  const activeBillIdRef = useRef<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [scannerOpen, setScannerOpen] = useState(false);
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
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const effectiveCafe: CafeConfig = useMemo(
    () =>
      cafe ?? {
        id: publicTable?.cafe_id || DEFAULT_CAFE_ID,
        name: publicTable?.cafe_name || "Cafe Menu",
        tagline: publicTable?.tagline || "",
        logo_url: publicTable?.cafe_logo_url || "/icon.svg",
        contact_email: publicTable?.contact_email || "",
        location: publicTable?.location || "",
        gstin: "",
        gst_rate_pct: 5,
        wifi_name: "",
        wifi_pass: "",
        instagram_handle: "",
        upi_vpa: "",
        upi_name: publicTable?.cafe_name || "Cafe",
        happy_hour_enabled: publicTable?.happy_hour_enabled ?? false,
        happy_hour_discount_pct: publicTable?.happy_hour_discount_pct ?? 0,
        happy_hour_start: publicTable?.happy_hour_start ?? "15:00",
        happy_hour_end: publicTable?.happy_hour_end ?? "18:00",
        updated_at: "",
      },
    [cafe, publicTable]
  );

  const copy = getGuestCopy(lang);
  const happyHour = useMemo(() => isHappyHourActive(effectiveCafe), [effectiveCafe]);

  // Restore pending cart across login redirect
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        const saved = sessionStorage.getItem(`brewco_pending_cart_${tableToken}`);
        if (saved) {
          const parsed = JSON.parse(saved) as CartDraftItem[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            setCart(parsed);
          }
        }
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [tableToken]);

  useEffect(() => {
    try {
      if (cart.length > 0) {
        sessionStorage.setItem(`brewco_pending_cart_${tableToken}`, JSON.stringify(cart));
      } else {
        sessionStorage.removeItem(`brewco_pending_cart_${tableToken}`);
      }
    } catch {
      // ignore storage errors
    }
  }, [cart, tableToken]);

  // 1. Real Firebase Auth listener (Google or Email/Password; rejects anonymous)
  useEffect(() => {
    const auth = getFirebaseAuth();
    completeGoogleRedirectIfAny().catch(() => {});

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setGuestUid("");
        setAuthChecking(false);
        return;
      }
      if (user.isAnonymous) {
        await signOut(auth);
        setGuestUid("");
        setAuthChecking(false);
        return;
      }

      setGuestUid(user.uid);
      const preferredName =
        user.displayName?.trim() ||
        user.email?.split("@")[0] ||
        "Guest";
      setGuestName(preferredName);
      setAuthChecking(false);
      setLoading(true);

      user
        .getIdToken()
        .then((token) =>
          fetch("/api/auth/me", {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          })
        )
        .catch(() => {});
    });

    return () => unsub();
  }, []);

  // 1b. Public pre-login menu & table snapshot browsing (no order placement until logged in)
  useEffect(() => {
    if (authChecking || guestUid) return;
    let active = true;
    const db = getFirebaseDb();

    getDoc(doc(db, "public_tables", tableToken))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data() as PublicTableSnapshot;
          if (!data.is_active) {
            setLoadError("Table QR token is inactive. Please ask staff for a valid QR.");
          } else {
            setPublicTable(data);
            setLoadError("");
          }
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    const unsubCats = onSnapshot(collection(db, "menu_categories"), (snap) => {
      if (!publicTable?.cafe_id) return;
      const targetCafeId = publicTable.cafe_id;
      const list = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MenuCategory, "id">),
        }))
        .filter((c) => (c.cafe_id || DEFAULT_CAFE_ID) === targetCafeId);
      list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
      setCategories(list);
    });

    const unsubItems = onSnapshot(collection(db, "menu_items"), (snap) => {
      if (!publicTable?.cafe_id) return;
      const targetCafeId = publicTable.cafe_id;
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<MenuItem, "id">) }))
        .filter((m) => (m.cafe_id || DEFAULT_CAFE_ID) === targetCafeId);
      list.sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
      setItems(list);
      setLoading(false);
    });

    return () => {
      active = false;
      unsubCats();
      unsubItems();
    };
  }, [authChecking, guestUid, tableToken, publicTable?.cafe_id]);

  // 1c. Authenticated full table & cafe load
  useEffect(() => {
    if (!guestUid) return;
    let active = true;
    async function initMenu() {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(
          `/api/menu?t=${encodeURIComponent(tableToken)}`,
          { headers }
        );

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Invalid table QR link");
        }
        if (!active) return;

        if (!data.cafe || !data.table) {
          throw new Error("Cafe or table configuration not found in database");
        }
        setCafe(data.cafe);
        setTable(data.table);
        setLoadError("");
        if (data.categories) setCategories(data.categories);
        if (data.items) setItems(data.items);
      } catch (err) {
        if (active) {
          setLoadError(
            err instanceof Error ? err.message : "Could not load cafe menu"
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    initMenu();
    return () => {
      active = false;
    };
  }, [guestUid, tableToken]);

  const tableId = table?.id ?? "";
  const cafeId = table?.cafe_id || cafe?.id || DEFAULT_CAFE_ID;

  useEffect(() => {
    if (!guestUid || !cafeId || !tableId) return;
    let active = true;
    getAuthHeaders()
      .then((headers) =>
        fetch(
          `/api/orders/verify-presence?cafeId=${encodeURIComponent(
            cafeId
          )}&tableId=${encodeURIComponent(tableId)}`,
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
  }, [guestUid, cafeId, tableId]);

  // 2. Realtime Firestore listeners: cafe config, menu categories/items, table state
  useEffect(() => {
    if (!guestUid || !tableId) return;
    const db = getFirebaseDb();

    const unsubCafe = onSnapshot(doc(db, "cafes", cafeId), (snap) => {
      if (snap.exists()) setCafe(snap.data() as CafeConfig);
    });

    getAuthHeaders()
      .then((headers) =>
        fetch(`/api/auth/me?cafeId=${encodeURIComponent(cafeId)}`, {
          method: "POST",
          headers,
          body: JSON.stringify({ cafe_id: cafeId }),
        })
      )
      .catch(() => {});

    const unsubCategories = onSnapshot(collection(db, "menu_categories"), (snap) => {
      const list = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MenuCategory, "id">),
        }))
        .filter((c) => (c.cafe_id || DEFAULT_CAFE_ID) === cafeId);
      list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
      setCategories(list);
    });

    const unsubItems = onSnapshot(collection(db, "menu_items"), (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<MenuItem, "id">) }))
        .filter((m) => (m.cafe_id || DEFAULT_CAFE_ID) === cafeId);
      list.sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
      setItems(list);
    });

    const unsubTable = onSnapshot(doc(db, "tables", tableId), (snap) => {
      if (snap.exists()) {
        const nextTable = { id: snap.id, ...(snap.data() as Omit<CafeTable, "id">) };
        setTable(nextTable);
      }
    });

    const unsubMyOrders = onSnapshot(
      query(collection(db, "orders"), where("guest_uid", "==", guestUid)),
      (snap) => {
        const cafeOrderList = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, "id">) }))
          .filter(
            (o) =>
              o.status !== "cancelled" &&
              (o.cafe_id || DEFAULT_CAFE_ID) === cafeId
          )
          .sort((a, b) => b.order_number - a.order_number);

        setAllCafeOrders(cafeOrderList);

        const unpaidList = cafeOrderList.filter(
          (o) => o.table_id === tableId && o.status !== "paid"
        );
        setActiveOrders(unpaidList);
        const latest = unpaidList[0];
        if (latest) {
          setActiveOrderId(latest.id);
          setActiveOrder(latest);
        } else {
          setActiveOrderId(null);
          setActiveOrder(null);
          setActiveBill(null);
          activeBillIdRef.current = null;
          setOrderPayments([]);
        }
      }
    );

    const unsubBills = onSnapshot(
      query(collection(db, "bills"), where("guest_uid", "==", guestUid)),
      (snap) => {
        const cafeBillsList = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Bill, "id">) }))
          .filter((b) => (b.cafe_id || DEFAULT_CAFE_ID) === cafeId)
          .sort((a, b) =>
            (b.created_at || b.updated_at).localeCompare(
              a.created_at || a.updated_at
            )
          );

        setAllCafeBills(cafeBillsList);

        const tableOpenBill =
          cafeBillsList.find(
            (b) => b.table_id === tableId && b.status !== "paid"
          ) ?? null;

        if (tableOpenBill) {
          activeBillIdRef.current = tableOpenBill.id;
          setActiveBill(tableOpenBill);
        } else {
          const prevId = activeBillIdRef.current;
          const settledMatch = prevId
            ? cafeBillsList.find((b) => b.id === prevId && b.status === "paid")
            : null;
          if (settledMatch) {
            setJustSettledNotice(
              `Bill ${settledMatch.invoice_no} paid${
                settledMatch.loyalty_points_awarded
                  ? ` (+${settledMatch.loyalty_points_awarded} loyalty pts earned)`
                  : ""
              }!`
            );
            setTab("track");
          }
          activeBillIdRef.current = null;
          setActiveBill(null);
        }
      }
    );

    const unsubAllPayments = onSnapshot(
      query(collection(db, "payments"), where("guest_uid", "==", guestUid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Payment, "id">) }))
          .filter((p) => (p.cafe_id || DEFAULT_CAFE_ID) === cafeId)
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        setAllCafePayments(list);
      }
    );

    const unsubCalls = onSnapshot(
      query(
        collection(db, "waiter_calls"),
        where("guest_uid", "==", guestUid),
        where("table_id", "==", tableId)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<WaiterCall, "id">) }))
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        setActiveCall(list[0] ?? null);
      }
    );

    const unsubLoyalty = onSnapshot(
      query(collection(db, "loyalty_accounts"), where("guest_uid", "==", guestUid)),
      (snap) => {
        const matching = snap.docs
          .map((d) => d.data() as LoyaltyAccount)
          .filter((a) => (a.cafe_id || DEFAULT_CAFE_ID) === cafeId);
        const pts = matching.reduce((max, a) => Math.max(max, a.points || 0), 0);
        setLoyaltyPoints(pts);
      },
      () => {}
    );

    return () => {
      unsubCafe();
      unsubCategories();
      unsubItems();
      unsubTable();
      unsubMyOrders();
      unsubBills();
      unsubAllPayments();
      unsubCalls();
      unsubLoyalty();
    };
  }, [guestUid, tableId, cafeId]);

  const activeBillId = activeBill?.id ?? null;

  // 3. Realtime listener for active Order status & Payments on consolidated Bill
  useEffect(() => {
    if (!guestUid || !activeOrderId) return;
    const db = getFirebaseDb();
    let prevStatus: string | null = null;

    const unsubOrder = onSnapshot(doc(db, "orders", activeOrderId), (snap) => {
      if (snap.exists()) {
        const ord = { id: snap.id, ...(snap.data() as Omit<Order, "id">) };
        if (ord.status === "paid" || ord.status === "cancelled") {
          setActiveOrder(null);
          return;
        }
        if (prevStatus && prevStatus !== "ready" && ord.status === "ready") {
          playReadyBell();
        }
        prevStatus = ord.status;
        setActiveOrder(ord);
      }
    });

    const unsubPayments = activeBillId
      ? onSnapshot(
          query(
            collection(db, "payments"),
            where("bill_id", "==", activeBillId),
            where("guest_uid", "==", guestUid)
          ),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Payment, "id">) }))
              .sort((a, b) => b.created_at.localeCompare(a.created_at));
            setOrderPayments(list);
          }
        )
      : () => {};

    return () => {
      unsubOrder();
      unsubPayments();
    };
  }, [guestUid, activeOrderId, activeBillId]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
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
  }, [items, selectedCategory, vegOnly, searchQuery]);

  const tableAvail = useMemo(
    () => (table ? computeTableAvailability(table, guestUid, nowMs) : null),
    [table, guestUid, nowMs]
  );

  const consolidatedBillOrder: Order | null = useMemo(() => {
    if (activeOrders.length === 0) return activeOrder;
    const chronological = [...activeOrders].sort(
      (a, b) => a.order_number - b.order_number
    );
    const primary = chronological[0];
    if (chronological.length === 1) return primary;
    const allItems = chronological.flatMap((o) => o.items);
    const subtotal = chronological.reduce((s, o) => s + o.subtotal, 0);
    const discount = chronological.reduce((s, o) => s + (o.discount || 0), 0);
    const tax = chronological.reduce((s, o) => s + o.tax, 0);
    const total = chronological.reduce((s, o) => s + o.total, 0);
    return {
      ...primary,
      subtotal,
      discount,
      tax,
      total,
      items: allItems,
    };
  }, [activeOrders, activeOrder]);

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
    const defaultIds = item.options.filter((o) => o.is_default).map((o) => o.id);
    const pricing = computeItemUnitPrice(item, defaultIds, effectiveCafe);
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

  function decrementItemInCart(itemId: string) {
    setCart((prev) => {
      const idx = [...prev].reverse().findIndex((c) => c.item.id === itemId);
      if (idx === -1) return prev;
      const realIdx = prev.length - 1 - idx;
      if (prev[realIdx].qty <= 1) {
        return prev.filter((_, i) => i !== realIdx);
      }
      const next = [...prev];
      next[realIdx] = { ...next[realIdx], qty: next[realIdx].qty - 1 };
      return next;
    });
  }

  const cartItemCount = cart.reduce(
    (sum, c) => sum + c.qty * (c.includeDeal ? 2 : 1),
    0
  );
  const cartSubtotal = cart.reduce(
    (sum, c) => sum + (c.unitPrice + c.dealPrice) * c.qty,
    0
  );

  async function placeOrder() {
    if (cart.length === 0 || placingOrder) return;
    if (!guestUid) {
      router.push(`/login?next=${encodeURIComponent(`/t/${tableToken}`)}`);
      return;
    }
    if (tableAvail && !tableAvail.selectable) {
      setOrderError(
        tableAvail.state === "clearing"
          ? `${activeTableLabel} is clearing after the previous guest. Available in ${tableAvail.cooldownSec}s.`
          : `${activeTableLabel} is currently busy with another guest.`
      );
      return;
    }
    if (
      presenceState.antiFakeEnabled &&
      presenceState.hasGeoFence &&
      !presenceState.verified
    ) {
      setOrderError(
        `Please verify your GPS location inside ${effectiveCafe.name} (${presenceState.geoRadiusM}m) before placing an order.`
      );
      return;
    }
    setOrderError("");
    setPlacingOrder(true);
    try {
      const headers = await getAuthHeaders();
      const idemKey = `g_${tableToken}_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      const res = await fetch("/api/orders", {
        method: "POST",
        headers,
        body: JSON.stringify({
          table_token: tableToken,
          idem_key: idemKey,
          guest_name: guestName,
          guest_count: guestCount,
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

      setActiveOrderId(data.order.id);
      setActiveOrder(data.order);
      setActiveOrders((prev) => [
        data.order,
        ...prev.filter((o) => o.id !== data.order.id),
      ]);
      if (data.bill) {
        activeBillIdRef.current = data.bill.id;
        setActiveBill(data.bill);
      }
      setJustSettledNotice("");
      setCart([]);
      setOrderNote("");
      setCartOpen(false);
      setTab("track");
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : "Order failed");
    } finally {
      setPlacingOrder(false);
    }
  }

  const clearAfterBillPaid = useCallback(() => {
    activeBillIdRef.current = null;
    setActiveOrderId(null);
    setActiveOrder(null);
    setActiveOrders([]);
    setActiveBill(null);
    setOrderPayments([]);
    setTab("track");
  }, []);

  if (authChecking) {
    return (
      <div className="min-h-dvh guest-surface flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#EA580C] to-[#F97316] text-white flex items-center justify-center animate-pulse shadow-md shadow-[#EA580C]/20">
            <Coffee className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <p className="text-sm font-medium text-[#64748B]">
            Checking session...
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-dvh guest-surface flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#EA580C] to-[#F97316] text-white flex items-center justify-center animate-pulse shadow-md shadow-[#EA580C]/20">
            <Coffee className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <p className="text-sm font-medium text-[#64748B]">
            Opening {effectiveCafe.name} menu...
          </p>
        </div>
      </div>
    );
  }

  if (loadError || (guestUid && (!table || !cafe))) {
    return (
      <div className="min-h-dvh guest-surface flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-3xl bg-white border border-slate-900/10 shadow-sm p-6 text-center space-y-3">
          <Coffee className="w-10 h-10 text-[#EA580C] mx-auto" strokeWidth={1.75} />
          <h1 className="text-xl font-bold text-[#0F172A]">QR Code Invalid / Expired</h1>
          <p className="text-sm text-[#64748B]">
            {loadError || "Table QR token could not be verified."}
          </p>
        </div>
      </div>
    );
  }

  const activeTableLabel = table?.label || publicTable?.label || "TABLE QR";
  const loginRedirectUrl = `/login?next=${encodeURIComponent(`/t/${tableToken}`)}`;

  const hasServedOrder = activeOrders.some((o) => o.status === "served");
  const canShowBill =
    activeOrders.length > 0 &&
    (hasServedOrder || activeBill?.status === "partially_paid");

  const navTabs: Array<{
    id: GuestTab;
    label: string;
    icon: typeof Coffee;
  }> = [
    { id: "menu", label: copy.tabs.menu, icon: Coffee },
    { id: "track", label: copy.tabs.track, icon: Clock },
    { id: "quiz", label: copy.tabs.quiz, icon: Gamepad2 },
    { id: "bill", label: copy.tabs.bill, icon: Receipt },
  ];

  const renderCartBody = (isModal: boolean) => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="mono-label text-[#64748B]">{activeTableLabel}</p>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-[#0F172A]">Your Order Cart</h2>
            <SectionInfoButton
              title="Order Cart & Placement"
              description="Review customized items, adjust quantities, and send your order directly to Bar & Kitchen."
              steps={[
                "Adjust quantities or add special kitchen instructions.",
                "Sign in (if not already) so your order is linked to your account and loyalty balance.",
                "Tap Place Order — your order auto-confirms and goes straight to the Kitchen Display.",
              ]}
              theme="crema"
            />
          </div>
        </div>
        {isModal && (
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            aria-label="Close cart"
            className="w-11 h-11 rounded-full bg-[#EFECE6] flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        )}
      </div>

      {cart.length === 0 ? (
        <div className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-6 text-center space-y-2">
          <ShoppingBag className="w-8 h-8 text-[#94A3B8] mx-auto" strokeWidth={1.5} />
          <p className="text-sm font-medium text-[#0F172A]">Your cart is empty</p>
          <p className="text-xs text-[#64748B]">
            Tap + on any item to customize and add it to your table order.
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-2.5 max-h-[38dvh] overflow-y-auto custom-scrollbar-crema pr-1">
            {cart.map((c) => (
              <div
                key={c.cartKey}
                className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-sm truncate text-[#0F172A]">
                    {lang === "hi" ? c.item.name_hi : c.item.name}
                    {c.includeDeal && c.item.upsell_deal
                      ? ` (${c.item.upsell_deal.label})`
                      : ""}
                  </p>
                  <p className="text-xs text-[#64748B] tabular-nums">
                    ₹{(c.unitPrice + c.dealPrice) * c.qty}
                    {c.note ? ` · "${c.note}"` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setCart((prev) =>
                        prev
                          .map((row) =>
                            row.cartKey === c.cartKey
                              ? { ...row, qty: row.qty - 1 }
                              : row
                          )
                          .filter((row) => row.qty > 0)
                      )
                    }
                    className="w-9 h-9 rounded-full bg-[#EFECE6] text-[#0F172A] font-bold cursor-pointer"
                  >
                    −
                  </button>
                  <span className="w-6 text-center text-sm font-semibold tabular-nums">
                    {c.qty}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCart((prev) =>
                        prev.map((row) =>
                          row.cartKey === c.cartKey
                            ? { ...row, qty: row.qty + 1 }
                            : row
                        )
                      )
                    }
                    className="w-9 h-9 rounded-full bg-[#EFECE6] text-[#0F172A] font-bold cursor-pointer"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCart((prev) =>
                        prev.filter((row) => row.cartKey !== c.cartKey)
                      )
                    }
                    aria-label="Remove item"
                    className="w-9 h-9 rounded-full text-[#EF4444] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mono-label text-[#64748B] block mb-1">
                Your Name
              </label>
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Your name"
                className="w-full min-h-[42px] rounded-xl bg-[#F8F7F4] border border-slate-900/10 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mono-label text-[#64748B] block mb-1">
                Guests
              </label>
              <input
                type="number"
                min={1}
                max={16}
                value={guestCount}
                onChange={(e) => setGuestCount(Number(e.target.value) || 1)}
                className="w-full min-h-[42px] rounded-xl bg-[#F8F7F4] border border-slate-900/10 px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mono-label text-[#64748B] block mb-1">
              {copy.specialNote}
            </label>
            <input
              type="text"
              value={orderNote}
              onChange={(e) => setOrderNote(e.target.value)}
              placeholder={copy.specialNotePlaceholder}
              className="w-full min-h-[42px] rounded-xl bg-[#F8F7F4] border border-slate-900/10 px-3 text-sm"
            />
          </div>

          {guestUid && tableId && (
            <CafePresenceVerifyCard
              cafeId={cafeId}
              tableId={tableId}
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

          {tableAvail && !tableAvail.selectable && (
            <p className="text-xs font-semibold text-[#DC2626] bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-xl px-3 py-2 text-center">
              {tableAvail.state === "clearing"
                ? `${activeTableLabel} is clearing — available in ${tableAvail.cooldownSec}s`
                : `${activeTableLabel} is currently BUSY with another guest.`}
            </p>
          )}

          {orderError && (
            <p className="text-sm font-medium text-[#EF4444]" role="alert">
              {orderError}
            </p>
          )}

          {!guestUid ? (
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-[#DC2626] bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-xl px-3.5 py-2.5 text-center">
                Please sign in before placing your order. Your cart items will stay saved.
              </p>
              <button
                type="button"
                onClick={placeOrder}
                className="w-full min-h-[50px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-4 h-4" strokeWidth={2} />
                Sign In to Place Order · ₹{cartSubtotal}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={
                placingOrder ||
                Boolean(tableAvail && !tableAvail.selectable) ||
                (presenceState.antiFakeEnabled &&
                  presenceState.hasGeoFence &&
                  !presenceState.verified)
              }
              onClick={placeOrder}
              className="w-full min-h-[50px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white font-semibold text-base disabled:opacity-60 cursor-pointer shadow-md shadow-[#EA580C]/25"
            >
              {placingOrder
                ? "Sending to Cafe..."
                : `${copy.placeOrder} · ₹${cartSubtotal} (+GST)`}
            </button>
          )}
        </>
      )}
    </div>
  );

  return (
    <AppSideShell
      theme="crema"
      brandName={effectiveCafe.name}
      brandLogoUrl={effectiveCafe.logo_url}
      subtitle={
        activeOrder?.token_code
          ? `TAKEAWAY #${activeOrder.token_code}`
          : activeTableLabel
      }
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
          heading: activeTableLabel,
          items: navTabs.map((navItem) => ({
            id: navItem.id,
            label: navItem.label,
            icon: navItem.icon,
            active: tab === navItem.id,
            onClick: () => setTab(navItem.id),
            badge:
              navItem.id === "track" && activeOrder
                ? `#${activeOrder.order_number}`
                : undefined,
          })),
        },
        {
          heading: "Account",
          items: guestUid
            ? [
                {
                  id: "portal",
                  label: "Tables & Menu",
                  icon: LayoutGrid,
                  href: "/customer",
                },
                {
                  id: "profile",
                  label: "My Profile & Offers",
                  icon: User,
                  href: "/customer/profile",
                  badge: loyaltyPoints > 0 ? `${loyaltyPoints} pts` : undefined,
                },
              ]
            : [
                {
                  id: "signin",
                  label: "Sign In to Order",
                  icon: LogIn,
                  href: loginRedirectUrl,
                  accent: true,
                },
              ],
        },
      ]}
      topRightSlot={
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden sm:inline-flex mono-label px-2.5 py-1 rounded-full bg-[#0F172A] text-white">
            {activeOrder?.token_code
              ? `TAKEAWAY #${activeOrder.token_code}`
              : activeTableLabel}
          </span>
          {tableAvail && !table?.is_takeaway && (
            <span
              className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                tableAvail.state === "busy_other"
                  ? "bg-[#EF4444]/15 text-[#DC2626]"
                  : tableAvail.state === "clearing"
                  ? "bg-[#F59E0B]/15 text-[#B45309] animate-pulse"
                  : tableAvail.state === "busy_self"
                  ? "bg-[#EA580C]/15 text-[#C2410C]"
                  : "bg-[#10B981]/15 text-[#059669]"
              }`}
            >
              {tableAvail.badge}
            </span>
          )}
          {loyaltyPoints > 0 && (
            <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#10B981]/15 text-xs font-semibold text-[#059669]">
              <Award className="w-3.5 h-3.5" strokeWidth={2} />
              {loyaltyPoints} pts
            </span>
          )}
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
            <span className="sm:hidden">
              {lang === "hinglish" ? "HI/EN" : lang === "en" ? "EN" : "हिं"}
            </span>
          </button>
          {guestUid ? (
            <button
              type="button"
              onClick={() => void performInstantSignOut(loginRedirectUrl)}
              aria-label="Sign out"
              title="Sign out"
              className="min-h-[38px] px-3 rounded-full bg-[#0F172A] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          ) : (
            <Link
              href={loginRedirectUrl}
              className="btn-modern min-h-[38px] px-3.5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <LogIn className="w-3.5 h-3.5" strokeWidth={2} />
              Sign In
            </Link>
          )}
        </div>
      }
      sidebarFooterSlot={
        guestUid ? (
          <div className="space-y-2">
            <div className="rounded-xl bg-[#EFECE6] border border-slate-900/10 px-3 py-2 text-xs">
              <p className="font-semibold text-[#0F172A] truncate">Hi, {guestName}</p>
              <p className="text-[10px] text-[#64748B]">{activeTableLabel}</p>
            </div>
            <button
              type="button"
              onClick={() => void performInstantSignOut(loginRedirectUrl)}
              className="w-full min-h-[38px] rounded-xl bg-[#0F172A] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.85} />
              Sign Out
            </button>
          </div>
        ) : undefined
      }
    >
      {/* Main Full-Screen Responsive Container */}
      <div className="w-full px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-28 lg:pb-10 space-y-5 flex-1">
        {tab === "menu" && (
          <>
            {/* Customer Menu Hero Banner with Interactive Three.js 3D Element */}
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-white via-[#F8F7F4] to-[#EFECE6] border border-slate-900/10 p-5 sm:p-7 shadow-sm">
              <HeroCoffeeCanvas
                variant="crema"
                className="absolute inset-0 w-full h-full opacity-75"
              />
              <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-2 max-w-xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mono-label px-2.5 py-1 rounded-full bg-[#0F172A] text-white">
                      {activeTableLabel}
                    </span>
                    {happyHour && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#EA580C]/10 px-3 py-1 text-xs font-semibold text-[#EA580C]">
                        <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
                        {copy.happyHourBadge} ({effectiveCafe.happy_hour_discount_pct}% OFF)
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
                      {effectiveCafe.tagline || `Freshly brewed at ${effectiveCafe.name}`}
                    </h2>
                    <SectionInfoButton
                      title="Live Table Menu"
                      description="Browse available drinks and bites, filter by category or Veg-only, and customize any item."
                      steps={[
                        "Tap any item card to pick milk, size, sugar, add-ons, or combo deals.",
                        "Use + to quick-add an item with its default options.",
                        "Sign in when ready to place your order directly to the Kitchen.",
                      ]}
                      theme="crema"
                    />
                  </div>
                  <p className="text-xs sm:text-sm text-[#64748B]">
                    Browse {items.length} menu items, customize milk &amp; add-ons, and send
                    your order live to our bar &amp; kitchen.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="min-h-[44px] px-4 rounded-full bg-white/90 border border-slate-900/15 hover:border-[#EA580C] text-[#0F172A] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition"
                  >
                    <Camera className="w-4 h-4 text-[#EA580C]" />
                    Switch / Scan Table QR
                  </button>
                  {!guestUid && (
                    <Link
                      href={loginRedirectUrl}
                      className="btn-modern min-h-[44px] px-5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-md shadow-[#EA580C]/25"
                    >
                      <LogIn className="w-4 h-4" />
                      Sign In to Place Order
                    </Link>
                  )}
                </div>
              </div>
            </section>

            {/* Responsive 2-Column Layout on Desktop (Menu Grid + Sticky Cart Sidebar) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <main className="lg:col-span-8 xl:col-span-9 space-y-4">
                {/* Search Bar */}
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[#64748B] absolute left-4 top-1/2 -translate-y-1/2"
                    strokeWidth={1.75}
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={copy.searchPlaceholder}
                    className="w-full min-h-[48px] rounded-full bg-white border border-slate-900/10 pl-11 pr-4 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C] shadow-xs"
                  />
                </div>

                {/* Category + Veg Chips */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory("all")}
                    className={`min-h-[40px] px-4 rounded-full text-sm font-medium shrink-0 cursor-pointer ${
                      selectedCategory === "all"
                        ? "bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white font-semibold"
                        : "bg-[#EFECE6] text-[#0F172A]"
                    }`}
                  >
                    {copy.allItems}
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`min-h-[40px] px-4 rounded-full text-sm font-medium shrink-0 cursor-pointer ${
                        selectedCategory === cat.id
                          ? "bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white font-semibold"
                          : "bg-[#EFECE6] text-[#0F172A]"
                      }`}
                    >
                      {lang === "hi" ? cat.name_hi : cat.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setVegOnly((v) => !v)}
                    className={`min-h-[40px] px-3.5 rounded-full text-sm font-medium shrink-0 border flex items-center gap-1.5 cursor-pointer ${
                      vegOnly
                        ? "bg-[#10B981]/15 border-[#10B981] text-[#059669]"
                        : "bg-[#EFECE6] border-transparent text-[#0F172A]"
                    }`}
                  >
                    <Leaf className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={2} />
                    {copy.vegOnly}
                  </button>
                </div>

                {/* Responsive Menu Grid (1 col on mobile, 2 cols on sm+) */}
                {filteredItems.length === 0 ? (
                  <div className="rounded-2xl bg-white border border-slate-900/10 p-6 text-center text-sm text-[#64748B]">
                    No menu items found.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-4">
                    {filteredItems.map((item) => {
                      const name = lang === "hi" ? item.name_hi : item.name;
                      const desc = lang === "hi" ? item.desc_hi : item.desc;
                      const priceInfo = computeItemUnitPrice(item, [], effectiveCafe);
                      const soldOut = !item.is_available;
                      const inCartQty = cart
                        .filter((c) => c.item.id === item.id)
                        .reduce((sum, c) => sum + c.qty, 0);

                      return (
                        <div
                          key={item.id}
                          onClick={() => {
                            if (!soldOut) setDetailItem(item);
                          }}
                          className={`rounded-2xl bg-white border border-slate-900/10 p-3.5 sm:p-4 flex items-center gap-3.5 shadow-sm ${
                            soldOut
                              ? "opacity-50 grayscale cursor-not-allowed"
                              : "card-interactive cursor-pointer hover:border-[#EA580C]/55"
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
                            <p className="text-xs text-[#64748B] line-clamp-1 mt-0.5">
                              {desc}
                            </p>
                            <div className="flex items-center flex-wrap gap-2 mt-1.5">
                              <span className="font-bold text-sm text-[#EA580C] tabular-nums">
                                ₹{priceInfo.unitPrice}
                              </span>
                              {priceInfo.discountPerUnit > 0 && (
                                <span className="text-xs line-through text-[#64748B]">
                                  ₹{item.price}
                                </span>
                              )}
                              {item.options.length > 0 && !soldOut && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFECE6] text-[#64748B]">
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

                          {inCartQty > 0 && !soldOut ? (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center gap-1 rounded-full bg-[#EA580C] text-white px-1.5 py-1 shadow-xs shrink-0"
                            >
                              <button
                                type="button"
                                onClick={() => decrementItemInCart(item.id)}
                                aria-label={`Decrease ${name}`}
                                className="w-7 h-7 rounded-full hover:bg-black/15 flex items-center justify-center cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" strokeWidth={2.5} />
                              </button>
                              <span className="min-w-[1.25rem] text-center text-xs font-extrabold tabular-nums">
                                {inCartQty}
                              </span>
                              <button
                                type="button"
                                onClick={() => quickAddItem(item)}
                                aria-label={`Add another ${name}`}
                                className="w-7 h-7 rounded-full hover:bg-black/15 flex items-center justify-center cursor-pointer"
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
                              className="w-10 h-10 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] disabled:bg-[#EFECE6] text-white flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95"
                            >
                              <Plus className="w-5 h-5" strokeWidth={2.25} />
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
          </>
        )}

        {tab !== "menu" && (
          <div className="w-full">
            {!guestUid ? (
              <div className="max-w-lg mx-auto rounded-3xl bg-white border border-slate-900/10 shadow-sm p-6 sm:p-8 text-center space-y-4">
                <LogIn className="w-9 h-9 text-[#EA580C] mx-auto" strokeWidth={1.75} />
                <h2 className="text-xl font-bold text-[#0F172A]">Sign In Required</h2>
                <p className="text-sm text-[#64748B]">
                  Please sign in to place orders, track preparation, call a waiter, play
                  the table quiz, or view your bills.
                </p>
                <Link
                  href={loginRedirectUrl}
                  className="btn-modern inline-flex min-h-[48px] px-6 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white font-semibold text-sm items-center justify-center gap-2"
                >
                  <LogIn className="w-4 h-4" strokeWidth={2} />
                  Continue to Login
                </Link>
              </div>
            ) : (
              <>
                {justSettledNotice && tab === "track" && activeOrders.length === 0 && (
                  <div className="mb-4 rounded-2xl bg-[#10B981]/10 border border-[#10B981]/35 px-4 py-3 flex items-center justify-between gap-3 text-sm font-semibold text-[#059669]">
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      {justSettledNotice}
                    </span>
                    <button
                      type="button"
                      onClick={() => setJustSettledNotice("")}
                      className="text-xs underline cursor-pointer shrink-0"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {tab === "track" && (
                  <OrderTrackingView
                    order={activeOrder}
                    orders={activeOrders}
                    bill={activeBill}
                    cafe={effectiveCafe}
                    tableToken={tableToken}
                    tableLabel={activeTableLabel}
                    activeCall={activeCall}
                    canShowBill={canShowBill}
                    copy={copy}
                    onGoToMenu={() => setTab("menu")}
                    onGoToBill={() => setTab("bill")}
                  />
                )}

                {tab === "quiz" && table && (
                  <CoffeeQuizView
                    tableId={table.id}
                    tableLabel={activeTableLabel}
                    guestName={guestName}
                    lang={lang}
                    copy={copy}
                  />
                )}

                {tab === "bill" && (
                  <CafeBillsPageView
                    cafe={effectiveCafe}
                    tableLabel={activeTableLabel}
                    activeOrders={activeOrders}
                    consolidatedBillOrder={consolidatedBillOrder}
                    activeBill={activeBill}
                    orderPayments={orderPayments}
                    canShowBill={canShowBill}
                    allCafeBills={allCafeBills}
                    allCafeOrders={allCafeOrders}
                    allCafePayments={allCafePayments}
                    loyaltyPoints={loyaltyPoints}
                    copy={copy}
                    onGoToMenu={() => setTab("menu")}
                    onGoToTrack={() => setTab("track")}
                    onBillSettled={clearAfterBillPaid}
                  />
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Mobile Floating View Cart Pill above bottom bar */}
      {cart.length > 0 && tab === "menu" && (
        <div className="lg:hidden fixed bottom-20 left-0 right-0 z-30 px-4 pointer-events-none">
          <div className="max-w-md mx-auto pointer-events-auto">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="w-full min-h-[52px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white px-5 flex items-center justify-between font-semibold shadow-lg cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5" strokeWidth={1.75} />
                {cartItemCount} item{cartItemCount > 1 ? "s" : ""} · ₹{cartSubtotal}
              </span>
              <span>{copy.viewCart} →</span>
            </button>
          </div>
        </div>
      )}

      {/* Mobile Thumb-Zone Bottom Navigation */}
      <nav
        aria-label="Guest navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-xl border-t border-slate-900/10"
      >
        <div
          className={`max-w-md mx-auto grid ${
            navTabs.length === 4 ? "grid-cols-4" : "grid-cols-3"
          }`}
        >
          {navTabs.map((navItem) => {
            const Icon = navItem.icon;
            const active = tab === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                onClick={() => setTab(navItem.id)}
                className={`min-h-[60px] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer ${
                  active ? "text-[#EA580C]" : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.25 : 1.75} />
                <span>{navItem.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Item Detail Sheet (Screen 02) */}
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

      {/* Mobile Cart & Place Order Bottom Sheet */}
      {cartOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Your cart"
        >
          <div className="w-full max-w-md max-h-[88dvh] overflow-y-auto custom-scrollbar-crema rounded-t-[24px] bg-white text-[#0F172A] p-5 animate-sheet-up">
            {renderCartBody(true)}
          </div>
        </div>
      )}

      {scannerOpen && (
        <QrScannerModal
          onClose={() => setScannerOpen(false)}
          onDetected={(nextToken) => {
            setScannerOpen(false);
            router.push(`/t/${encodeURIComponent(nextToken)}`);
          }}
        />
      )}
    </AppSideShell>
  );
}
