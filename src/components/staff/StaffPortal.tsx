"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  ClipboardList,
  Coffee,
  CreditCard,
  FileText,
  Flame,
  Home,
  LayoutGrid,
  LogOut,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  Smartphone,
  User,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { getAuthHeaders, getFirebaseDb } from "@/lib/firebase-client";
import { computeTableAvailability } from "@/lib/cafe-security";
import { openPrintablePdfInvoice } from "@/lib/invoice-pdf";
import { computeTicketUrgency } from "@/lib/pricing";
import {
  playNewOrderAlert,
  playReadyBell,
  playWaiterAlert,
  speakAlert,
  unlockAudio,
} from "@/lib/sound";
import type {
  CafeConfig,
  CafeTable,
  MenuItem,
  Order,
  Payment,
  TableStatus,
  WaiterCall,
} from "@/lib/types";
import type { AuthenticatedStaff } from "@/components/StaffAuthGate";
import { AppSideShell } from "@/components/ui/AppSideShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";

type StaffTab = "orders" | "payments" | "floor" | "manual";

const TABLE_STATUS_COLORS: Record<TableStatus, { color: string; label: string }> = {
  idle: { color: "#94A3B8", label: "IDLE" },
  ordering: { color: "#3B82F6", label: "ORDERING" },
  eating: { color: "#10B981", label: "EATING" },
  bill: { color: "#F59E0B", label: "BILL" },
  help: { color: "#EF4444", label: "HELP" },
};

export function StaffPortal({
  staff,
  onSignOut,
}: {
  staff: AuthenticatedStaff;
  onSignOut: () => Promise<void>;
}) {
  const [tab, setTab] = useState<StaffTab>("orders");
  const [muted, setMuted] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [waiterAlarmUntilMs, setWaiterAlarmUntilMs] = useState(0);
  const [hasGeoFence, setHasGeoFence] = useState(false);
  const [geoRadiusM, setGeoRadiusM] = useState(150);
  const [antiFakeEnabled, setAntiFakeEnabled] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [cafe, setCafe] = useState<CafeConfig | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [waiterCalls, setWaiterCalls] = useState<WaiterCall[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [observedAmount, setObservedAmount] = useState("");
  const [noteEdits, setNoteEdits] = useState<Record<string, string>>({});
  const [transferTableId, setTransferTableId] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [actionErr, setActionErr] = useState("");
  const [busy, setBusy] = useState(false);

  // Manual walk-in order state
  const [manualTableId, setManualTableId] = useState("");
  const [manualGuestName, setManualGuestName] = useState("");
  const [manualNote, setManualNote] = useState("");
  const [manualCart, setManualCart] = useState<Record<string, number>>({});

  const prevPlacedIdsRef = useRef<Set<string> | null>(null);
  const prevReadyIdsRef = useRef<Set<string> | null>(null);
  const prevOpenCallIdsRef = useRef<Set<string> | null>(null);
  const mutedRef = useRef(muted);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    const handleFirstTap = () => {
      void unlockAudio().then((state) => {
        if (state === "running") setAudioUnlocked(true);
      });
    };
    window.addEventListener("pointerdown", handleFirstTap, { once: true });
    return () => window.removeEventListener("pointerdown", handleFirstTap);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    getAuthHeaders()
      .then((headers) => fetch("/api/staff/me", { headers }))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.cafeSecurity) return;
        setHasGeoFence(Boolean(data.cafeSecurity.has_geo_fence));
        setGeoRadiusM(Number(data.cafeSecurity.geo_radius_m) || 150);
        setAntiFakeEnabled(Boolean(data.cafeSecurity.anti_fake_order_enabled));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const cafeId = staff.cafe_id || DEFAULT_CAFE_ID;
    const db = getFirebaseDb();

    const unsubCafe = onSnapshot(doc(db, "cafes", cafeId), (snap) => {
      if (snap.exists()) {
        setCafe({ id: snap.id, ...(snap.data() as Omit<CafeConfig, "id">) });
      }
    });

    const unsubOrders = onSnapshot(
      query(collection(db, "orders"), where("cafe_id", "==", cafeId)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Order, "id">),
        }));
        list.sort((a, b) => b.order_number - a.order_number);

        const incomingIds = new Set(
          list
            .filter((o) => o.status === "placed" || o.status === "confirmed")
            .map((o) => o.id)
        );
        if (prevPlacedIdsRef.current) {
          for (const id of incomingIds) {
            if (!prevPlacedIdsRef.current.has(id)) {
              playNewOrderAlert(mutedRef.current);
              break;
            }
          }
        }
        prevPlacedIdsRef.current = incomingIds;

        const readyOrdersNow = list.filter((o) => o.status === "ready");
        const readyIds = new Set(readyOrdersNow.map((o) => o.id));
        if (prevReadyIdsRef.current) {
          const newlyReady = readyOrdersNow.filter(
            (o) => !prevReadyIdsRef.current!.has(o.id)
          );
          if (newlyReady.length > 0) {
            playReadyBell(mutedRef.current);
            const firstReady = newlyReady[0];
            speakAlert(
              `Order ${firstReady.order_number} is ready for ${firstReady.table_label}`,
              mutedRef.current
            );
          }
        }
        prevReadyIdsRef.current = readyIds;

        setOrders(list);
        setSelectedOrderId((prev) => prev ?? list[0]?.id ?? null);
      }
    );

    const unsubTables = onSnapshot(
      query(collection(db, "tables"), where("cafe_id", "==", cafeId)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CafeTable, "id">),
        }));
        list.sort((a, b) => (a.number ?? 99) - (b.number ?? 99));
        setTables(list);
        setManualTableId((prev) => (prev && list.some((t) => t.id === prev) ? prev : list[0]?.id ?? ""));
      }
    );

    const unsubPayments = onSnapshot(
      query(collection(db, "payments"), where("cafe_id", "==", cafeId)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Payment, "id">),
        }));
        list.sort((a, b) => b.created_at.localeCompare(a.created_at));
        setPayments(list);
      }
    );

    const unsubCalls = onSnapshot(
      query(collection(db, "waiter_calls"), where("cafe_id", "==", cafeId)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WaiterCall, "id">),
        }));
        list.sort((a, b) => b.created_at.localeCompare(a.created_at));

        const openCallsNow = list.filter((c) => c.status === "open");
        const openIds = new Set(openCallsNow.map((c) => c.id));
        if (prevOpenCallIdsRef.current) {
          const newlyOpened = openCallsNow.filter(
            (c) => !prevOpenCallIdsRef.current!.has(c.id)
          );
          if (newlyOpened.length > 0) {
            playWaiterAlert(mutedRef.current);
            const firstCall = newlyOpened[0];
            speakAlert(
              `Waiter call from ${firstCall.table_label} for ${firstCall.reason}`,
              mutedRef.current
            );
            setWaiterAlarmUntilMs(Date.now() + 10_000);
          }
        }
        prevOpenCallIdsRef.current = openIds;

        setWaiterCalls(list);
      }
    );

    const unsubMenu = onSnapshot(
      query(collection(db, "menu_items"), where("cafe_id", "==", cafeId)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MenuItem, "id">),
        }));
        list.sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
        setMenuItems(list);
      }
    );

    return () => {
      unsubCafe();
      unsubOrders();
      unsubTables();
      unsubPayments();
      unsubCalls();
      unsubMenu();
    };
  }, [staff.cafe_id]);

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== "paid" && o.status !== "cancelled"),
    [orders]
  );
  const selectedOrder =
    activeOrders.find((o) => o.id === selectedOrderId) ?? activeOrders[0] ?? null;

  const pendingPayments = useMemo(
    () =>
      payments.filter(
        (p) => p.status === "pending" || p.status === "awaiting_confirm"
      ),
    [payments]
  );
  const selectedPayment =
    pendingPayments.find((p) => p.id === selectedPaymentId) ??
    pendingPayments[0] ??
    null;

  const openCalls = useMemo(
    () => waiterCalls.filter((c) => c.status !== "resolved"),
    [waiterCalls]
  );

  const readyOrders = useMemo(
    () => activeOrders.filter((o) => o.status === "ready"),
    [activeOrders]
  );

  const hasOpenUnackedCall = openCalls.some((c) => c.status === "open");
  const remainingAlarmSec =
    waiterAlarmUntilMs > nowMs
      ? Math.max(0, Math.ceil((waiterAlarmUntilMs - nowMs) / 1000))
      : 0;

  // Ring loud waiter bell repeatedly for up to 10 seconds when a customer calls waiter
  useEffect(() => {
    if (muted || !hasOpenUnackedCall || waiterAlarmUntilMs <= Date.now()) return;
    const intervalId = window.setInterval(() => {
      if (Date.now() >= waiterAlarmUntilMs) {
        setWaiterAlarmUntilMs(0);
        return;
      }
      playWaiterAlert(false);
    }, 1250);
    return () => window.clearInterval(intervalId);
  }, [muted, hasOpenUnackedCall, waiterAlarmUntilMs]);

  const noteDraft = selectedOrder
    ? noteEdits[selectedOrder.id] ?? selectedOrder.note ?? ""
    : "";

  async function runAction(fn: () => Promise<void>) {
    setActionMsg("");
    setActionErr("");
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  async function sendToKitchen(orderId: string) {
    await runAction(async () => {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/orders/${orderId}/confirm`, {
        method: "POST",
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Confirm failed");
      setActionMsg(`Order #${data.order.order_number} sent to Bar & Kitchen!`);
    });
  }

  async function updateOrderAction(orderId: string, payload: Record<string, unknown>) {
    await runAction(async () => {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      setActionMsg("Order updated live.");
    });
  }

  async function handlePaymentDecision(
    paymentId: string,
    decision: "confirm" | "reject" | "refund_noted",
    forceMismatch = false
  ) {
    await runAction(async () => {
      const headers = await getAuthHeaders();
      const url =
        decision === "confirm"
          ? `/api/payments/${paymentId}/confirm`
          : `/api/payments/${paymentId}/reject`;
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          pin: pinInput.trim(),
          ...(decision === "confirm" && observedAmount
            ? { observed_amount: Number(observedAmount), force_mismatch: forceMismatch }
            : {}),
          ...(decision === "refund_noted" ? { mode: "refund_noted" } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Payment update failed");
      setPinInput("");
      setObservedAmount("");
      setActionMsg(
        decision === "confirm"
          ? `Payment ${data.payment.upi_ref} confirmed! Bill status: ${data.billStatus}`
          : `Payment marked ${data.payment.status}.`
      );
    });
  }

  async function resetTableFree(tableId: string) {
    await runAction(async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/tables", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ id: tableId, reset_idle: true }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Could not free table");
      setActionMsg(`${d.table?.label || "Table"} marked Available!`);
    });
  }

  async function handleCallAck(callId: string, status: "acked" | "resolved") {
    setWaiterAlarmUntilMs(0);
    await runAction(async () => {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/waiter-calls/${callId}/ack`, {
        method: "POST",
        headers,
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update call");
      setActionMsg(`Alert ${status === "acked" ? "acknowledged" : "resolved"}.`);
    });
  }

  async function submitManualOrder(e: React.FormEvent) {
    e.preventDefault();
    const lines = Object.entries(manualCart)
      .filter(([, qty]) => qty > 0)
      .map(([item_id, qty]) => ({ item_id, qty }));
    if (lines.length === 0) {
      setActionErr("Select at least 1 item for walk-in order.");
      return;
    }

    if (!manualTableId) {
      setActionErr("No active table available. Ask Owner to add tables first.");
      return;
    }

    await runAction(async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/orders", {
        method: "POST",
        headers,
        body: JSON.stringify({
          table_id: manualTableId,
          manual: true,
          guest_name: manualGuestName.trim() || "Walk-in Guest",
          note: manualNote,
          idem_key: `manual_${manualTableId}_${Date.now()}`,
          items: lines,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Manual order failed");
      setManualCart({});
      setManualNote("");
      setSelectedOrderId(data.order.id);
      setTab("orders");
      setActionMsg(
        `Walk-in order #${data.order.order_number} created & sent to Bar/Kitchen!`
      );
    });
  }

  const placedOrdersBadge = activeOrders.filter(
    (o) => o.status === "placed" || o.status === "confirmed"
  ).length;

  return (
    <AppSideShell
      theme="dark"
      brandName={cafe?.name || "Smart Cafe"}
      brandLogoUrl={cafe?.logo_url}
      subtitle="STAFF TABLET"
      brandHref="/staff"
      footerMeta={{
        tagline: cafe?.tagline,
        contactEmail: cafe?.contact_email,
        contactPhone: cafe?.contact_phone,
        location: cafe?.location,
        openingHours: cafe?.opening_hours,
      }}
      showFooter
      sections={[
        {
          heading: "Floor Operations",
          items: [
            {
              id: "orders",
              label: "Orders",
              icon: ClipboardList,
              badge: placedOrdersBadge > 0 ? placedOrdersBadge : undefined,
              active: tab === "orders",
              onClick: () => setTab("orders"),
            },
            {
              id: "payments",
              label: "Payments",
              icon: CreditCard,
              badge: pendingPayments.length > 0 ? pendingPayments.length : undefined,
              active: tab === "payments",
              onClick: () => setTab("payments"),
            },
            {
              id: "floor",
              label: "Floor Map",
              icon: LayoutGrid,
              badge: openCalls.length > 0 ? `${openCalls.length} CALL` : undefined,
              accent: openCalls.length > 0,
              active: tab === "floor",
              onClick: () => setTab("floor"),
            },
            {
              id: "manual",
              label: "Walk-in Order",
              icon: Plus,
              active: tab === "manual",
              onClick: () => setTab("manual"),
            },
          ],
        },
        {
          heading: "Portals",
          items: [
            ...(staff.role === "owner"
              ? [
                  {
                    id: "owner-dashboard",
                    label: "Owner Dashboard",
                    icon: BarChart3,
                    href: "/owner",
                    accent: true,
                  },
                ]
              : []),
            { id: "kitchen", label: "Kitchen Display (KDS)", icon: Flame, href: "/kitchen" },
            { id: "customer", label: "Customer Portal", icon: Smartphone, href: "/customer" },
            { id: "profile", label: "Staff Profile", icon: User, href: "/staff/profile" },
            { id: "home", label: "Platform Home", icon: Home, href: "/" },
          ],
        },
      ]}
      topRightSlot={
        <div className="flex items-center gap-2">
          {antiFakeEnabled && hasGeoFence && (
            <span
              title="Only guests inside the pinned cafe GPS radius can place orders"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#141821] border border-[#10B981]/35 px-3 py-1 text-[11px] font-semibold text-[#34D399]"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
              GPS Geo-Fence: {geoRadiusM}m
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full bg-[#10B981]/15 px-2.5 py-1 text-[11px] font-semibold text-[#34D399]">
            <span className="w-2 h-2 rounded-full bg-[#10B981] animate-live-dot" />
            LIVE
          </span>
          <button
            type="button"
            onClick={() => {
              void unlockAudio().then((state) => {
                if (state === "running") {
                  setAudioUnlocked(true);
                  playWaiterAlert(false);
                }
              });
            }}
            className={`min-h-[38px] px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 border cursor-pointer ${
              audioUnlocked
                ? "bg-[#141821] text-[#34D399] border-[#10B981]/35"
                : "bg-[#EA580C] text-white border-[#EA580C] animate-pulse"
            }`}
          >
            <BellRing className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {audioUnlocked ? "Test Sound" : "Enable Loud Sound"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              void unlockAudio();
              setAudioUnlocked(true);
              setMuted((m) => !m);
            }}
            aria-label={muted ? "Unmute alerts" : "Mute alerts"}
            className="min-h-[38px] w-10 rounded-full bg-[#141821] border border-white/15 flex items-center justify-center text-[#94A3B8] cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4" strokeWidth={1.75} />
            ) : (
              <Volume2 className="w-4 h-4 text-[#10B981]" strokeWidth={1.75} />
            )}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            className="min-h-[38px] px-3 rounded-full bg-[#141821] border border-white/15 flex items-center gap-1.5 text-xs font-semibold text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <LogOut className="w-4 h-4" strokeWidth={1.75} />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      }
      sidebarFooterSlot={
        <div className="space-y-2">
          <div className="rounded-xl bg-[#141821] border border-white/10 px-3 py-2 text-xs">
            <p className="font-semibold text-white truncate">{staff.name}</p>
            <p className="text-[10px] text-[#94A3B8] uppercase">{staff.role}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[38px] rounded-xl bg-[#141821] border border-white/10 text-xs font-semibold text-[#CBD5E1] hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
            Sign Out
          </button>
        </div>
      }
    >

      {openCalls.length > 0 && (
        <div
          role="region"
          aria-label="Live waiter call alerts"
          className="no-print px-4 sm:px-6 pt-3 space-y-2"
        >
          <div
            className={`rounded-2xl p-3.5 space-y-2.5 border-2 ${
              remainingAlarmSec > 0 && hasOpenUnackedCall
                ? "bg-[#EF4444]/20 border-[#EF4444] shadow-lg shadow-[#EF4444]/20"
                : "bg-[#EF4444]/10 border-[#EF4444]/50"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="mono-label text-red-200 flex items-center gap-2 font-bold">
                <Bell className="w-4 h-4 text-[#EF4444] animate-bounce" strokeWidth={2} />
                LIVE WAITER CALLS ({openCalls.length})
                {remainingAlarmSec > 0 && hasOpenUnackedCall && (
                  <span className="px-2 py-0.5 rounded-full bg-[#EF4444] text-white text-[10px] font-extrabold animate-pulse">
                    ALARM {remainingAlarmSec}s
                  </span>
                )}
                <SectionInfoButton
                  title="Live Waiter Call Alerts"
                  description="Customer table requests ring loudly for 10 seconds with the exact table number."
                  steps={[
                    "Tap 'On my way' to notify the guest's screen and stop the alarm.",
                    "Tap 'Done ✓' once the request (Water, Napkins, Bill, or General) is fulfilled.",
                  ]}
                  theme="dark"
                />
              </div>
              <div className="flex items-center gap-3">
                {remainingAlarmSec > 0 && (
                  <button
                    type="button"
                    onClick={() => setWaiterAlarmUntilMs(0)}
                    className="min-h-[30px] px-3 rounded-full bg-[#0B0D11] border border-[#EF4444]/50 text-[11px] font-bold text-red-200 cursor-pointer"
                  >
                    Silence Alarm
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTab("floor")}
                  className="text-xs font-semibold text-[#CBD5E1] underline underline-offset-4 cursor-pointer"
                >
                  Open Floor Map
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {openCalls.map((call) => {
                const timer = computeTicketUrgency(call.created_at, nowMs);
                return (
                  <div
                    key={call.id}
                    className="rounded-xl bg-[#0B0D11] border border-[#EF4444]/50 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-[#EF4444] text-white font-mono text-[11px] font-extrabold shrink-0">
                          {call.table_label}
                        </span>
                        <span className="text-sm font-bold text-white truncate">
                          {call.reason}
                        </span>
                      </div>
                      <p className="font-mono text-xs text-red-300 mt-1">
                        {call.status === "acked"
                          ? `Acked by ${call.acked_by || "Staff"} · `
                          : "Calling Waiter · "}
                        {timer.formatted}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {call.status === "open" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCallAck(call.id, "acked")}
                          className="min-h-[38px] px-3 rounded-full bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
                        >
                          On my way
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleCallAck(call.id, "resolved")}
                        className="min-h-[38px] px-3 rounded-full bg-[#10B981] text-white text-xs font-semibold cursor-pointer"
                      >
                        Done ✓
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* LIVE FOOD READY FOR PICKUP / SERVE BANNER (FROM KITCHEN CHEF) */}
      {readyOrders.length > 0 && (
        <div
          role="region"
          aria-label="Food ready to serve alerts"
          className="no-print px-4 sm:px-6 pt-3"
        >
          <div className="rounded-2xl bg-[#10B981]/10 border-2 border-[#10B981] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="mono-label text-emerald-200 flex items-center gap-2 font-bold">
                <Coffee className="w-4 h-4 text-[#10B981] animate-bounce" strokeWidth={2} />
                FOOD READY TO SERVE ({readyOrders.length}) — PICK UP FROM KITCHEN
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {readyOrders.map((ord) => {
                const readyTimer = computeTicketUrgency(
                  ord.ready_at || ord.updated_at,
                  nowMs
                );
                const activeItems = ord.items.filter((i) => i.status !== "cancelled");
                return (
                  <div
                    key={`ready_${ord.id}`}
                    className="rounded-xl bg-[#0B0D11] border border-[#10B981]/50 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-[#10B981] text-white font-mono text-[11px] font-extrabold shrink-0">
                          {ord.table_label}
                        </span>
                        <span className="text-sm font-bold text-white truncate">
                          Order #{ord.order_number} · {ord.guest_name}
                        </span>
                      </div>
                      <p className="text-xs text-[#CBD5E1] truncate mt-1">
                        {activeItems.map((i) => `${i.name} ×${i.qty}`).join(", ")}
                      </p>
                      <p className="font-mono text-[11px] text-[#34D399] mt-0.5">
                        Ready {readyTimer.formatted} ago
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        updateOrderAction(ord.id, { action: "status", status: "served" })
                      }
                      className="min-h-[38px] px-3.5 rounded-full bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold shrink-0 cursor-pointer"
                    >
                      Mark Served ✓
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {(actionMsg || actionErr) && (
        <div className="no-print px-6 pt-3">
          {actionMsg && (
            <div className="rounded-xl bg-[#10B981]/15 border border-[#10B981]/40 px-4 py-2.5 text-sm text-emerald-200">
              {actionMsg}
            </div>
          )}
          {actionErr && (
            <div
              role="alert"
              className="rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 px-4 py-2.5 text-sm text-red-200"
            >
              {actionErr}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: ORDERS (Landscape left list + right detail) */}
      {tab === "orders" && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 sm:p-6">
          <section className="no-print lg:col-span-5 rounded-2xl bg-[#141821] border border-white/10 p-4 space-y-3 overflow-y-auto custom-scrollbar max-h-[calc(100dvh-130px)]">
            <div className="flex items-center justify-between">
              <div className="mono-label text-[#D4A373] flex items-center gap-2">
                ACTIVE ORDERS ({activeOrders.length})
                <SectionInfoButton
                  title="Staff Active Orders"
                  description="Manage live customer and walk-in orders, edit kitchen notes, transfer tables, or mark served."
                  steps={[
                    "Customer orders auto-confirm straight to Bar & Kitchen.",
                    "Select any order to cancel individual items (auto-adjusts GST), move tables, print KOT/Bill, or Mark Served.",
                  ]}
                  theme="dark"
                />
              </div>
            </div>
            {activeOrders.length === 0 ? (
              <p className="text-sm text-[#94A3B8] py-8 text-center">
                Abhi koi active order nahi hai.
              </p>
            ) : (
              activeOrders.map((ord) => {
                const isSelected = selectedOrder?.id === ord.id;
                const isNew = ord.status === "placed";
                const urgency = computeTicketUrgency(ord.placed_at, nowMs);
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => setSelectedOrderId(ord.id)}
                    className={`w-full text-left rounded-2xl p-4 border transition cursor-pointer ${
                      isSelected
                        ? "bg-[#1C2230] border-[#EA580C]"
                        : "bg-[#0B0D11]/85 border-white/10 hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-bold text-white">
                          {ord.table_label}
                        </span>
                        <span className="font-mono text-xs text-[#94A3B8]">
                          #{ord.order_number}
                        </span>
                      </div>
                      <span
                        className={`mono-label px-2.5 py-1 rounded-full text-white ${
                          isNew
                            ? "bg-[#EA580C]"
                            : ord.status === "ready"
                            ? "bg-[#10B981]"
                            : ord.status === "served"
                            ? "bg-[#3B82F6]"
                            : "bg-[#F59E0B] text-[#0B0D11]"
                        }`}
                      >
                        {isNew ? "NEW" : ord.status}
                      </span>
                    </div>
                    <p className="text-sm text-[#CBD5E1] mt-2 line-clamp-2">
                      {ord.items
                        .filter((i) => i.status !== "cancelled")
                        .map((i) => `${i.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`)
                        .join(" · ")}
                    </p>
                    <div className="flex items-center justify-between text-xs text-[#94A3B8] mt-2 font-mono">
                      <span>₹{ord.total}</span>
                      <span>{urgency.formatted}</span>
                    </div>
                  </button>
                );
              })
            )}
          </section>

          <section className="lg:col-span-7 rounded-2xl bg-[#141821] border border-white/10 p-5 flex flex-col justify-between">
            {!selectedOrder ? (
              <div className="flex-1 flex items-center justify-center text-[#94A3B8] text-sm">
                Select an order from the left list
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                  <div>
                    <p className="mono-label text-[#94A3B8]">
                      {selectedOrder.table_label} · {selectedOrder.guest_count} GUESTS ·{" "}
                      {selectedOrder.guest_name}
                    </p>
                    <h2 className="text-2xl font-bold text-white mt-1 tabular-nums">
                      {selectedOrder.items.filter((i) => i.status !== "cancelled").length}{" "}
                      items · ₹{selectedOrder.total}
                    </h2>
                  </div>
                  <div className="no-print flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!cafe) return;
                        void openPrintablePdfInvoice({
                          order: selectedOrder,
                          cafe,
                          payments: payments.filter((p) => p.order_id === selectedOrder.id),
                        });
                      }}
                      className="min-h-[48px] px-4 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-sm font-semibold text-white flex items-center gap-2 cursor-pointer"
                    >
                      <FileText className="w-4 h-4" strokeWidth={1.75} />
                      GST Bill PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="min-h-[48px] px-4 rounded-full bg-[#0B0D11] border border-white/15 text-sm font-medium text-[#CBD5E1] flex items-center gap-2 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" strokeWidth={1.75} />
                      Print KOT
                    </button>
                  </div>
                </div>

                {/* Order items with cancel */}
                <div className="space-y-2.5">
                  {selectedOrder.items.map((item) => {
                    const cancelled = item.status === "cancelled";
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl bg-[#0B0D11]/90 border border-white/10 p-3.5 flex items-center justify-between gap-3 ${
                          cancelled ? "opacity-45 line-through" : ""
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-base text-white">
                              {item.name} ×{item.qty}
                            </span>
                            <span className="mono-label px-2 py-0.5 rounded bg-[#141821] text-[#D4A373]">
                              {item.station}
                            </span>
                          </div>
                          {(item.options.size ||
                            item.options.milk ||
                            item.options.sugar ||
                            item.note) && (
                            <p className="text-xs text-[#94A3B8] mt-0.5">
                              {[
                                item.options.size,
                                item.options.milk,
                                item.options.sugar,
                                ...(item.options.addons ?? []),
                                item.note,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-sm font-semibold text-[#CBD5E1]">
                            ₹{item.line_total}
                          </span>
                          {!cancelled && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                updateOrderAction(selectedOrder.id, {
                                  action: "item_cancel",
                                  item_id: item.id,
                                })
                              }
                              className="no-print min-h-[44px] px-3 rounded-full bg-[#EF4444]/15 hover:bg-[#EF4444]/30 text-xs font-semibold text-red-200 cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Edit note + Table transfer */}
                <div className="no-print grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={noteDraft}
                      onChange={(e) =>
                        setNoteEdits((prev) => ({
                          ...prev,
                          [selectedOrder.id]: e.target.value,
                        }))
                      }
                      placeholder="Kitchen / bar note..."
                      className="flex-1 min-h-[48px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        updateOrderAction(selectedOrder.id, {
                          action: "edit_note",
                          note: noteDraft,
                        })
                      }
                      className="min-h-[48px] px-4 rounded-xl bg-[#1C2230] border border-white/15 text-xs font-semibold text-white cursor-pointer"
                    >
                      Save Note
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <CustomSelect
                      theme="dark"
                      size="lg"
                      className="flex-1"
                      ariaLabel="Transfer to table"
                      value={transferTableId}
                      onChange={setTransferTableId}
                      placeholder="Transfer table..."
                      options={tables
                        .filter((t) => t.id !== selectedOrder.table_id && !t.is_takeaway)
                        .map((t) => ({
                          value: t.id,
                          label: t.label,
                          badge: t.seats ? `${t.seats} seats` : undefined,
                        }))}
                    />
                    <button
                      type="button"
                      disabled={busy || !transferTableId}
                      onClick={() =>
                        updateOrderAction(selectedOrder.id, {
                          action: "transfer_table",
                          target_table_id: transferTableId,
                        })
                      }
                      className="min-h-[48px] px-4 rounded-xl bg-[#1C2230] border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <ArrowRightLeft className="w-4 h-4" strokeWidth={1.75} />
                      Move
                    </button>
                  </div>
                </div>

                {/* Primary Big Action Button */}
                <div className="no-print pt-3 flex flex-wrap gap-3">
                  {selectedOrder.status === "placed" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => sendToKitchen(selectedOrder.id)}
                      className="flex-1 min-h-[54px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white font-bold text-base flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Send className="w-5 h-5" strokeWidth={1.75} />
                      Send to bar &amp; kitchen →
                    </button>
                  )}

                  {(selectedOrder.status === "confirmed" ||
                    selectedOrder.status === "preparing" ||
                    selectedOrder.status === "ready") && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        updateOrderAction(selectedOrder.id, {
                          action: "status",
                          status: "served",
                        })
                      }
                      className="flex-1 min-h-[54px] rounded-full bg-[#10B981] hover:bg-[#059669] text-white font-bold text-base flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CheckCircle2 className="w-5 h-5" strokeWidth={2} />
                      Mark Served
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: PAYMENTS TO CONFIRM */}
      {tab === "payments" && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 sm:p-6">
          <section className="lg:col-span-5 rounded-2xl bg-[#141821] border border-white/10 p-4 space-y-3">
            <div className="mono-label text-[#D4A373] flex items-center gap-2">
              PAYMENTS TO CONFIRM ({pendingPayments.length})
              <SectionInfoButton
                title="Paytm UPI & Cash Payment Verification"
                description="Verify incoming customer payments against Paytm Business / Soundbox before confirming."
                steps={[
                  "Check the Amount and Note/Ref in your Paytm Business app (never trust screenshots alone).",
                  "Enter your 4–6 digit Staff PIN and tap Confirm paid ✓ (or Not received if missing).",
                ]}
                theme="dark"
              />
            </div>
            {pendingPayments.length === 0 ? (
              <p className="text-sm text-[#94A3B8] py-8 text-center">
                Koi pending payment confirmation nahi hai.
              </p>
            ) : (
              pendingPayments.map((p) => {
                const active = selectedPayment?.id === p.id;
                const urgency = computeTicketUrgency(p.created_at, nowMs);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPaymentId(p.id)}
                    className={`w-full text-left rounded-2xl p-4 border transition cursor-pointer ${
                      active
                        ? "bg-[#1C2230] border-[#EA580C]"
                        : "bg-[#0B0D11]/85 border-white/10"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">
                        {p.table_label} · {p.payer_label}
                      </span>
                      <span className="mono-label px-2 py-0.5 rounded bg-[#F59E0B]/20 text-[#FBBF24]">
                        {p.provider === "cash" ? "CASH" : "UPI"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between mt-2">
                      <span className="text-2xl font-bold text-[#FB923C] tabular-nums">
                        ₹{p.amount}
                      </span>
                      <span className="font-mono text-xs text-[#94A3B8]">
                        pending {urgency.formatted}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </section>

          <section className="lg:col-span-7 rounded-2xl bg-[#141821] border border-white/10 p-6">
            {!selectedPayment ? (
              <div className="h-full flex items-center justify-center text-[#94A3B8] text-sm">
                Select a payment request to verify in Paytm Business app
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div>
                    <p className="mono-label text-[#94A3B8]">
                      REF {selectedPayment.upi_ref} ·{" "}
                      {selectedPayment.provider === "cash" ? "CASH" : "PAYTM UPI"}
                    </p>
                    <h2 className="text-3xl font-bold text-white mt-1 tabular-nums">
                      ₹{selectedPayment.amount}
                    </h2>
                  </div>
                  {selectedPayment.utr_last6 && (
                    <div className="rounded-xl bg-[#0B0D11] border border-[#10B981]/40 px-4 py-2 text-right">
                      <span className="mono-label text-[#94A3B8] block">GUEST UTR</span>
                      <span className="font-mono text-base font-bold text-[#34D399]">
                        ...{selectedPayment.utr_last6}
                      </span>
                    </div>
                  )}
                </div>

                {/* Verification guidance tailored cleanly to Cash vs Paytm UPI */}
                {selectedPayment.provider === "cash" ? (
                  <div className="rounded-2xl bg-[#0B0D11] border border-[#10B981]/35 p-4 space-y-2.5">
                    <p className="text-sm font-semibold text-[#CBD5E1] flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#10B981]" strokeWidth={1.75} />
                      Cash Collection Verification:
                    </p>
                    <ul className="text-sm text-[#94A3B8] space-y-1.5 pl-6 list-disc">
                      <li>
                        Collect cash{" "}
                        <strong className="text-white">₹{selectedPayment.amount}</strong>{" "}
                        from {selectedPayment.table_label} ({selectedPayment.payer_label})
                      </li>
                      <li>Verify note/coin count before confirming</li>
                      <li>
                        Receipt Ref ={" "}
                        <strong className="font-mono text-white">
                          {selectedPayment.upi_ref}
                        </strong>
                      </li>
                    </ul>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#0B0D11] border border-white/15 p-4 space-y-2.5">
                    <p className="text-sm font-semibold text-[#CBD5E1] flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#FB923C]" strokeWidth={1.75} />
                      Check in Paytm Business app / Soundbox (screenshot kabhi nahi):
                    </p>
                    <ul className="text-sm text-[#94A3B8] space-y-1.5 pl-6 list-disc">
                      <li>
                        Amount = <strong className="text-white">₹{selectedPayment.amount}</strong>
                      </li>
                      <li>Time = just now</li>
                      <li>
                        Note / Ref ={" "}
                        <strong className="font-mono text-white">
                          {selectedPayment.upi_note}
                        </strong>{" "}
                        /{" "}
                        <strong className="font-mono text-white">
                          {selectedPayment.upi_ref}
                        </strong>
                      </li>
                    </ul>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#94A3B8] mb-1.5">
                      Received Amount Check (optional mismatch guard)
                    </label>
                    <input
                      type="number"
                      value={observedAmount}
                      onChange={(e) => setObservedAmount(e.target.value)}
                      placeholder={String(selectedPayment.amount)}
                      className="w-full min-h-[48px] rounded-xl bg-[#0B0D11] border border-white/15 px-4 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#94A3B8] mb-1.5">
                      Staff PIN required *
                    </label>
                    <input
                      type="password"
                      name="staff_confirm_pin"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      placeholder="Enter staff PIN"
                      className="w-full min-h-[48px] rounded-xl bg-[#0B0D11] border border-white/15 px-4 text-sm font-mono text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    disabled={busy || !pinInput}
                    onClick={() => handlePaymentDecision(selectedPayment.id, "confirm")}
                    className="flex-1 min-h-[52px] rounded-full bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-white font-bold text-base flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Check className="w-5 h-5" strokeWidth={2.25} />
                    Confirm paid ✓
                  </button>
                  <button
                    type="button"
                    disabled={busy || !pinInput}
                    onClick={() => handlePaymentDecision(selectedPayment.id, "reject")}
                    className="min-h-[52px] px-6 rounded-full bg-[#EF4444] hover:bg-[#DC2626] disabled:opacity-50 text-white font-bold text-base flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <XCircle className="w-5 h-5" strokeWidth={1.75} />
                    Not received
                  </button>
                  <button
                    type="button"
                    disabled={busy || !pinInput}
                    onClick={() =>
                      handlePaymentDecision(selectedPayment.id, "refund_noted")
                    }
                    className="min-h-[52px] px-5 rounded-full bg-[#0B0D11] border border-white/15 disabled:opacity-50 text-xs font-semibold text-[#CBD5E1] cursor-pointer"
                  >
                    Refund noted
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: LIVE FLOOR MAP + WAITER CALL ALERTS */}
      {tab === "floor" && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 sm:p-6">
          <section className="lg:col-span-7 rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="mono-label text-[#D4A373] flex items-center gap-2">
                FLOOR MAP · LIVE
                <SectionInfoButton
                  title="Live Floor Map"
                  description="Color-coded overview of every table's current live status."
                  steps={[
                    "Blue = Ordering, Emerald = Available, Amber = Clearing, Crimson = Busy/Waiter Call.",
                    "Open waiter calls appear in the alert panel on the right and in the top banner.",
                  ]}
                  theme="dark"
                />
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {(["ordering", "eating", "bill", "help"] as const).map((st) => (
                  <span key={st} className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: TABLE_STATUS_COLORS[st].color }}
                    />
                    {TABLE_STATUS_COLORS[st].label}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {tables.map((t) => {
                const avail = computeTableAvailability(t, "", nowMs);
                const hasLiveOrder = activeOrders.some((o) => o.table_id === t.id);
                const st =
                  avail.state === "clearing"
                    ? { color: "#F59E0B", label: `CLEARING ${avail.cooldownSec}s` }
                    : avail.state === "busy_other" || hasLiveOrder
                    ? { color: "#EF4444", label: "BUSY" }
                    : { color: "#10B981", label: "AVAILABLE" };
                return (
                  <div
                    key={t.id}
                    className={`rounded-2xl bg-[#0B0D11] p-4 flex flex-col items-center justify-center text-center gap-1.5 border-2 transition ${
                      avail.state === "clearing" ? "animate-pulse" : ""
                    }`}
                    style={{ borderColor: st.color }}
                  >
                    <span className="text-lg font-bold text-white">
                      {t.is_takeaway ? "COUNTER" : `T${t.number}`}
                    </span>
                    <span
                      className="mono-label font-bold"
                      style={{ color: st.color }}
                    >
                      {st.label}
                    </span>
                    <span className="text-[11px] text-[#94A3B8]">
                      {t.seats > 0 ? `${t.seats} seats` : "Takeaway"}
                    </span>
                    {!t.is_takeaway && avail.state !== "available" && !hasLiveOrder && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => resetTableFree(t.id)}
                        className="mt-1 px-2.5 py-1 rounded-full bg-[#141821] border border-[#10B981]/40 text-[10px] font-bold text-[#34D399] hover:bg-[#10B981] hover:text-white cursor-pointer"
                      >
                        Free Table Now
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="lg:col-span-5 rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-4">
            <p className="mono-label text-[#EF4444] flex items-center gap-2">
              <Bell className="w-4 h-4" strokeWidth={1.75} />
              WAITER CALL ALERTS ({openCalls.length})
            </p>
            {openCalls.length === 0 ? (
              <p className="text-sm text-[#94A3B8] py-8 text-center">
                All tables OK — koi waiter call pending nahi hai.
              </p>
            ) : (
              openCalls.map((call) => {
                const timer = computeTicketUrgency(call.created_at, nowMs);
                return (
                  <div
                    key={call.id}
                    className="rounded-2xl bg-[#0B0D11] border border-[#EF4444]/50 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-base font-bold text-white">
                          {call.table_label} needs {call.reason}
                        </p>
                        <p className="font-mono text-xs text-red-300 mt-0.5">
                          Waiter timer {timer.formatted}
                        </p>
                      </div>
                      <AlertTriangle
                        className="w-5 h-5 text-[#EF4444]"
                        strokeWidth={1.75}
                      />
                    </div>
                    <div className="flex gap-2">
                      {call.status === "open" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCallAck(call.id, "acked")}
                          className="flex-1 min-h-[48px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-sm font-semibold cursor-pointer"
                        >
                          On my way
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleCallAck(call.id, "resolved")}
                        className="flex-1 min-h-[48px] rounded-full bg-[#10B981] text-white text-sm font-semibold cursor-pointer"
                      >
                        Done ✓
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </section>
        </div>
      )}

      {/* TAB 4: MANUAL WALK-IN / COUNTER ORDER */}
      {tab === "manual" && (
        <form
          onSubmit={submitManualOrder}
          className="max-w-4xl w-full mx-auto p-4 sm:p-6 space-y-5"
        >
          <div className="rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-white">
                Manual Order (Walk-in / Counter Token / Offline Backup)
              </h2>
              <SectionInfoButton
                title="Manual Walk-in & Counter Order"
                description="Punch in orders for walk-in guests or takeaway counter tokens on their behalf."
                steps={[
                  "Select the Table or Takeaway Counter and optionally enter the guest's name and kitchen note.",
                  "Tap + next to items and click Create & Send to send tickets straight to Kitchen & Bar.",
                ]}
                theme="dark"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">Table / Counter</label>
                <CustomSelect
                  theme="dark"
                  size="lg"
                  ariaLabel="Walk-in table or counter"
                  value={manualTableId}
                  onChange={setManualTableId}
                  placeholder="Select table / counter..."
                  options={tables.map((t) => ({
                    value: t.id,
                    label: t.label,
                    badge: t.is_takeaway ? "COUNTER" : `${t.seats} SEATS`,
                  }))}
                />
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">Guest Name</label>
                <input
                  type="text"
                  value={manualGuestName}
                  onChange={(e) => setManualGuestName(e.target.value)}
                  placeholder="Walk-in Guest"
                  className="w-full min-h-[48px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">Note</label>
                <input
                  type="text"
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Less ice, parcel..."
                  className="w-full min-h-[48px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
              {menuItems
                .filter((m) => m.is_available)
                .map((m) => {
                  const qty = manualCart[m.id] || 0;
                  return (
                    <div
                      key={m.id}
                      className="rounded-xl bg-[#0B0D11] border border-white/10 p-3 flex items-center justify-between"
                    >
                      <div>
                        <p className="text-sm font-semibold text-white">{m.name}</p>
                        <p className="text-xs text-[#FB923C] font-mono">₹{m.price}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setManualCart((prev) => ({
                              ...prev,
                              [m.id]: Math.max(0, (prev[m.id] || 0) - 1),
                            }))
                          }
                          className="w-10 h-10 rounded-full bg-[#141821] border border-white/10 text-white font-bold cursor-pointer"
                        >
                          −
                        </button>
                        <span className="w-6 text-center font-mono text-sm">{qty}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setManualCart((prev) => ({
                              ...prev,
                              [m.id]: (prev[m.id] || 0) + 1,
                            }))
                          }
                          className="w-10 h-10 rounded-full bg-[#EA580C] text-white font-bold cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[52px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white font-bold text-base cursor-pointer"
            >
              Create &amp; Send to Bar / Kitchen →
            </button>
          </div>
        </form>
      )}
    </AppSideShell>
  );
}
