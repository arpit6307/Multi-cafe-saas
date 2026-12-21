"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRightLeft,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  Coffee,
  Flame,
  Home,
  IndianRupee,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Tablet,
  User,
  Users,
  Wifi,
} from "lucide-react";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import {
  formatFirebaseAuthError,
  getAuthHeaders,
  getFirebaseAuth,
  getFirebaseDb,
  sendPasswordResetEmail,
} from "@/lib/firebase-client";
import type {
  AuditLogEntry,
  CafeConfig,
  MenuItem,
  Order,
  Payment,
  CafeTable,
  StaffRole,
  WaiterCall,
} from "@/lib/types";
import type { AuthenticatedStaff } from "@/components/StaffAuthGate";
import { AppSideShell } from "@/components/ui/AppSideShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { LogoCropUploader } from "@/components/ui/LogoCropUploader";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";

interface StaffProfileShellProps {
  staff: AuthenticatedStaff;
  onSignOut: () => Promise<void>;
  portalHref: string;
  portalLabel: string;
  roleTitle: string;
  variant: "owner" | "staff" | "kitchen";
}

export function StaffProfileShell({
  staff,
  onSignOut,
  portalHref,
  portalLabel,
  roleTitle,
  variant,
}: StaffProfileShellProps) {
  const [displayName, setDisplayName] = useState(staff.name);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [cafe, setCafe] = useState<CafeConfig | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [waiterCalls, setWaiterCalls] = useState<WaiterCall[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);

  // Owner-only team profile switching (for non-owner Waiter / Kitchen members)
  const canSwitchTeamProfiles = staff.role === "owner" && variant !== "owner";
  const [teamMembers, setTeamMembers] = useState<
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
  const [switchedUid, setSwitchedUid] = useState("");

  // Owner Cafe Branding, Logo & Footer Settings
  const syncedCafeVersionRef = useRef<string>("");
  const [cafeName, setCafeName] = useState("");
  const [cafeTagline, setCafeTagline] = useState("");
  const [cafeLogoUrl, setCafeLogoUrl] = useState("/icon.svg");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [cafeLocation, setCafeLocation] = useState("");
  const [openingHours, setOpeningHours] = useState("");
  const [instagramHandle, setInstagramHandle] = useState("");
  const [upiVpa, setUpiVpa] = useState("");
  const [upiName, setUpiName] = useState("");
  const [gstin, setGstin] = useState("");
  const [gstRatePct, setGstRatePct] = useState(5);
  const [wifiName, setWifiName] = useState("");
  const [wifiPass, setWifiPass] = useState("");
  const [savingCafe, setSavingCafe] = useState(false);

  useEffect(() => {
    const cafeId = staff.cafe_id || DEFAULT_CAFE_ID;
    const db = getFirebaseDb();

    const unsubCafe = onSnapshot(doc(db, "cafes", cafeId), (snap) => {
      if (snap.exists()) {
        const nextCafe = { id: snap.id, ...(snap.data() as Omit<CafeConfig, "id">) };
        setCafe(nextCafe);
        const versionKey = `${nextCafe.id}_${nextCafe.updated_at || ""}`;
        if (syncedCafeVersionRef.current !== versionKey) {
          syncedCafeVersionRef.current = versionKey;
          setCafeName(nextCafe.name || "");
          setCafeTagline(nextCafe.tagline || "");
          setCafeLogoUrl(nextCafe.logo_url || "/icon.svg");
          setContactEmail(nextCafe.contact_email || "");
          setContactPhone(nextCafe.contact_phone || "");
          setCafeLocation(nextCafe.location || "");
          setOpeningHours(nextCafe.opening_hours || "");
          setInstagramHandle(nextCafe.instagram_handle || "");
          setUpiVpa(nextCafe.upi_vpa || "");
          setUpiName(nextCafe.upi_name || "");
          setGstin(nextCafe.gstin || "");
          setGstRatePct(Number(nextCafe.gst_rate_pct ?? 5));
          setWifiName(nextCafe.wifi_name || "");
          setWifiPass(nextCafe.wifi_pass || "");
        }
      }
    });

    const unsubLogs = onSnapshot(
      canSwitchTeamProfiles
        ? query(collection(db, "audit_log"), where("cafe_id", "==", cafeId))
        : query(collection(db, "audit_log"), where("actor_uid", "==", staff.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AuditLogEntry, "id">),
        }));
        list.sort((a, b) => b.at.localeCompare(a.at));
        setAuditLogs(list);
      },
      () => {}
    );

    const unsubOrders = onSnapshot(
      query(collection(db, "orders"), where("cafe_id", "==", cafeId)),
      (snap) => {
        setOrders(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, "id">) })));
      },
      () => {}
    );

    const unsubTables = onSnapshot(
      query(collection(db, "tables"), where("cafe_id", "==", cafeId)),
      (snap) => {
        setTables(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CafeTable, "id">) }))
        );
      },
      () => {}
    );

    const unsubPayments = onSnapshot(
      query(collection(db, "payments"), where("cafe_id", "==", cafeId)),
      (snap) => {
        setPayments(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Payment, "id">) }))
        );
      },
      () => {}
    );

    const unsubCalls = onSnapshot(
      query(collection(db, "waiter_calls"), where("cafe_id", "==", cafeId)),
      (snap) => {
        setWaiterCalls(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WaiterCall, "id">) }))
        );
      },
      () => {}
    );

    const unsubMenu = onSnapshot(
      query(collection(db, "menu_items"), where("cafe_id", "==", cafeId)),
      (snap) => {
        setMenuItems(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MenuItem, "id">) }))
        );
      },
      () => {}
    );

    return () => {
      unsubCafe();
      unsubLogs();
      unsubOrders();
      unsubTables();
      unsubPayments();
      unsubCalls();
      unsubMenu();
    };
  }, [staff.uid, staff.cafe_id, canSwitchTeamProfiles]);

  useEffect(() => {
    if (!canSwitchTeamProfiles) return;
    let active = true;
    const requestedUid =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("viewUid")?.trim() || ""
        : "";

    async function loadTeam() {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch("/api/admin/staff", { headers });
        if (!res.ok) return;
        const data = (await res.json()) as {
          staff?: Array<{
            id: string;
            uid: string;
            name: string;
            email: string;
            role: StaffRole;
            is_active: boolean;
            created_at?: string;
          }>;
        };
        if (!active) return;
        const list = data.staff || [];
        setTeamMembers(list);
        if (requestedUid) {
          const match = list.find(
            (m) => m.uid === requestedUid && m.role !== "owner" && m.uid !== staff.uid
          );
          if (match) {
            setSwitchedUid(match.uid);
            setDisplayName(match.name);
          }
        }
      } catch {
        // ignore transient fetch errors
      }
    }

    void loadTeam();
    return () => {
      active = false;
    };
  }, [canSwitchTeamProfiles, staff.uid]);

  const nonOwnerTeam = useMemo(
    () => teamMembers.filter((m) => m.role !== "owner" && m.uid !== staff.uid),
    [teamMembers, staff.uid]
  );

  const switchedMember = useMemo(
    () =>
      canSwitchTeamProfiles && switchedUid
        ? nonOwnerTeam.find((m) => m.uid === switchedUid) ?? null
        : null,
    [canSwitchTeamProfiles, switchedUid, nonOwnerTeam]
  );

  const isSwitchedView = Boolean(switchedMember);
  const activeSubject = switchedMember ?? staff;

  const visibleLogs = useMemo(
    () => auditLogs.filter((l) => l.actor_uid === activeSubject.uid),
    [auditLogs, activeSubject.uid]
  );

  function handleSwitchMember(nextUid: string) {
    setSwitchedUid(nextUid);
    setStatusMsg("");
    setErrorMsg("");
    setCurrentPin("");
    setNewPin("");
    if (!nextUid) {
      setDisplayName(staff.name);
      return;
    }
    const target = nonOwnerTeam.find((m) => m.uid === nextUid);
    if (target) {
      setDisplayName(target.name);
    }
  }

  const metrics = useMemo(() => {
    if (variant === "owner") {
      const nonCancelled = orders.filter((o) => o.status !== "cancelled");
      const totalRevenue = payments
        .filter((p) => p.status === "confirmed")
        .reduce((s, p) => s + p.amount, 0);
      return [
        { label: "LIVE ORDERS", value: String(nonCancelled.length) },
        { label: "ACTIVE TABLES", value: String(tables.filter((t) => t.is_active).length) },
        { label: "MENU ITEMS", value: String(menuItems.length) },
        { label: "COLLECTED SALES", value: `₹${totalRevenue.toLocaleString("en-IN")}` },
      ];
    }

    if (variant === "staff") {
      const confirmedByMe = payments.filter(
        (p) => p.status === "confirmed" && p.confirmed_by === activeSubject.name
      ).length;
      const callsHandled = waiterCalls.filter((c) => c.acked_by === activeSubject.name).length;
      const openCalls = waiterCalls.filter((c) => c.status !== "resolved").length;
      const activeOrders = orders.filter(
        (o) => o.status !== "paid" && o.status !== "cancelled"
      ).length;
      return [
        { label: "PAYMENTS CONFIRMED", value: String(confirmedByMe) },
        { label: "CALLS HANDLED", value: String(callsHandled) },
        { label: "OPEN WAITER CALLS", value: String(openCalls) },
        { label: "ACTIVE ORDERS", value: String(activeOrders) },
      ];
    }

    const activeTickets = orders.filter(
      (o) => o.status === "confirmed" || o.status === "preparing"
    ).length;
    const readyCount = visibleLogs.filter((l) => l.action === "kds_station_ready").length;
    const outOfStock = menuItems.filter((m) => !m.is_available).length;
    return [
      { label: "ACTIVE KDS TICKETS", value: String(activeTickets) },
      { label: "STATIONS MARKED READY", value: String(readyCount) },
      { label: "OUT-OF-STOCK ITEMS", value: String(outOfStock) },
      { label: "TOTAL MENU ITEMS", value: String(menuItems.length) },
    ];
  }, [
    variant,
    orders,
    tables,
    menuItems,
    payments,
    waiterCalls,
    visibleLogs,
    activeSubject.name,
  ]);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const headers = await getAuthHeaders();
      if (isSwitchedView && switchedMember) {
        const nextName = displayName.trim();
        const res = await fetch("/api/admin/staff", {
          method: "PATCH",
          headers,
          body: JSON.stringify({ id: switchedMember.id, name: nextName }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not update team member name");
        setTeamMembers((prev) =>
          prev.map((m) => (m.id === switchedMember.id ? { ...m, name: nextName } : m))
        );
        setDisplayName(nextName);
        setStatusMsg(`${nextName}'s profile name updated in Firestore.`);
      } else {
        const res = await fetch("/api/profile", {
          method: "PATCH",
          headers,
          body: JSON.stringify({ name: displayName.trim() }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not update name");
        setDisplayName(data.staff.name);
        setStatusMsg("Profile name updated in Firestore.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSaving(false);
    }
  }

  async function changePin(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const headers = await getAuthHeaders();
      if (isSwitchedView && switchedMember) {
        const res = await fetch("/api/admin/staff", {
          method: "PATCH",
          headers,
          body: JSON.stringify({
            id: switchedMember.id,
            new_pin: newPin.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not reset confirmation PIN");
        setNewPin("");
        setStatusMsg(`Confirmation PIN updated for ${switchedMember.name}.`);
      } else {
        const res = await fetch("/api/profile", {
          method: "PATCH",
          headers,
          body: JSON.stringify({
            current_pin: currentPin.trim(),
            new_pin: newPin.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not update PIN");
        setCurrentPin("");
        setNewPin("");
        setStatusMsg("Confirmation PIN updated.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "PIN update failed");
    } finally {
      setSaving(false);
    }
  }

  async function sendReset() {
    setStatusMsg("");
    setErrorMsg("");
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), activeSubject.email);
      setStatusMsg(`Password reset email sent to ${activeSubject.email}.`);
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    }
  }

  async function saveCafeBranding(overrideLogoUrl?: string) {
    if (variant !== "owner") return;
    setSavingCafe(true);
    setStatusMsg("");
    setErrorMsg("");
    const nextLogo = overrideLogoUrl !== undefined ? overrideLogoUrl : cafeLogoUrl;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/cafe", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          name: cafeName.trim() || cafe?.name || "Smart Cafe",
          tagline: cafeTagline.trim(),
          logo_url: nextLogo,
          contact_email: contactEmail.trim(),
          contact_phone: contactPhone.trim(),
          location: cafeLocation.trim(),
          opening_hours: openingHours.trim(),
          instagram_handle: instagramHandle.trim(),
          upi_vpa: upiVpa.trim(),
          upi_name: upiName.trim(),
          gstin: gstin.trim(),
          gst_rate_pct: Number(gstRatePct) || 0,
          wifi_name: wifiName.trim(),
          wifi_pass: wifiPass.trim(),
        }),
      });
      const d = (await res.json()) as { error?: string; cafe?: CafeConfig };
      if (!res.ok) throw new Error(d.error || "Failed updating cafe branding");
      if (d.cafe) {
        setCafe(d.cafe);
        setCafeLogoUrl(d.cafe.logo_url || "/icon.svg");
      }
      setStatusMsg(
        overrideLogoUrl !== undefined
          ? "Cropped cafe logo saved to Cloudinary & updated live across the app!"
          : "Cafe brand, footer contact & store details updated live!"
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed updating cafe details");
    } finally {
      setSavingCafe(false);
    }
  }

  return (
    <AppSideShell
      theme="dark"
      brandName={cafe?.name || "Smart Cafe"}
      brandLogoUrl={cafe?.logo_url}
      subtitle={roleTitle}
      brandHref={portalHref}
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
          heading: "Account",
          items: [
            {
              id: "profile",
              label: roleTitle,
              icon: User,
              href: `/${variant}/profile`,
              active: true,
            },
            {
              id: "portal-back",
              label: portalLabel,
              icon: ArrowLeft,
              href: portalHref,
            },
          ],
        },
        {
          heading: "Portals",
          items: [
            ...(staff.role === "owner" && variant !== "owner"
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
            ...(variant !== "staff"
              ? [{ id: "staff-tablet", label: "Staff Waiter Portal", icon: Tablet, href: "/staff" }]
              : []),
            ...(variant !== "kitchen"
              ? [{ id: "kitchen-kds", label: "Kitchen Display (KDS)", icon: Flame, href: "/kitchen" }]
              : []),
            { id: "home", label: "Platform Home", icon: Home, href: "/" },
          ],
        },
      ]}
      topRightSlot={
        <div className="flex items-center gap-2">
          <Link
            href={portalHref}
            className="btn-modern min-h-[38px] px-3.5 rounded-full bg-[#141821] border border-white/15 text-xs font-semibold text-[#CBD5E1] flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">{portalLabel}</span>
          </Link>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[38px] px-3.5 rounded-full bg-[#141821] border border-white/15 text-xs font-semibold text-[#CBD5E1] hover:text-white flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      }
      sidebarFooterSlot={
        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[38px] rounded-xl bg-[#141821] border border-white/10 text-xs font-semibold text-[#CBD5E1] hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
          Sign Out
        </button>
      }
    >

      <main className="flex-1 max-w-5xl w-full mx-auto p-5 space-y-5">
        {(statusMsg || errorMsg) && (
          <div>
            {statusMsg && (
              <div className="rounded-xl bg-[#10B981]/15 border border-[#10B981]/40 px-4 py-2.5 text-sm text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2} />
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 px-4 py-2.5 text-sm text-red-200"
              >
                {errorMsg}
              </div>
            )}
          </div>
        )}

        {/* Owner Non-Owner Team Profile Switcher */}
        {canSwitchTeamProfiles && (
          <section className="rounded-2xl bg-[#141821] border border-[#EA580C]/35 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EA580C]/15 border border-[#EA580C]/35 flex items-center justify-center text-[#FB923C] shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <p className="mono-label text-[10px] text-[#FB923C] flex items-center gap-1">
                  <ArrowRightLeft className="w-3 h-3" />
                  {isSwitchedView ? "VIEWING TEAM MEMBER PROFILE" : "OWNER PROFILE SWITCHER"}
                </p>
                <p className="text-xs text-[#CBD5E1] mt-0.5">
                  {nonOwnerTeam.length > 0
                    ? `Switch between any of your ${nonOwnerTeam.length} non-owner team profile${nonOwnerTeam.length > 1 ? "s" : ""} or return to your Owner profile.`
                    : "No non-owner Waiter or Kitchen staff added yet — add team members from Owner → Staff & Audit."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 min-w-[260px]">
              <div className="min-w-[220px] flex-1">
                <CustomSelect
                  ariaLabel="Switch Cafe Team Profile"
                  value={switchedUid}
                  onChange={handleSwitchMember}
                  options={[
                    { value: "", label: `My Profile (${staff.name} · Owner)` },
                    ...nonOwnerTeam.map((m) => ({
                      value: m.uid,
                      label: `${m.name} (${m.role.toUpperCase()})`,
                    })),
                  ]}
                />
              </div>
              <Link
                href="/owner"
                className="min-h-[40px] px-3.5 rounded-full bg-[#0B0D11] border border-white/15 text-xs font-semibold text-[#CBD5E1] hover:text-white flex items-center gap-1.5"
              >
                <BarChart3 className="w-3.5 h-3.5 text-[#FB923C]" />
                Owner Portal
              </Link>
            </div>
          </section>
        )}

        {/* Identity Card */}
        <section className="rounded-2xl bg-[#141821] border border-white/10 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {!isSwitchedView && cafe?.logo_url && cafe.logo_url !== "/icon.svg" ? (
              <div className="w-14 h-14 rounded-2xl overflow-hidden border border-white/15 bg-[#0B0D11] shrink-0">
                <Image
                  src={cafe.logo_url}
                  alt={cafe.name || "Cafe logo"}
                  width={56}
                  height={56}
                  unoptimized
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#EA580C] to-[#F97316] text-white flex items-center justify-center text-xl font-bold shrink-0">
                {(displayName || activeSubject.name).slice(0, 1).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-white">
                  {displayName || activeSubject.name}
                </h2>
                <span className="mono-label px-2.5 py-0.5 rounded-full bg-[#EA580C]/20 text-[#FB923C]">
                  {activeSubject.role.toUpperCase()}
                </span>
                <span
                  className={`mono-label px-2.5 py-0.5 rounded-full ${
                    activeSubject.is_active
                      ? "bg-[#10B981]/15 text-[#34D399]"
                      : "bg-[#EF4444]/15 text-red-200"
                  }`}
                >
                  {activeSubject.is_active ? "ACTIVE" : "DISABLED"}
                </span>
              </div>
              <p className="text-xs text-[#94A3B8] mt-1">{activeSubject.email}</p>
              <p className="text-[11px] text-[#64748B] font-mono mt-0.5">
                {activeSubject.created_at
                  ? `Joined ${new Date(activeSubject.created_at).toLocaleDateString()} · `
                  : ""}
                UID {activeSubject.uid}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {isSwitchedView && (
              <button
                type="button"
                onClick={() => handleSwitchMember("")}
                className="min-h-[42px] px-4 rounded-full bg-[#0B0D11] border border-white/15 text-[#CBD5E1] hover:text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5 text-[#FB923C]" />
                Back to My Profile
              </button>
            )}
            <Link
              href={portalHref}
              className="min-h-[42px] px-4 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Coffee className="w-4 h-4" strokeWidth={1.75} />
              Open {portalLabel}
            </Link>
          </div>
        </section>

        {/* Live Role Metrics */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {metrics.map((m) => (
            <div
              key={m.label}
              className="rounded-2xl bg-[#141821] border border-white/10 p-4"
            >
              <p className="mono-label text-[#94A3B8]">{m.label}</p>
              <p className="text-2xl font-bold text-white mt-1.5 tabular-nums">{m.value}</p>
            </div>
          ))}
        </section>

        {/* Edit Profile + Security */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <form
            onSubmit={saveName}
            className="rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-3.5"
          >
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <User className="w-4 h-4 text-[#FB923C]" strokeWidth={1.75} />
              Profile Details
              <SectionInfoButton
                title={roleTitle}
                description="View your live role metrics, edit your display name, and manage your Staff PIN."
                steps={[
                  "Update your Display Name anytime — changes sync across portals and audit logs.",
                  "Use Confirmation PIN & Password to update your 4–6 digit payment PIN or reset your password.",
                ]}
                theme="dark"
              />
            </h3>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Display Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Registered Email</label>
              <input
                type="email"
                disabled
                value={activeSubject.email}
                className="w-full min-h-[44px] rounded-xl bg-[#0B0D11]/60 border border-white/[0.08] px-3.5 text-sm text-[#64748B]"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[46px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {isSwitchedView ? `Save ${activeSubject.name}'s Name` : "Save Display Name"}
            </button>
          </form>

          <form
            onSubmit={changePin}
            className="rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-3.5"
          >
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#FB923C]" strokeWidth={1.75} />
              {isSwitchedView
                ? `Reset ${activeSubject.name}'s Confirmation PIN & Password`
                : "Staff Confirmation PIN & Password"}
            </h3>
            <div className={`grid gap-2.5 ${isSwitchedView ? "grid-cols-1" : "grid-cols-2"}`}>
              {!isSwitchedView && (
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">Current PIN</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    required
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value)}
                    placeholder="Current PIN"
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm font-mono text-white"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">New PIN (4–6 digits)</label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,6}"
                  required
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="New PIN"
                  className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm font-mono text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[46px] rounded-full bg-[#0B0D11] border border-[#EA580C]/40 text-[#FB923C] text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {isSwitchedView ? "Reset Staff Confirmation PIN" : "Update Confirmation PIN"}
            </button>
            <button
              type="button"
              onClick={sendReset}
              className="w-full min-h-[42px] rounded-full bg-[#0B0D11] border border-white/15 text-xs font-semibold text-[#CBD5E1] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5" strokeWidth={1.75} />
              Send Password Reset Email ({activeSubject.email})
            </button>
          </form>
        </div>

        {/* Owner Cafe Brand, Cloudinary Logo Cropper & Footer Studio */}
        {variant === "owner" && (
          <section className="rounded-2xl bg-[#141821] border border-white/10 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="mono-label text-[10px] text-[#D4A373] flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  CAFE BRAND &amp; FOOTER STUDIO
                </p>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-white">
                    Customize Cafe Logo, Name, Footer Email &amp; Location
                  </h3>
                  <SectionInfoButton
                    title="Cafe Brand & Footer Settings"
                    description="Upload & crop your cafe logo (hosted on Cloudinary), rename your cafe anytime, and customize the email, address, hours, UPI, and GST shown across your customer menus and footer."
                    theme="dark"
                  />
                </div>
              </div>
            </div>

            <LogoCropUploader
              currentLogoUrl={cafeLogoUrl}
              cafeName={cafeName || cafe?.name || "Smart Cafe"}
              onUploaded={async (secureUrl) => {
                setCafeLogoUrl(secureUrl);
                await saveCafeBranding(secureUrl);
              }}
              onResetLogo={async () => {
                setCafeLogoUrl("/icon.svg");
                await saveCafeBranding("/icon.svg");
              }}
            />

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveCafeBranding();
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs text-[#94A3B8] mb-1 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#FB923C]" />
                    Cafe / Restaurant Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={cafeName}
                    onChange={(e) => setCafeName(e.target.value)}
                    placeholder="e.g. Brew & Bites Cafe"
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#94A3B8] mb-1 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#FB923C]" />
                    Tagline / Subtitle
                  </label>
                  <input
                    type="text"
                    value={cafeTagline}
                    onChange={(e) => setCafeTagline(e.target.value)}
                    placeholder="Specialty Coffee · Fresh Artisanal Kitchen"
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#94A3B8] mb-1 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[#FB923C]" />
                    Footer Contact Email
                  </label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="hello@yourcafe.com"
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#94A3B8] mb-1 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#FB923C]" />
                    Footer Location / Address
                  </label>
                  <input
                    type="text"
                    value={cafeLocation}
                    onChange={(e) => setCafeLocation(e.target.value)}
                    placeholder="Gomti Nagar, Lucknow · Near Riverfront"
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#94A3B8] mb-1 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#FB923C]" />
                    Support Phone / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#94A3B8] mb-1 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#FB923C]" />
                    Opening Hours (shown in Footer)
                  </label>
                  <input
                    type="text"
                    value={openingHours}
                    onChange={(e) => setOpeningHours(e.target.value)}
                    placeholder="Open Daily · 9:00 AM – 11:00 PM"
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#94A3B8] mb-1 flex items-center gap-1.5">
                    <IndianRupee className="w-3.5 h-3.5 text-[#FB923C]" />
                    Merchant UPI ID (for Guest Food Bills)
                  </label>
                  <input
                    type="text"
                    value={upiVpa}
                    onChange={(e) => setUpiVpa(e.target.value)}
                    placeholder="yourcafe@paytm"
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm font-mono text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs text-[#94A3B8] mb-1">
                      Instagram Handle
                    </label>
                    <input
                      type="text"
                      value={instagramHandle}
                      onChange={(e) => setInstagramHandle(e.target.value)}
                      placeholder="@yourcafe"
                      className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#94A3B8] mb-1">GST %</label>
                    <input
                      type="number"
                      min={0}
                      max={28}
                      value={gstRatePct}
                      onChange={(e) => setGstRatePct(Number(e.target.value))}
                      className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-[#94A3B8] mb-1 flex items-center gap-1.5">
                    <Wifi className="w-3.5 h-3.5 text-[#FB923C]" />
                    Guest Wi-Fi Name
                  </label>
                  <input
                    type="text"
                    value={wifiName}
                    onChange={(e) => setWifiName(e.target.value)}
                    placeholder="CafeGuestWiFi"
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">
                    Guest Wi-Fi Password
                  </label>
                  <input
                    type="text"
                    value={wifiPass}
                    onChange={(e) => setWifiPass(e.target.value)}
                    placeholder="Optional Wi-Fi password"
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-[#94A3B8]">
                  Updates sync immediately to your Sidebar, Footer, Customer Menu &amp; QR Codes.
                </p>
                <button
                  type="submit"
                  disabled={savingCafe}
                  className="min-h-[46px] px-6 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] disabled:opacity-55 text-white text-sm font-semibold cursor-pointer"
                >
                  {savingCafe ? "Saving Brand Settings..." : "Save Cafe Brand & Footer Settings"}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Recent Live Audit Activity */}
        <section className="rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-3">
          <p className="mono-label text-[#94A3B8] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#10B981]" strokeWidth={1.75} />
            {isSwitchedView
              ? `${activeSubject.name.toUpperCase()}'S RECENT ACTIVITY LOG (${visibleLogs.length})`
              : `MY RECENT ACTIVITY LOG (${visibleLogs.length})`}
          </p>
          {visibleLogs.length === 0 ? (
            <p className="text-sm text-[#94A3B8]">No activity recorded yet.</p>
          ) : (
            <div className="max-h-64 overflow-y-auto custom-scrollbar pr-1 space-y-1.5 text-xs">
              {visibleLogs.slice(0, 20).map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg bg-[#0B0D11] border border-white/[0.06] px-3.5 py-2 flex items-center justify-between gap-2"
                >
                  <span className="text-[#CBD5E1]">
                    {log.action} · <span className="text-[#94A3B8]">{log.entity}</span>
                  </span>
                  <span className="font-mono text-[#94A3B8]">
                    {new Date(log.at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </AppSideShell>
  );
}
