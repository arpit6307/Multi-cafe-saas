"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRightLeft,
  BadgeCheck,
  BarChart3,
  Check,
  CheckCircle2,
  Coffee,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Flame,
  Home,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  Star,
  Tablet,
  Trash2,
  TrendingUp,
  User,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { initializeApp, getApps } from "firebase/app";
import { createUserWithEmailAndPassword, getAuth } from "firebase/auth";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import {
  firebaseConfig,
  formatFirebaseAuthError,
  getAuthHeaders,
  getFirebaseDb,
} from "@/lib/firebase-client";
import type {
  AuditLogEntry,
  CafeConfig,
  CafeSecurityConfig,
  CafeTable,
  KitchenStation,
  MenuCategory,
  MenuItem,
  ReconciliationReport,
  Review,
  StaffRole,
} from "@/lib/types";
import { computeTableAvailability } from "@/lib/cafe-security";
import { generateQrDataUrl } from "@/lib/upi";
import type { AuthenticatedStaff } from "@/components/StaffAuthGate";
import type { CustomerTrackingRow } from "@/app/api/admin/customers/route";
import type {
  PaidOrderProfitRow,
  PaidOrdersProfitSummary,
} from "@/app/api/admin/reports/route";
import { AppSideShell } from "@/components/ui/AppSideShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import { CustomerTrackingSection } from "./CustomerTrackingSection";
import { ProfitLedgerSection } from "./ProfitLedgerSection";

type OwnerTab =
  | "overview"
  | "profit"
  | "customers"
  | "menu"
  | "tables"
  | "paytm"
  | "staff"
  | "reviews";

interface ReportPayload {
  summary: {
    activeTables: number;
    totalTables: number;
    ordersCount: number;
    bookedSales: number;
    collectedSales: number;
    avgBill: number;
    allTablesOk: boolean;
    helpCount: number;
  };
  profitSummary?: PaidOrdersProfitSummary;
  paidOrdersLedger?: PaidOrderProfitRow[];
  hourlyBuckets: Array<{
    hour: number;
    label: string;
    sales: number;
    orders: number;
  }>;
  topItems: Array<{
    id: string;
    name: string;
    count: number;
    revenue: number;
    cost: number;
    profit: number;
  }>;
  reviews: Review[];
  auditLogs: AuditLogEntry[];
  reconciliations: ReconciliationReport[];
}

export function OwnerPortal({
  staff,
  onSignOut,
}: {
  staff: AuthenticatedStaff;
  onSignOut: () => Promise<void>;
}) {
  const [tab, setTab] = useState<OwnerTab>("overview");
  const [reports, setReports] = useState<ReportPayload | null>(null);
  const [customers, setCustomers] = useState<CustomerTrackingRow[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [tableQrs, setTableQrs] = useState<Record<string, string>>({});
  const [cafe, setCafe] = useState<CafeConfig | null>(null);
  const [security, setSecurity] = useState<CafeSecurityConfig | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [staffList, setStaffList] = useState<
    Array<{
      id: string;
      uid: string;
      name: string;
      email: string;
      role: StaffRole;
      is_active: boolean;
      created_at?: string;
    }>
  >([]);
  const [selectedStaffModal, setSelectedStaffModal] = useState<{
    id: string;
    uid: string;
    name: string;
    email: string;
    role: StaffRole;
    is_active: boolean;
    created_at?: string;
  } | null>(null);
  const [modalStaffName, setModalStaffName] = useState("");
  const [modalStaffRole, setModalStaffRole] = useState<StaffRole>("waiter");
  const [modalStaffPin, setModalStaffPin] = useState("");
  const [modalSaving, setModalSaving] = useState(false);
  const [staffInvites, setStaffInvites] = useState<
    Array<{ id: string; email: string; name: string; role: StaffRole }>
  >([]);
  const [staffAuthMode, setStaffAuthMode] = useState<"google_invite" | "email_password">("google_invite");
  const [inviteMailModal, setInviteMailModal] = useState<{
    to: string;
    subject: string;
    textBody: string;
    loginUrl: string;
    emailSent: boolean;
    emailError?: string;
    staffName: string;
    role: string;
  } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // New Category form
  const [newCatName, setNewCatName] = useState("");
  const [newCatStation, setNewCatStation] = useState<KitchenStation>("coffee");

  // New Menu item form
  const [newItemName, setNewItemName] = useState("");
  const [newItemCategory, setNewItemCategory] = useState("coffee");
  const [newItemStation, setNewItemStation] = useState<KitchenStation>("coffee");
  const [newItemPrice, setNewItemPrice] = useState("199");
  const [newItemCost, setNewItemCost] = useState("60");
  const [newItemDesc, setNewItemDesc] = useState("");

  // New Staff form
  const [newStaffName, setNewStaffName] = useState("");
  const [newStaffEmail, setNewStaffEmail] = useState("");
  const [newStaffPassword, setNewStaffPassword] = useState("");
  const [newStaffRole, setNewStaffRole] = useState<StaffRole>("waiter");
  const [newStaffPin, setNewStaffPin] = useState("");

  // Paytm Reconciliation CSV
  const [reconcileCsv, setReconcileCsv] = useState("");
  const refreshTimerRef = useRef<number | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const [repRes, menuRes, tabRes, cafeRes, staffRes, custRes] = await Promise.all([
        fetch("/api/admin/reports", { headers }),
        fetch("/api/admin/menu-items", { headers }),
        fetch("/api/admin/tables", { headers }),
        fetch("/api/admin/cafe", { headers }),
        fetch("/api/admin/staff", { headers }),
        fetch("/api/admin/customers", { headers }),
      ]);

      if (repRes.ok) setReports(await repRes.json());
      if (custRes.ok) {
        const d = await custRes.json();
        setCustomers(d.customers || []);
      }
      if (menuRes.ok) {
        const d = await menuRes.json();
        setMenuItems(d.items || []);
        if (d.categories) setCategories(d.categories);
      }
      if (tabRes.ok) {
        const d = await tabRes.json();
        const tbls: CafeTable[] = d.tables || [];
        setTables(tbls);
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        const pairs = await Promise.all(
          tbls.map(async (t) => [t.id, await generateQrDataUrl(`${origin}/t/${t.qr_token}`)] as const)
        );
        setTableQrs(Object.fromEntries(pairs));
      }
      if (cafeRes.ok) {
        const d = await cafeRes.json();
        setCafe(d.cafe);
        if (d.security) setSecurity(d.security);
      }
      if (staffRes.ok) {
        const d = await staffRes.json();
        setStaffList(d.staff || []);
        setStaffInvites(d.invites || []);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed loading dashboard");
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadAll();
    }, 0);

    const db = getFirebaseDb();
    const scheduleRefresh = () => {
      if (refreshTimerRef.current) {
        window.clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = window.setTimeout(() => {
        void loadAll();
      }, 300);
    };

    const cafeId = staff.cafe_id || DEFAULT_CAFE_ID;
    const unsubs = [
      onSnapshot(doc(db, "cafes", cafeId), scheduleRefresh, () => {}),
      ...[
        "orders",
        "tables",
        "payments",
        "reviews",
        "waiter_calls",
        "menu_items",
        "staff_users",
        "staff_invites",
        "reconciliations",
        "cafe_customers",
        "customer_offers",
      ].map((col) =>
        onSnapshot(
          query(collection(db, col), where("cafe_id", "==", cafeId)),
          scheduleRefresh,
          () => {}
        )
      ),
    ];

    return () => {
      window.clearTimeout(id);
      if (refreshTimerRef.current) {
        window.clearTimeout(refreshTimerRef.current);
      }
      for (const unsub of unsubs) unsub();
    };
  }, [loadAll, staff.cafe_id]);

  async function handleExportCsv() {
    const headers = await getAuthHeaders();
    const res = await fetch("/api/admin/export.csv", { headers });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cafe-sales-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/categories", {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: newCatName.trim(),
          station: newCatStation,
          sort_order: categories.length + 1,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed creating category");
      setNewCatName("");
      setNewItemCategory(d.category.id);
      setNewItemStation(d.category.station);
      setStatusMsg(`Added category "${d.category.name}".`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function deleteCategory(cat: MenuCategory) {
    if (!window.confirm(`Delete category "${cat.name}"?`)) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/admin/categories?id=${encodeURIComponent(cat.id)}`,
        { method: "DELETE", headers }
      );
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed deleting category");
      setStatusMsg(`Removed category "${cat.name}".`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function deleteMenuItem(item: MenuItem) {
    if (!window.confirm(`Permanently delete "${item.name}" from menu?`)) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/admin/menu-items?id=${encodeURIComponent(item.id)}&hard=true`,
        { method: "DELETE", headers }
      );
      if (!res.ok) throw new Error("Failed deleting menu item");
      setStatusMsg(`Deleted "${item.name}" from menu.`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function addMenuItem(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/menu-items", {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: newItemName,
          category_id: newItemCategory,
          station: newItemStation,
          price: Number(newItemPrice),
          cost_price: Number(newItemCost),
          desc: newItemDesc || "Freshly prepared cafe specialty",
          happy_hour_eligible: newItemCategory === "coffee" || newItemCategory === "cold",
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed creating menu item");
      setNewItemName("");
      setNewItemDesc("");
      setStatusMsg(`Added ${d.item.name} to menu.`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function toggleMenuAvailability(item: MenuItem) {
    const headers = await getAuthHeaders();
    await fetch("/api/admin/menu-items", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ id: item.id, is_available: !item.is_available }),
    });
    await loadAll();
  }

  async function updateMenuPrice(item: MenuItem, nextPrice: number) {
    if (!Number.isFinite(nextPrice) || nextPrice <= 0) return;
    const headers = await getAuthHeaders();
    await fetch("/api/admin/menu-items", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ id: item.id, price: nextPrice }),
    });
    setStatusMsg(`Updated ${item.name} price to ₹${nextPrice} (past orders untouched).`);
    await loadAll();
  }

  async function addTable(isTakeaway = false) {
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      await fetch("/api/admin/tables", {
        method: "POST",
        headers,
        body: JSON.stringify({
          seats: isTakeaway ? 0 : 4,
          is_takeaway: isTakeaway,
        }),
      });
      await loadAll();
    } finally {
      setBusy(false);
    }
  }

  async function rotateTableQr(tableId: string) {
    const headers = await getAuthHeaders();
    await fetch("/api/admin/tables", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ id: tableId, rotate_token: true }),
    });
    setStatusMsg("Rotated secure random QR token!");
    await loadAll();
  }

  async function deleteTable(t: CafeTable) {
    if (!window.confirm(`Delete ${t.label}? Guests scanning its old QR will no longer see it.`)) {
      return;
    }
    setBusy(true);
    setErrorMsg("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/admin/tables?id=${encodeURIComponent(t.id)}`,
        { method: "DELETE", headers }
      );
      if (!res.ok) throw new Error("Failed deleting table");
      setStatusMsg(`Deleted ${t.label}.`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function cleanupDemoRecords() {
    if (
      !window.confirm(
        "Remove any legacy sample/demo orders (ord_211–ord_215, demo bills, demo reviews) from Firestore?"
      )
    ) {
      return;
    }
    setBusy(true);
    setErrorMsg("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/cleanup-demo", {
        method: "POST",
        headers,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Cleanup failed");
      setStatusMsg(
        d.removedCount > 0
          ? `Removed ${d.removedCount} legacy demo records from Firestore.`
          : "Database is already clean — zero legacy demo records found."
      );
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Cleanup error");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  async function saveCafeSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!cafe) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/cafe", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          ...cafe,
          security: security
            ? {
                anti_fake_order_enabled: security.anti_fake_order_enabled,
                cafe_lat: security.cafe_lat ?? null,
                cafe_lng: security.cafe_lng ?? null,
                geo_radius_m: security.geo_radius_m || 150,
              }
            : undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Save failed");
      setCafe(d.cafe);
      if (d.security) setSecurity(d.security);
      setStatusMsg("Cafe, Anti-Fake Security & Paytm UPI settings saved!");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function resetTableIdle(tableId: string) {
    setBusy(true);
    setErrorMsg("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/tables", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ id: tableId, reset_idle: true }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Could not reset table");
      setTables((prev) => prev.map((t) => (t.id === tableId ? d.table : t)));
      setStatusMsg(`${d.table?.label || "Table"} marked Available!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not reset table");
    } finally {
      setBusy(false);
    }
  }

  function captureCafeGpsLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setErrorMsg("Geolocation is not supported in this browser.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const headers = await getAuthHeaders();
          const res = await fetch("/api/admin/cafe", {
            method: "PATCH",
            headers,
            body: JSON.stringify({
              security: {
                cafe_lat: pos.coords.latitude,
                cafe_lng: pos.coords.longitude,
              },
            }),
          });
          const d = await res.json();
          if (!res.ok) throw new Error(d.error || "Failed saving GPS fence");
          if (d.security) setSecurity(d.security);
          setStatusMsg("Cafe GPS coordinates pinned for instant customer check-in!");
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : "Failed saving GPS");
        } finally {
          setBusy(false);
        }
      },
      (geoErr) => {
        setBusy(false);
        setErrorMsg(geoErr.message || "Could not read GPS location.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function createStaffAccount(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const headers = await getAuthHeaders();

      if (staffAuthMode === "google_invite") {
        const res = await fetch("/api/admin/staff", {
          method: "POST",
          headers,
          body: JSON.stringify({
            invite_only: true,
            name: newStaffName,
            email: newStaffEmail,
            role: newStaffRole,
            pin: newStaffPin,
          }),
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || "Failed creating invite");
        setNewStaffName("");
        setNewStaffEmail("");
        if (d.emailSent) {
          setStatusMsg(
            `Invited ${d.invite.email} (${d.invite.role}) & sent official invitation email!`
          );
        } else {
          setStatusMsg(
            `Invited ${d.invite.email} (${d.invite.role})! Send the ready-to-go invitation mail in 1 click below.`
          );
          if (d.inviteMail) {
            setInviteMailModal({
              ...d.inviteMail,
              emailSent: false,
              emailError: d.emailError,
              staffName: d.invite.name,
              role: d.invite.role,
            });
          }
        }
        await loadAll();
        return;
      }

      // Secondary Firebase App prevents signing out the logged-in Owner
      const secondary =
        getApps().find((a) => a.name === "staff-creator") ||
        initializeApp(firebaseConfig, "staff-creator");
      const secAuth = getAuth(secondary);
      let credUid = "";
      try {
        const cred = await createUserWithEmailAndPassword(
          secAuth,
          newStaffEmail.trim(),
          newStaffPassword
        );
        credUid = cred.user.uid;
      } catch (authErr: unknown) {
        const code = (authErr as { code?: string })?.code ?? "";
        if (code === "auth/email-already-in-use") {
          throw new Error(
            "This email already has an existing login. Use 'Google Invite' mode to authorize them cleanly without recreating their password."
          );
        }
        throw new Error(formatFirebaseAuthError(authErr));
      } finally {
        await secAuth.signOut().catch(() => {});
      }

      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers,
        body: JSON.stringify({
          uid: credUid,
          name: newStaffName,
          email: newStaffEmail,
          role: newStaffRole,
          pin: newStaffPin,
          temp_password: newStaffPassword,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed creating staff profile");
      setNewStaffName("");
      setNewStaffEmail("");
      setNewStaffPassword("");
      if (d.emailSent) {
        setStatusMsg(
          `Created ${d.staff.role} account for ${d.staff.name} & sent welcome credentials email!`
        );
      } else {
        setStatusMsg(
          `Created ${d.staff.role} account for ${d.staff.name}! Send their welcome login email below.`
        );
        if (d.inviteMail) {
          setInviteMailModal({
            ...d.inviteMail,
            emailSent: false,
            emailError: d.emailError,
            staffName: d.staff.name,
            role: d.staff.role,
          });
        }
      }
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not add staff");
    } finally {
      setBusy(false);
    }
  }

  async function triggerInviteMail(
    targetType: "invite" | "staff",
    targetId: string,
    staffName: string,
    role: StaffRole
  ) {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/staff/resend-invite", {
        method: "POST",
        headers,
        body: JSON.stringify({ target_type: targetType, target_id: targetId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed preparing invite email");
      if (d.emailSent) {
        setStatusMsg(`Professional invite email sent automatically to ${d.inviteMail?.to}!`);
      } else if (d.inviteMail) {
        setInviteMailModal({
          ...d.inviteMail,
          emailSent: false,
          emailError: d.emailError,
          staffName,
          role,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not prepare invite email");
    } finally {
      setBusy(false);
    }
  }

  async function toggleStaffActive(staffId: string, currentActive: boolean) {
    const headers = await getAuthHeaders();
    await fetch("/api/admin/staff", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ id: staffId, is_active: !currentActive }),
    });
    if (selectedStaffModal && selectedStaffModal.id === staffId) {
      setSelectedStaffModal({ ...selectedStaffModal, is_active: !currentActive });
    }
    await loadAll();
  }

  function openStaffModal(member: {
    id: string;
    uid: string;
    name: string;
    email: string;
    role: StaffRole;
    is_active: boolean;
    created_at?: string;
  }) {
    setSelectedStaffModal(member);
    setModalStaffName(member.name);
    setModalStaffRole(member.role);
    setModalStaffPin("");
    setStatusMsg("");
    setErrorMsg("");
  }

  async function saveModalStaffChanges(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStaffModal) return;
    setModalSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const headers = await getAuthHeaders();
      const payload: {
        id: string;
        name?: string;
        role?: StaffRole;
        new_pin?: string;
      } = {
        id: selectedStaffModal.id,
        name: modalStaffName.trim() || selectedStaffModal.name,
        role: modalStaffRole,
      };
      if (modalStaffPin.trim()) {
        payload.new_pin = modalStaffPin.trim();
      }
      const res = await fetch("/api/admin/staff", {
        method: "PATCH",
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not update staff member");
      const updatedMember = {
        ...selectedStaffModal,
        name: payload.name || selectedStaffModal.name,
        role: modalStaffRole,
      };
      setSelectedStaffModal(updatedMember);
      setModalStaffPin("");
      setStatusMsg(
        `Updated ${updatedMember.name}'s profile${payload.new_pin ? " & reset confirmation PIN" : ""}.`
      );
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update staff profile");
    } finally {
      setModalSaving(false);
    }
  }

  async function revokeInvite(inviteId: string) {
    const headers = await getAuthHeaders();
    await fetch(`/api/admin/staff?inviteId=${encodeURIComponent(inviteId)}`, {
      method: "DELETE",
      headers,
    });
    await loadAll();
  }

  async function runReconcile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/reconcile", {
        method: "POST",
        headers,
        body: JSON.stringify({ csvText: reconcileCsv }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Reconciliation failed");
      setStatusMsg(
        `Reconciled ${d.report.total_paytm_rows} Paytm rows — ${d.report.matched_count} matched.`
      );
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Reconcile error");
    } finally {
      setBusy(false);
    }
  }

  const maxBucketSales = Math.max(
    1,
    ...(reports?.hourlyBuckets.map((b) => b.sales) ?? [1])
  );

  return (
    <AppSideShell
      theme="dark"
      brandName={cafe?.name || "Smart Cafe"}
      brandLogoUrl={cafe?.logo_url}
      subtitle="OWNER COMMAND"
      brandHref="/owner"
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
          heading: "Analytics & Guests",
          items: [
            {
              id: "overview",
              label: "Overview",
              icon: BarChart3,
              active: tab === "overview",
              onClick: () => setTab("overview"),
            },
            {
              id: "profit",
              label: "Payments & Profit",
              icon: TrendingUp,
              badge:
                reports?.profitSummary && reports.profitSummary.totalNetProfit > 0
                  ? `+₹${reports.profitSummary.totalNetProfit}`
                  : undefined,
              active: tab === "profit",
              onClick: () => setTab("profit"),
            },
            {
              id: "customers",
              label: "Customers",
              icon: UserCheck,
              badge: customers.length,
              active: tab === "customers",
              onClick: () => setTab("customers"),
            },
            {
              id: "reviews",
              label: "Reviews Inbox",
              icon: MessageSquare,
              badge: reports?.reviews.length ?? 0,
              active: tab === "reviews",
              onClick: () => setTab("reviews"),
            },
          ],
        },
        {
          heading: "Cafe Management",
          items: [
            {
              id: "menu",
              label: "Menu Manager",
              icon: Coffee,
              badge: menuItems.length,
              active: tab === "menu",
              onClick: () => setTab("menu"),
            },
            {
              id: "tables",
              label: "Tables & QR",
              icon: QrCode,
              badge: tables.length,
              active: tab === "tables",
              onClick: () => setTab("tables"),
            },
            {
              id: "paytm",
              label: "Paytm & Settings",
              icon: Settings,
              active: tab === "paytm",
              onClick: () => setTab("paytm"),
            },
            {
              id: "staff",
              label: "Staff & Audit",
              icon: Users,
              badge: staffList.length,
              active: tab === "staff",
              onClick: () => setTab("staff"),
            },
          ],
        },
        {
          heading: "Portals",
          items: [
            { id: "go-staff", label: "Staff Waiter Portal", icon: Tablet, href: "/staff" },
            { id: "go-kds", label: "Kitchen Display (KDS)", icon: Flame, href: "/kitchen" },
            { id: "go-prof", label: "Owner Profile", icon: User, href: "/owner/profile" },
            ...(staff.isPlatformAdmin
              ? [
                  {
                    id: "go-founder",
                    label: "Founder Revenue Admin",
                    icon: BadgeCheck,
                    href: "/platform-admin",
                    accent: true,
                  },
                ]
              : []),
            { id: "go-home", label: "Platform Home", icon: Home, href: "/" },
          ],
        },
      ]}
      topRightSlot={
        <div className="flex items-center gap-2">
          <span
            className={`hidden sm:inline-flex mono-label px-2.5 py-1 rounded-full border ${
              reports?.summary.allTablesOk ?? true
                ? "bg-[#10B981]/15 border-[#10B981]/30 text-[#34D399]"
                : "bg-[#EF4444]/15 border-[#EF4444]/35 text-[#FCA5A5]"
            }`}
          >
            {reports?.summary.allTablesOk ?? true
              ? "● ALL TABLES OK"
              : `● ${reports?.summary.helpCount} NEED HELP`}
          </span>
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[38px] px-3.5 rounded-full bg-[#141821] border border-white/10 hover:bg-[#1C2230] text-xs font-semibold text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer transition"
          >
            <Download className="w-3.5 h-3.5 text-[#D4A373]" strokeWidth={1.75} />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            className="min-h-[38px] px-3 rounded-full bg-[#141821] border border-white/10 hover:bg-[#1C2230] flex items-center gap-1.5 text-xs font-semibold text-[#94A3B8] hover:text-white cursor-pointer transition"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span className="hidden md:inline">Sign Out</span>
          </button>
        </div>
      }
      sidebarFooterSlot={
        <div className="space-y-2">
          <div className="rounded-xl bg-[#141821] border border-white/10 px-3 py-2 text-xs">
            <p className="font-semibold text-[#F8FAFC] truncate">{staff.name}</p>
            <p className="text-[10px] text-[#94A3B8]">Owner Account</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[38px] rounded-xl bg-[#141821] border border-white/10 text-xs font-semibold text-[#94A3B8] hover:text-white hover:bg-[#1C2230] flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
            Sign Out
          </button>
        </div>
      }
    >

      {(statusMsg || errorMsg) && (
        <div className="no-print px-5 pt-3">
          {statusMsg && (
            <div className="rounded-xl bg-[#10B981]/15 border border-[#10B981]/40 px-4 py-2.5 text-sm text-[#6EE7B7]">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 px-4 py-2.5 text-sm text-[#FCA5A5]">
              {errorMsg}
            </div>
          )}
        </div>
      )}

      <main className="flex-1 p-5 space-y-5 max-w-7xl w-full mx-auto">
        {cafe && (
          <div className="no-print rounded-2xl bg-[#141821] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#EA580C]/15 border border-[#EA580C]/30 text-[#FB923C] font-bold uppercase text-[10px]">
                {(cafe.subscription_plan || "pro").toUpperCase()} PLAN
              </span>
              <span
                className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                  cafe.subscription_status === "suspended" || cafe.subscription_status === "expired"
                    ? "bg-[#EF4444]/20 text-[#FCA5A5]"
                    : "bg-[#10B981]/20 text-[#34D399]"
                }`}
              >
                {cafe.subscription_status || "active"}
              </span>
              <span className="text-[#94A3B8]">
                Cafe ID: <strong className="text-[#F8FAFC] font-mono">{cafe.id}</strong>
              </span>
            </div>
            <span className="text-[#94A3B8]">
              {cafe.subscription_expires_at
                ? `Valid until ${new Date(cafe.subscription_expires_at).toLocaleDateString("en-IN")}`
                : "Platform Subscription Active"}
            </span>
          </div>
        )}

        {/* OVERVIEW TAB */}
        {tab === "overview" && reports && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl bg-[#141821] border border-white/10 p-5">
                <p className="mono-label text-[#94A3B8]">TABLES</p>
                <p className="text-3xl font-bold text-[#F8FAFC] mt-2 tabular-nums">
                  {reports.summary.activeTables}/{reports.summary.totalTables}
                </p>
              </div>
              <div className="rounded-2xl bg-[#141821] border border-white/10 p-5">
                <p className="mono-label text-[#94A3B8]">ORDERS</p>
                <p className="text-3xl font-bold text-[#F8FAFC] mt-2 tabular-nums">
                  {reports.summary.ordersCount}
                </p>
              </div>
              <div className="rounded-2xl bg-[#141821] border border-white/10 p-5">
                <p className="mono-label text-[#94A3B8]">SALES (BOOKED / PAID)</p>
                <p className="text-3xl font-bold text-[#FB923C] mt-2 tabular-nums">
                  ₹{reports.summary.bookedSales.toLocaleString("en-IN")}
                </p>
                <p className="text-xs text-[#34D399] mt-1 font-mono">
                  Collected: ₹{reports.summary.collectedSales.toLocaleString("en-IN")}
                </p>
              </div>
              <div className="rounded-2xl bg-[#141821] border border-white/10 p-5">
                <p className="mono-label text-[#94A3B8]">AVG BILL</p>
                <p className="text-3xl font-bold text-[#F8FAFC] mt-2 tabular-nums">
                  ₹{reports.summary.avgBill}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Hourly Sales Bar Chart */}
              <div className="lg:col-span-7 rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="mono-label text-[#94A3B8] flex items-center gap-2">
                    SALES BY HOUR (IST)
                    <SectionInfoButton
                      title="Live Sales & Hourly Analytics"
                      description="Track real-time revenue, active tables, average bill, and peak IST hours."
                      steps={[
                        "Booked Sales shows total value of non-cancelled orders; Collected shows confirmed payments.",
                        "Hover any hourly bar to inspect sales and order counts for that IST hour.",
                        "Top Items ranks best-sellers and calculates real margin from item cost prices.",
                      ]}
                      theme="dark"
                    />
                  </div>
                  <span className="text-xs text-[#D4A373]">Peak hour highlighted</span>
                </div>
                <div className="h-52 flex items-end gap-2 pt-4">
                  {reports.hourlyBuckets.map((b) => {
                    const pct = Math.max(6, Math.round((b.sales / maxBucketSales) * 100));
                    const isPeak = b.sales > 0 && b.sales === maxBucketSales;
                    return (
                      <div
                        key={b.hour}
                        className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full group"
                        title={`${b.label}: ₹${b.sales} (${b.orders} orders)`}
                      >
                        <div
                          className={`w-full rounded-t-lg transition-all ${
                            isPeak ? "bg-gradient-to-t from-[#EA580C] to-[#FB923C]" : "bg-[#1C2230] group-hover:bg-[#D4A373]/40"
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                        <span className="font-mono text-[10px] text-[#94A3B8]">
                          {b.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Top Items + Cost/Profit (Phase 2) */}
              <div className="lg:col-span-5 rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-3">
                <p className="mono-label text-[#94A3B8]">TOP ITEMS &amp; PROFIT</p>
                <div className="space-y-2.5">
                  {reports.topItems.slice(0, 6).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between border-b border-white/10 pb-2 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-[#F8FAFC]">{item.name}</p>
                        <p className="text-xs text-[#34D399] font-mono">
                          Profit: ₹{item.profit} (Rev ₹{item.revenue})
                        </p>
                      </div>
                      <span className="font-mono font-bold text-[#FB923C]">
                        {item.count}
                      </span>
                    </div>
                  ))}
                  {reports.topItems.length === 0 && (
                    <p className="text-sm text-[#94A3B8]">No item sales recorded yet.</p>
                  )}
                </div>
              </div>
            </div>

            {/* Quick Profit & Paid Orders Preview on Overview */}
            {reports.profitSummary && (
              <div className="rounded-2xl bg-[#141821] border border-[#10B981]/35 p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="mono-label text-[#34D399]">
                    PAID ORDERS PROFIT &amp; COST LEDGER
                  </p>
                  <p className="text-sm text-[#E2E8F0] mt-1 tabular-nums">
                    <strong>{reports.profitSummary.paidOrdersCount}</strong> paid order
                    {reports.profitSummary.paidOrdersCount === 1 ? "" : "s"} · Selling{" "}
                    <strong>₹{reports.profitSummary.totalSellingRevenue}</strong> − Cost{" "}
                    <strong className="text-[#FBBF24]">
                      ₹{reports.profitSummary.totalMakingCost}
                    </strong>{" "}
                    ={" "}
                    <strong className="text-[#34D399]">
                      Profit +₹{reports.profitSummary.totalNetProfit} (
                      {reports.profitSummary.avgMarginPct}%)
                    </strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("profit")}
                  className="min-h-[42px] px-5 rounded-full bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold cursor-pointer transition"
                >
                  Open Payments &amp; Profit Page →
                </button>
              </div>
            )}

            {/* Quick Customer Tracking Preview on Overview */}
            <div className="rounded-2xl bg-[#141821] border border-white/10 p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="mono-label text-[#D4A373]">CUSTOMER TRACKING &amp; WHATSAPP OFFERS</p>
                <p className="text-sm text-[#E2E8F0] mt-1">
                  <strong>{customers.length}</strong> tracked customer{customers.length === 1 ? "" : "s"} ·{" "}
                  <strong>{customers.filter((c) => c.order_count >= 2).length}</strong> repeat visitor
                  {customers.filter((c) => c.order_count >= 2).length === 1 ? "" : "s"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab("customers")}
                className="min-h-[42px] px-5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white text-xs font-semibold cursor-pointer transition"
              >
                Open Customer Tracking &amp; WhatsApp Offers →
              </button>
            </div>
          </>
        )}

        {/* PAYMENTS, COST & PROFIT ANALYTICS PAGE */}
        {tab === "profit" && reports && (
          <ProfitLedgerSection
            rows={reports.paidOrdersLedger ?? []}
            summary={
              reports.profitSummary ?? {
                paidOrdersCount: 0,
                totalSellingRevenue: 0,
                totalGstCollected: 0,
                totalPaidAmount: 0,
                totalMakingCost: 0,
                totalNetProfit: 0,
                avgMarginPct: 0,
                cashCollected: 0,
                upiCollected: 0,
              }
            }
            cafeName={cafe?.name || "Cafe"}
          />
        )}

        {/* CUSTOMERS TRACKING & WHATSAPP OFFERS TAB */}
        {tab === "customers" && (
          <CustomerTrackingSection
            customers={customers}
            cafeName={cafe?.name || "Cafe"}
            onOfferSent={loadAll}
          />
        )}

        {/* MENU MANAGER TAB */}
        {tab === "menu" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="space-y-4 lg:col-span-4 h-fit">
              <form
                onSubmit={addMenuItem}
                className="rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-3"
              >
                <h2 className="text-lg font-bold text-[#F8FAFC] flex items-center gap-2">
                  <Plus className="w-5 h-5 text-[#EA580C]" strokeWidth={1.75} />
                  Add Menu Item
                </h2>
                <input
                  type="text"
                  required
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder="Item name (e.g. Caramel Latte)"
                  className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <CustomSelect
                    theme="dark"
                    ariaLabel="Menu item category"
                    value={newItemCategory}
                    onChange={setNewItemCategory}
                    options={
                      categories.length > 0
                        ? categories.map((cat) => ({
                            value: cat.id,
                            label: cat.name,
                            badge: cat.station,
                          }))
                        : [
                            { value: "coffee", label: "Coffee" },
                            { value: "cold", label: "Cold" },
                            { value: "bites", label: "Bites" },
                            { value: "bakery", label: "Bakery" },
                          ]
                    }
                  />
                  <CustomSelect
                    theme="dark"
                    ariaLabel="Kitchen station"
                    value={newItemStation}
                    onChange={(v) => setNewItemStation(v as KitchenStation)}
                    options={[
                      { value: "coffee", label: "Coffee Bar" },
                      { value: "cold", label: "Cold Bar" },
                      { value: "kitchen", label: "Kitchen" },
                      { value: "bakery", label: "Bakery" },
                    ]}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-[#94A3B8]">Selling ₹</label>
                    <input
                      type="number"
                      required
                      value={newItemPrice}
                      onChange={(e) => setNewItemPrice(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-sm text-[#F8FAFC] font-mono focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#94A3B8]">Cost ₹</label>
                    <input
                      type="number"
                      required
                      value={newItemCost}
                      onChange={(e) => setNewItemCost(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-sm text-[#F8FAFC] font-mono focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={newItemDesc}
                  onChange={(e) => setNewItemDesc(e.target.value)}
                  placeholder="Short description"
                  className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[46px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white font-semibold cursor-pointer transition"
                >
                  Add Item
                </button>
              </form>

              <form
                onSubmit={addCategory}
                className="rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-3"
              >
                <p className="mono-label text-[#94A3B8]">MENU CATEGORIES ({categories.length})</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="Category name"
                    className="min-h-[40px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                  />
                  <CustomSelect
                    theme="dark"
                    size="sm"
                    ariaLabel="Category station"
                    value={newCatStation}
                    onChange={(v) => setNewCatStation(v as KitchenStation)}
                    options={[
                      { value: "coffee", label: "Coffee Bar" },
                      { value: "cold", label: "Cold Bar" },
                      { value: "kitchen", label: "Kitchen" },
                      { value: "bakery", label: "Bakery" },
                    ]}
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[40px] rounded-full bg-[#0B0D11] border border-white/10 hover:bg-[#1C2230] text-xs font-semibold text-[#F8FAFC] cursor-pointer transition"
                >
                  + Add Category
                </button>
                {categories.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {categories.map((cat) => (
                      <span
                        key={cat.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#0B0D11] border border-white/10 px-2.5 py-1 text-[11px] text-[#E2E8F0]"
                      >
                        {cat.name}
                        <button
                          type="button"
                          onClick={() => deleteCategory(cat)}
                          aria-label={`Delete category ${cat.name}`}
                          className="text-[#F87171] hover:text-white cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </form>
              </div>

            <div className="lg:col-span-8 rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <p className="mono-label text-[#94A3B8]">MENU ITEMS ({menuItems.length})</p>
                <SectionInfoButton
                  title="Menu Manager"
                  description="Add new drinks/bites, update selling prices, and toggle item availability live."
                  steps={[
                    "Use the left form to add a menu item with selling price, cost price, and kitchen station.",
                    "Edit any item's price inline (blur to save) — past order bills remain untouched.",
                    "Toggle Available/Disabled to immediately hide or show items on the Guest Menu.",
                  ]}
                  theme="dark"
                />
              </div>
              <div className="space-y-2.5">
                {menuItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#0B0D11] border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-[#F8FAFC]">{item.name}</p>
                      <p className="text-xs text-[#94A3B8]">
                        Station: {item.station} · Cost ₹{item.cost_price} · Margin ₹
                        {item.price - item.cost_price}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <input
                        type="number"
                        defaultValue={item.price}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (v !== item.price) updateMenuPrice(item, v);
                        }}
                        aria-label={`Price for ${item.name}`}
                        className="w-20 min-h-[40px] rounded-lg bg-[#141821] border border-white/10 px-2.5 text-sm font-mono text-[#F8FAFC] text-right focus:outline-none focus:border-[#EA580C]"
                      />
                      <button
                        type="button"
                        onClick={() => toggleMenuAvailability(item)}
                        className={`min-h-[40px] px-3.5 rounded-full text-xs font-semibold cursor-pointer ${
                          item.is_available
                            ? "bg-[#10B981]/20 text-[#34D399]"
                            : "bg-[#EF4444]/20 text-[#FCA5A5]"
                        }`}
                      >
                        {item.is_available ? "Available" : "Disabled"}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMenuItem(item)}
                        aria-label={`Delete ${item.name}`}
                        title="Delete menu item"
                        className="min-h-[40px] w-10 rounded-full bg-[#EF4444]/15 text-[#FCA5A5] hover:bg-[#EF4444] hover:text-white flex items-center justify-center cursor-pointer transition"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TABLES & PRINT-READY QR GENERATOR */}
        {tab === "tables" && (
          <div className="space-y-4">
            <div className="no-print flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <p className="text-sm text-[#94A3B8]">
                  Secure random QR tokens (table numbers never guessed). Print-ready table
                  tent cards!
                </p>
                <SectionInfoButton
                  title="Tables & QR Code Generator"
                  description="Manage dine-in tables and takeaway counters with print-ready QR tent cards."
                  steps={[
                    "Click Add Table or Add Takeaway to generate a new table with a unique random QR token.",
                    "Click Print All QR Cards to print physical table tent cards.",
                    "Use Rotate to invalidate an old QR token and issue a fresh one anytime.",
                  ]}
                  theme="dark"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {security && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={captureCafeGpsLocation}
                    className={`min-h-[44px] px-3.5 rounded-full border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                      typeof security.cafe_lat === "number"
                        ? "bg-[#10B981]/15 border-[#10B981]/40 text-[#34D399]"
                        : "bg-[#141821] border-[#EA580C]/40 text-[#F8FAFC] hover:border-[#EA580C]"
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5 text-[#EA580C]" />
                    {typeof security.cafe_lat === "number"
                      ? `GPS Geo-Fence: ${security.geo_radius_m || 150}m`
                      : "Pin Cafe GPS Geo-Fence"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[44px] px-4 rounded-full bg-[#141821] border border-white/10 hover:bg-[#1C2230] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer transition"
                >
                  <Printer className="w-4 h-4 text-[#D4A373]" strokeWidth={1.75} />
                  Print All QR Cards
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => addTable(false)}
                  className="min-h-[44px] px-4 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer transition"
                >
                  <Plus className="w-4 h-4" strokeWidth={1.75} />
                  Add Table
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => addTable(true)}
                  className="min-h-[44px] px-4 rounded-full bg-[#141821] border border-white/10 hover:bg-[#1C2230] text-xs font-semibold text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer transition"
                >
                  <Plus className="w-4 h-4 text-[#D4A373]" strokeWidth={1.75} />
                  Add Takeaway
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {tables.map((t) => {
                const avail = computeTableAvailability(t, "", nowMs);
                return (
                <div
                  key={t.id}
                  className="rounded-2xl bg-[#F8F7F4] text-[#0F172A] p-5 border border-slate-900/10 shadow-sm flex flex-col items-center text-center gap-3"
                >
                  <div className="flex items-center gap-1.5 flex-wrap justify-center">
                    <span className="mono-label px-3 py-1 rounded-full bg-[#0B0D11] text-white inline-flex items-center gap-1.5">
                      {cafe?.logo_url && cafe.logo_url !== "/icon.svg" && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={cafe.logo_url}
                          alt={cafe.name}
                          className="w-4 h-4 rounded-full object-cover"
                        />
                      )}
                      {cafe?.name || "CAFE"} · {t.label}
                    </span>
                    {!t.is_takeaway && (
                      <div className="no-print flex items-center gap-1.5">
                        <span
                          className={`mono-label text-[10px] px-2.5 py-1 rounded-full font-bold ${
                            avail.state === "busy_other"
                              ? "bg-[#EF4444]/15 text-[#DC2626]"
                              : avail.state === "clearing"
                              ? "bg-[#F59E0B]/20 text-[#B45309]"
                              : "bg-[#10B981]/20 text-[#059669]"
                          }`}
                        >
                          {avail.badge}
                        </span>
                        {avail.state !== "available" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => resetTableIdle(t.id)}
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#0B0D11] text-white cursor-pointer"
                          >
                            Set Free
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {tableQrs[t.id] && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={tableQrs[t.id]}
                      alt={`QR for ${t.label}`}
                      className="w-40 h-40 rounded-xl bg-white p-2 border border-slate-900/10"
                    />
                  )}
                  <p className="text-xs font-semibold text-[#EA580C]">
                    {cafe?.happy_hour_enabled
                      ? `Scan karo, order karo · ${cafe.happy_hour_discount_pct}% Happy Hour!`
                      : cafe?.tagline || "Scan to view menu & order"}
                  </p>
                  <p className="font-mono text-[11px] text-[#64748B]">
                    token: {t.qr_token}
                  </p>
                  <div className="no-print flex gap-1.5 w-full">
                    <Link
                      href={`/t/${t.qr_token}`}
                      target="_blank"
                      className="flex-1 min-h-[40px] rounded-full bg-[#0B0D11] hover:bg-[#1E293B] text-white text-xs font-semibold flex items-center justify-center gap-1 transition"
                    >
                      Open
                      <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </Link>
                    {tableQrs[t.id] && (
                      <a
                        href={tableQrs[t.id]}
                        download={`${t.label.toLowerCase().replace(/\s+/g, "-")}-qr.png`}
                        className="min-h-[40px] px-3 rounded-full bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#0F172A] text-xs font-semibold flex items-center gap-1 transition"
                        title="Download QR image"
                      >
                        <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => rotateTableQr(t.id)}
                      className="min-h-[40px] px-3 rounded-full bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#0F172A] text-xs font-semibold flex items-center gap-1 cursor-pointer transition"
                      title="Rotate QR token"
                    >
                      <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                      Rotate
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTable(t)}
                      aria-label={`Delete ${t.label}`}
                      title="Delete table"
                      className="min-h-[40px] w-10 rounded-full bg-[#EF4444]/15 text-[#DC2626] hover:bg-[#EF4444] hover:text-white flex items-center justify-center cursor-pointer transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {/* PAYTM UPI, CAFE SETTINGS & DAILY RECONCILIATION */}
        {tab === "paytm" && cafe && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={saveCafeSettings}
              className="lg:col-span-6 rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-4"
            >
              <h2 className="text-lg font-bold text-[#F8FAFC]">
                Cafe, Paytm Merchant UPI &amp; Happy Hour
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#94A3B8]">Cafe Name</label>
                  <input
                    type="text"
                    value={cafe.name}
                    onChange={(e) => setCafe({ ...cafe, name: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-sm text-[#F8FAFC] mt-1 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#94A3B8]">GSTIN</label>
                  <input
                    type="text"
                    value={cafe.gstin}
                    onChange={(e) => setCafe({ ...cafe, gstin: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-sm font-mono text-[#F8FAFC] mt-1 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#FB923C] font-semibold">
                    Paytm Merchant UPI ID (VPA)
                  </label>
                  <input
                    type="text"
                    value={cafe.upi_vpa}
                    onChange={(e) => setCafe({ ...cafe, upi_vpa: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-[#EA580C]/45 px-3 text-sm font-mono text-[#F8FAFC] mt-1 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#94A3B8]">UPI Display Name</label>
                  <input
                    type="text"
                    value={cafe.upi_name}
                    onChange={(e) => setCafe({ ...cafe, upi_name: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-sm text-[#F8FAFC] mt-1 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#94A3B8]">Free Wi-Fi Name</label>
                  <input
                    type="text"
                    value={cafe.wifi_name}
                    onChange={(e) => setCafe({ ...cafe, wifi_name: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-sm text-[#F8FAFC] mt-1 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#94A3B8]">Wi-Fi Password</label>
                  <input
                    type="text"
                    value={cafe.wifi_pass}
                    onChange={(e) => setCafe({ ...cafe, wifi_pass: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-sm font-mono text-[#F8FAFC] mt-1 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-3.5 space-y-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-sm font-semibold text-[#F8FAFC]">
                    Happy Hour Time-Based Discount
                  </span>
                  <input
                    type="checkbox"
                    checked={cafe.happy_hour_enabled}
                    onChange={(e) =>
                      setCafe({ ...cafe, happy_hour_enabled: e.target.checked })
                    }
                    className="w-5 h-5 accent-[#EA580C]"
                  />
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="time"
                    value={cafe.happy_hour_start}
                    onChange={(e) =>
                      setCafe({ ...cafe, happy_hour_start: e.target.value })
                    }
                    className="min-h-[40px] rounded-lg bg-[#141821] border border-white/10 px-2 text-xs text-[#F8FAFC]"
                  />
                  <input
                    type="time"
                    value={cafe.happy_hour_end}
                    onChange={(e) =>
                      setCafe({ ...cafe, happy_hour_end: e.target.value })
                    }
                    className="min-h-[40px] rounded-lg bg-[#141821] border border-white/10 px-2 text-xs text-[#F8FAFC]"
                  />
                  <input
                    type="number"
                    value={cafe.happy_hour_discount_pct}
                    onChange={(e) =>
                      setCafe({
                        ...cafe,
                        happy_hour_discount_pct: Number(e.target.value) || 0,
                      })
                    }
                    className="min-h-[40px] rounded-lg bg-[#141821] border border-white/10 px-2 text-xs text-[#F8FAFC] font-mono"
                    aria-label="Happy hour discount %"
                  />
                </div>
              </div>

              {security && (
                <div className="rounded-xl bg-[#0B0D11] border border-[#EA580C]/35 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#F8FAFC] flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#EA580C]" />
                        GPS Geo-Fence Anti-Fake Order Protection
                      </p>
                      <p className="text-[11px] text-[#94A3B8] mt-0.5">
                        Only customers physically inside your cafe GPS radius can place orders (blocks remote fake QR orders).
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      aria-label="Enable GPS Geo-Fence Order Shield"
                      checked={security.anti_fake_order_enabled}
                      onChange={(e) =>
                        setSecurity({
                          ...security,
                          anti_fake_order_enabled: e.target.checked,
                        })
                      }
                      className="w-5 h-5 accent-[#EA580C] cursor-pointer shrink-0"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-[#94A3B8] block mb-1">
                      GPS Geo-Fence Radius
                    </label>
                    <CustomSelect
                      theme="dark"
                      size="sm"
                      ariaLabel="GPS fence radius"
                      value={String(security.geo_radius_m || 150)}
                      onChange={(val) =>
                        setSecurity({ ...security, geo_radius_m: Number(val) || 150 })
                      }
                      options={[
                        { value: "30", label: "30 meters (Ultra Tight)" },
                        { value: "50", label: "50 meters (Strict Dine-in)" },
                        { value: "100", label: "100 meters" },
                        { value: "150", label: "150 meters (Recommended)" },
                        { value: "300", label: "300 meters" },
                        { value: "500", label: "500 meters" },
                      ]}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] text-[#94A3B8] block mb-1">
                        Cafe Latitude
                      </label>
                      <input
                        type="number"
                        step="any"
                        placeholder="e.g. 26.8467"
                        value={security.cafe_lat ?? ""}
                        onChange={(e) =>
                          setSecurity({
                            ...security,
                            cafe_lat: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                        className="w-full min-h-[38px] rounded-lg bg-[#141821] border border-white/10 px-2.5 font-mono text-xs text-[#F8FAFC] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-[#94A3B8] block mb-1">
                        Cafe Longitude
                      </label>
                      <input
                        type="number"
                        step="any"
                        placeholder="e.g. 80.9462"
                        value={security.cafe_lng ?? ""}
                        onChange={(e) =>
                          setSecurity({
                            ...security,
                            cafe_lng: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                        className="w-full min-h-[38px] rounded-lg bg-[#141821] border border-white/10 px-2.5 font-mono text-xs text-[#F8FAFC] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="text-[11px] text-[#94A3B8] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#EA580C]" />
                      {typeof security.cafe_lat === "number" &&
                      typeof security.cafe_lng === "number" ? (
                        <a
                          href={`https://maps.google.com/?q=${security.cafe_lat},${security.cafe_lng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="underline hover:text-white"
                        >
                          GPS Pinned ({security.cafe_lat.toFixed(4)},{" "}
                          {security.cafe_lng.toFixed(4)}) ↗
                        </a>
                      ) : (
                        <span>Pin GPS above or enter coords from Google Maps</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={captureCafeGpsLocation}
                        className="min-h-[34px] px-3 rounded-full bg-[#141821] border border-white/10 text-[11px] font-semibold text-white hover:border-[#EA580C] cursor-pointer transition"
                      >
                        Detect &amp; Pin GPS
                      </button>
                      {typeof security.cafe_lat === "number" && (
                        <button
                          type="button"
                          onClick={() =>
                            setSecurity({ ...security, cafe_lat: null, cafe_lng: null })
                          }
                          className="min-h-[34px] px-2.5 rounded-full bg-[#EF4444]/15 text-[11px] font-semibold text-[#FCA5A5] cursor-pointer"
                        >
                          Clear GPS
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white font-semibold cursor-pointer transition"
              >
                Save Cafe &amp; Paytm Settings
              </button>
            </form>

            {/* Daily Reconciliation */}
            <div className="lg:col-span-6 rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-[#F8FAFC] flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-[#EA580C]" strokeWidth={1.75} />
                  Daily Paytm CSV Reconciliation (Phase 2)
                </h2>
                <SectionInfoButton
                  title="Paytm Settings & CSV Reconciliation"
                  description="Configure your Merchant UPI VPA, Wi-Fi, Happy Hour, and match daily Paytm settlements."
                  steps={[
                    "Update Cafe Name, GSTIN, Paytm UPI ID (VPA), and Happy Hour hours/discount on the left.",
                    "Paste or upload your Paytm Business CSV settlement file on the right and click Run Match Check.",
                    "Review matched payments and any discrepancies between software records and Paytm.",
                  ]}
                  theme="dark"
                />
              </div>
              <form onSubmit={runReconcile} className="space-y-3">
                <textarea
                  rows={5}
                  value={reconcileCsv}
                  onChange={(e) => setReconcileCsv(e.target.value)}
                  placeholder={"tx_id,upi_ref,amount,status\nPaste Paytm Business settlement CSV rows here..."}
                  className="w-full rounded-xl bg-[#0B0D11] border border-white/10 p-3 font-mono text-xs text-[#E2E8F0] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                />
                <div className="flex gap-2">
                  <input
                    type="file"
                    accept=".csv,.txt"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) setReconcileCsv(await file.text());
                    }}
                    className="text-xs text-[#94A3B8]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="ml-auto min-h-[44px] px-5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white text-sm font-semibold cursor-pointer transition"
                  >
                    Run Match Check
                  </button>
                </div>
              </form>

              {reports?.reconciliations[0] && (
                <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-4 space-y-2 text-xs">
                  <p className="font-semibold text-[#34D399] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Latest Report ({reports.reconciliations[0].date}):{" "}
                    {reports.reconciliations[0].matched_count} Matched
                  </p>
                  <p className="text-[#FBBF24]">
                    Paid in software, not in Paytm:{" "}
                    {reports.reconciliations[0].paid_in_software_not_paytm.length}
                  </p>
                  <p className="text-[#F87171]">
                    Paid in Paytm, not in software:{" "}
                    {reports.reconciliations[0].paid_in_paytm_not_software.length}
                  </p>
                </div>
              )}

              <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#F8FAFC]">Database Maintenance</p>
                  <p className="text-[11px] text-[#94A3B8]">
                    Purge any legacy sample orders or demo records from Cloud Firestore.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={cleanupDemoRecords}
                  className="min-h-[40px] px-4 rounded-full bg-[#EF4444]/15 border border-[#EF4444]/35 text-xs font-semibold text-[#FCA5A5] hover:bg-[#EF4444] hover:text-white cursor-pointer transition"
                >
                  Clean Up Legacy Demo Records
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STAFF ACCOUNTS & AUDIT LOG */}
        {tab === "staff" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={createStaffAccount}
              className="lg:col-span-4 rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-3 h-fit"
            >
              <h2 className="text-lg font-bold text-[#F8FAFC]">Add Staff / Kitchen Account</h2>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0B0D11] border border-white/10">
                <button
                  type="button"
                  onClick={() => setStaffAuthMode("google_invite")}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer transition ${
                    staffAuthMode === "google_invite"
                      ? "bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white"
                      : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  Google Invite
                </button>
                <button
                  type="button"
                  onClick={() => setStaffAuthMode("email_password")}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer transition ${
                    staffAuthMode === "email_password"
                      ? "bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white"
                      : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  Email + Password
                </button>
              </div>
              <input
                type="text"
                required
                value={newStaffName}
                onChange={(e) => setNewStaffName(e.target.value)}
                placeholder="Name (e.g. Rahul - Barista)"
                className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
              />
              <input
                type="email"
                required
                value={newStaffEmail}
                onChange={(e) => setNewStaffEmail(e.target.value)}
                placeholder={
                  staffAuthMode === "google_invite"
                    ? "staff.gmail@gmail.com"
                    : "staff@yourcafe.com"
                }
                className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
              />
              {staffAuthMode === "email_password" && (
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newStaffPassword}
                  onChange={(e) => setNewStaffPassword(e.target.value)}
                  placeholder="Password (min 6 chars)"
                  className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                />
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <CustomSelect
                  theme="dark"
                  ariaLabel="Staff role"
                  value={newStaffRole}
                  onChange={(v) => setNewStaffRole(v as StaffRole)}
                  options={[
                    { value: "waiter", label: "Waiter / Counter", badge: "STAFF" },
                    { value: "kitchen", label: "Bar / Kitchen", badge: "KDS" },
                    { value: "owner", label: "Owner", badge: "ADMIN" },
                  ]}
                />
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{4,6}"
                  required
                  value={newStaffPin}
                  onChange={(e) => setNewStaffPin(e.target.value)}
                  placeholder="4–6 digit PIN"
                  className="min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/10 px-3 text-sm font-mono text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white font-semibold cursor-pointer transition"
              >
                {staffAuthMode === "google_invite"
                  ? "Invite Staff for Google Sign-In"
                  : "Create Email + Password Staff"}
              </button>
            </form>

            <div className="lg:col-span-8 space-y-4">
              <div className="rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="mono-label text-[#94A3B8]">CAFE TEAM ({staffList.length})</p>
                  <SectionInfoButton
                    title="Staff Accounts & Audit Log"
                    description="Invite Waiter/Kitchen/Owner team members and monitor all staff actions."
                    steps={[
                      "Use Google Invite to authorize a staff member's Gmail address — they become active on first Google login.",
                      "Or use Email + Password to create credentials directly with a 4–6 digit confirmation PIN.",
                      "Click View Profile to inspect live audit stats, rename, change role, or reset PIN for any non-owner team member — or Switch Profile to jump straight to their profile page.",
                    ]}
                    theme="dark"
                  />
                </div>
                {staffList.map((s) => {
                  const isNonOwner = s.role !== "owner" && s.uid !== staff.uid;
                  const switchHref =
                    s.role === "kitchen"
                      ? `/kitchen/profile?viewUid=${encodeURIComponent(s.uid)}`
                      : `/staff/profile?viewUid=${encodeURIComponent(s.uid)}`;

                  return (
                    <div
                      key={s.id}
                      className="rounded-xl bg-[#0B0D11] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold text-[#F8FAFC]">{s.name}</p>
                        <p className="text-xs text-[#94A3B8]">
                          {s.email} · {s.role.toUpperCase()}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {isNonOwner && (
                          <>
                            <button
                              type="button"
                              onClick={() => openStaffModal(s)}
                              className="min-h-[34px] px-3 rounded-full bg-[#141821] border border-white/10 text-[11px] font-semibold text-[#F8FAFC] hover:bg-[#1C2230] flex items-center gap-1 cursor-pointer transition"
                            >
                              <Eye className="w-3 h-3 text-[#EA580C]" />
                              View Profile
                            </button>
                            <Link
                              href={switchHref}
                              className="min-h-[34px] px-3 rounded-full bg-[#EA580C]/15 border border-[#EA580C]/40 text-[11px] font-semibold text-[#FB923C] hover:bg-[#EA580C] hover:text-white flex items-center gap-1 transition-colors"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              Switch Profile
                            </Link>
                          </>
                        )}
                        {s.uid !== staff.uid && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void triggerInviteMail("staff", s.id, s.name, s.role)}
                            className="min-h-[34px] px-3 rounded-full bg-[#141821] border border-white/10 text-[11px] font-semibold text-[#F8FAFC] hover:bg-[#1C2230] flex items-center gap-1 cursor-pointer transition"
                          >
                            <Mail className="w-3 h-3 text-[#EA580C]" />
                            Send Mail
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={s.uid === staff.uid}
                          onClick={() => toggleStaffActive(s.id, s.is_active)}
                          className={`mono-label px-3 py-1.5 rounded-full cursor-pointer disabled:opacity-60 ${
                            s.is_active
                              ? "bg-[#10B981]/20 text-[#34D399]"
                              : "bg-[#EF4444]/20 text-[#FCA5A5]"
                          }`}
                        >
                          {s.is_active ? "ACTIVE" : "DISABLED"}
                        </button>
                      </div>
                    </div>
                  );
                })}
                {staffInvites.length > 0 && (
                  <div className="pt-3 space-y-2">
                    <p className="mono-label text-[#FBBF24]">
                      PENDING GOOGLE INVITES ({staffInvites.length})
                    </p>
                    {staffInvites.map((inv) => (
                      <div
                        key={inv.id}
                        className="rounded-xl bg-[#0B0D11] border border-[#F59E0B]/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-sm font-semibold text-[#F8FAFC]">{inv.name}</p>
                          <p className="text-xs text-[#94A3B8]">
                            {inv.email} · {inv.role.toUpperCase()} · waiting for Google login
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void triggerInviteMail("invite", inv.id, inv.name, inv.role)
                            }
                            className="min-h-[36px] px-3.5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer transition"
                          >
                            <Send className="w-3 h-3" />
                            Send Invite Mail
                          </button>
                          <button
                            type="button"
                            onClick={() => revokeInvite(inv.id)}
                            className="min-h-[36px] px-3 rounded-full bg-[#EF4444]/15 text-xs font-semibold text-[#FCA5A5] hover:bg-[#EF4444]/25 cursor-pointer transition"
                          >
                            Revoke
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-2.5">
                <p className="mono-label text-[#94A3B8]">RECENT AUDIT LOG</p>
                <div className="max-h-64 overflow-y-auto custom-scrollbar pr-1 space-y-1.5 text-xs">
                  {reports?.auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-lg bg-[#0B0D11] border border-white/5 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="text-[#E2E8F0]">
                        <strong>{log.actor_name}</strong> · {log.action} ({log.entity})
                      </span>
                      <span className="font-mono text-[#94A3B8]">
                        {new Date(log.at).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* REVIEWS INBOX */}
        {tab === "reviews" && (
          <div className="rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <p className="mono-label text-[#94A3B8]">
                GUEST REVIEWS INBOX ({reports?.reviews.length ?? 0})
              </p>
              <SectionInfoButton
                title="Guest Reviews Inbox"
                description="Read verified guest star ratings and comments submitted after completing payment."
                steps={[
                  "Each review is tied to a real order number and table.",
                  "Guests automatically earn +10 loyalty points upon submitting a review.",
                ]}
                theme="dark"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {reports?.reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="rounded-xl bg-[#0B0D11] border border-white/10 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#F8FAFC]">
                      {rev.guest_name} · {rev.table_label}
                    </span>
                    <span className="flex items-center gap-1 text-[#FB923C] font-bold">
                      {rev.stars}
                      <Star className="w-4 h-4 fill-[#EA580C] text-[#EA580C]" />
                    </span>
                  </div>
                  <p className="text-sm text-[#E2E8F0]">
                    {rev.comment || "No written comment"}
                  </p>
                  <p className="text-xs text-[#94A3B8] font-mono">
                    Order #{rev.order_number} · +{rev.loyalty_points_earned} pts
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Professional Staff Invite Email Composer Modal */}
      {inviteMailModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Send professional staff invitation"
        >
          <div className="w-full max-w-lg rounded-3xl bg-[#141821] border border-white/10 text-[#F8FAFC] p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto custom-scrollbar">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="mono-label text-[10px] text-[#EA580C]">
                  PROFESSIONAL TEAM INVITATION
                </p>
                <h3 className="text-lg font-bold text-[#F8FAFC]">
                  Send Official Invite to {inviteMailModal.staffName}
                </h3>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  To: <strong className="text-white">{inviteMailModal.to}</strong> · Role:{" "}
                  <strong className="text-[#FB923C] uppercase">{inviteMailModal.role}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInviteMailModal(null);
                  setCopiedInvite(false);
                }}
                aria-label="Close modal"
                className="w-9 h-9 rounded-full bg-[#0B0D11] border border-white/10 flex items-center justify-center text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!inviteMailModal.emailSent && (
              <div className="rounded-xl bg-[#EA580C]/12 border border-[#EA580C]/35 p-3 text-xs text-[#E2E8F0] space-y-1">
                <p className="font-semibold text-[#FB923C]">
                  1-Click Send Ready (From Your Gmail / Mail App)
                </p>
                <p className="text-[#94A3B8]">
                  Automatic background email requires <code>RESEND_API_KEY</code> in{" "}
                  <code>.env.local</code>. Use <strong>Send via Gmail</strong> below to deliver
                  this formatted invitation directly from your Gmail right now:
                </p>
              </div>
            )}

            <div className="rounded-2xl bg-[#0B0D11] border border-white/10 p-4 space-y-2 text-xs">
              <p className="text-[#94A3B8]">
                Subject:{" "}
                <strong className="text-white">{inviteMailModal.subject}</strong>
              </p>
              <pre className="whitespace-pre-wrap font-sans text-[#E2E8F0] leading-relaxed text-xs max-h-56 overflow-y-auto custom-scrollbar pr-1 pt-2 border-t border-white/10">
                {inviteMailModal.textBody}
              </pre>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
                  inviteMailModal.to
                )}&su=${encodeURIComponent(inviteMailModal.subject)}&body=${encodeURIComponent(
                  inviteMailModal.textBody
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-md shadow-[#EA580C]/25 transition"
              >
                <Mail className="w-4 h-4" />
                Open in Gmail &amp; Send
              </a>
              <a
                href={`mailto:${encodeURIComponent(
                  inviteMailModal.to
                )}?subject=${encodeURIComponent(
                  inviteMailModal.subject
                )}&body=${encodeURIComponent(inviteMailModal.textBody)}`}
                className="min-h-[44px] px-4 rounded-full bg-[#0B0D11] border border-white/10 hover:bg-[#1C2230] text-xs font-semibold text-white flex items-center justify-center gap-2 transition"
              >
                <Send className="w-3.5 h-3.5 text-[#EA580C]" />
                Default Mail App
              </a>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(inviteMailModal.textBody)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 rounded-full bg-[#25D366]/15 border border-[#25D366]/35 text-[#72E89B] text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Send on WhatsApp
              </a>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `Subject: ${inviteMailModal.subject}\n\n${inviteMailModal.textBody}`
                    );
                    setCopiedInvite(true);
                    setTimeout(() => setCopiedInvite(false), 2500);
                  } catch {
                    // ignore clipboard failure
                  }
                }}
                className="min-h-[42px] px-4 rounded-full bg-[#0B0D11] border border-white/10 hover:bg-[#1C2230] text-xs font-semibold text-[#F8FAFC] flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                {copiedInvite ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#34D399]" />
                    Copied Invite!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#EA580C]" />
                    Copy Email Message
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Staff Member Profile & Activity Modal (Non-Owner Cafe Team) */}
      {selectedStaffModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Staff Profile Inspector"
        >
          <div className="w-full max-w-2xl rounded-3xl bg-[#141821] border border-white/10 p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#EA580C] to-[#F97316] text-white flex items-center justify-center text-lg font-bold shrink-0">
                  {selectedStaffModal.name.slice(0, 1).toUpperCase()}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-[#F8FAFC]">{selectedStaffModal.name}</h3>
                    <span className="mono-label px-2.5 py-0.5 rounded-full bg-[#EA580C]/20 text-[#FB923C]">
                      {selectedStaffModal.role.toUpperCase()}
                    </span>
                    <span
                      className={`mono-label px-2.5 py-0.5 rounded-full ${
                        selectedStaffModal.is_active
                          ? "bg-[#10B981]/20 text-[#34D399]"
                          : "bg-[#EF4444]/20 text-[#FCA5A5]"
                      }`}
                    >
                      {selectedStaffModal.is_active ? "ACTIVE" : "DISABLED"}
                    </span>
                  </div>
                  <p className="text-xs text-[#94A3B8] mt-0.5">{selectedStaffModal.email}</p>
                  <p className="text-[11px] text-[#64748B] font-mono mt-0.5">
                    UID {selectedStaffModal.uid}
                    {selectedStaffModal.created_at
                      ? ` · Joined ${new Date(selectedStaffModal.created_at).toLocaleDateString()}`
                      : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStaffModal(null)}
                aria-label="Close staff profile modal"
                className="w-9 h-9 rounded-full bg-[#0B0D11] border border-white/10 flex items-center justify-center text-[#94A3B8] hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const memberLogs = (reports?.auditLogs || []).filter(
                (l) => l.actor_uid === selectedStaffModal.uid
              );
              const lastActive = memberLogs[0]?.at
                ? new Date(memberLogs[0].at).toLocaleString()
                : "No actions yet";
              const targetSwitchHref =
                selectedStaffModal.role === "kitchen"
                  ? `/kitchen/profile?viewUid=${encodeURIComponent(selectedStaffModal.uid)}`
                  : `/staff/profile?viewUid=${encodeURIComponent(selectedStaffModal.uid)}`;

              return (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-3.5">
                      <p className="mono-label text-[10px] text-[#94A3B8]">RECORDED ACTIONS</p>
                      <p className="text-xl font-bold text-[#F8FAFC] mt-1 tabular-nums">
                        {memberLogs.length}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-3.5">
                      <p className="mono-label text-[10px] text-[#94A3B8]">ASSIGNED PORTAL</p>
                      <p className="text-sm font-semibold text-[#F8FAFC] mt-1.5">
                        {selectedStaffModal.role === "kitchen"
                          ? "Kitchen Display (KDS)"
                          : "Staff Waiter Tablet"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-3.5">
                      <p className="mono-label text-[10px] text-[#94A3B8]">LAST ACTIVITY</p>
                      <p className="text-xs font-mono text-[#E2E8F0] mt-1.5 truncate">
                        {lastActive}
                      </p>
                    </div>
                  </div>

                  <form
                    onSubmit={saveModalStaffChanges}
                    className="rounded-2xl bg-[#0B0D11] border border-white/10 p-4 space-y-3"
                  >
                    <p className="mono-label text-[10px] text-[#EA580C] flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5" />
                      MANAGE PROFILE, ROLE &amp; CONFIRMATION PIN
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">
                          Display Name
                        </label>
                        <input
                          type="text"
                          required
                          value={modalStaffName}
                          onChange={(e) => setModalStaffName(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl bg-[#141821] border border-white/10 px-3 text-xs text-[#F8FAFC] focus:outline-none focus:border-[#EA580C]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">Role</label>
                        <CustomSelect
                          ariaLabel="Staff Role"
                          value={modalStaffRole}
                          onChange={(val) => setModalStaffRole(val as StaffRole)}
                          options={[
                            { value: "waiter", label: "Waiter / Counter" },
                            { value: "kitchen", label: "Kitchen Staff" },
                          ]}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">
                          Reset PIN (Optional, 4–6 digits)
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          pattern="\d{4,6}"
                          value={modalStaffPin}
                          onChange={(e) => setModalStaffPin(e.target.value)}
                          placeholder="Leave blank to keep"
                          className="w-full min-h-[42px] rounded-xl bg-[#141821] border border-white/10 px-3 text-xs font-mono text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          toggleStaffActive(selectedStaffModal.id, selectedStaffModal.is_active)
                        }
                        className={`min-h-[38px] px-4 rounded-full text-xs font-semibold cursor-pointer ${
                          selectedStaffModal.is_active
                            ? "bg-[#EF4444]/15 border border-[#EF4444]/40 text-[#FCA5A5]"
                            : "bg-[#10B981]/20 border border-[#10B981]/40 text-[#6EE7B7]"
                        }`}
                      >
                        {selectedStaffModal.is_active ? "Disable Access" : "Enable Access"}
                      </button>
                      <button
                        type="submit"
                        disabled={modalSaving}
                        className="min-h-[38px] px-5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white text-xs font-bold cursor-pointer disabled:opacity-60 transition"
                      >
                        {modalSaving ? "Saving..." : "Save Staff Changes"}
                      </button>
                    </div>
                  </form>

                  <div className="rounded-2xl bg-[#0B0D11] border border-white/10 p-4 space-y-2.5">
                    <p className="mono-label text-[10px] text-[#94A3B8] flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
                      RECENT LIVE ACTIVITY ({memberLogs.length})
                    </p>
                    {memberLogs.length === 0 ? (
                      <p className="text-xs text-[#94A3B8]">
                        No actions logged for {selectedStaffModal.name} yet.
                      </p>
                    ) : (
                      <div className="max-h-40 overflow-y-auto custom-scrollbar pr-1 space-y-1.5 text-xs">
                        {memberLogs.slice(0, 12).map((log) => (
                          <div
                            key={log.id}
                            className="rounded-lg bg-[#141821] px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <span className="text-[#E2E8F0]">
                              {log.action} · <span className="text-[#94A3B8]">{log.entity}</span>
                            </span>
                            <span className="font-mono text-[11px] text-[#94A3B8]">
                              {new Date(log.at).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSelectedStaffModal(null)}
                      className="min-h-[42px] px-4 rounded-full bg-[#0B0D11] border border-white/10 text-xs font-semibold text-[#F8FAFC] hover:bg-[#1C2230] cursor-pointer transition"
                    >
                      Close
                    </button>
                    <Link
                      href={targetSwitchHref}
                      className="min-h-[42px] px-5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white text-xs font-bold flex items-center gap-2 shadow-md shadow-[#EA580C]/25 transition"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      Switch to {selectedStaffModal.name}&apos;s Full Profile Page
                    </Link>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </AppSideShell>
  );
}
