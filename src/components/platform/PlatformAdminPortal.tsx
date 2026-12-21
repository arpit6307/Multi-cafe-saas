"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  CreditCard,
  Gift,
  IndianRupee,
  LayoutDashboard,
  Loader2,
  LogOut,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Store,
  UserPlus,
  XCircle,
} from "lucide-react";
import { AppSideShell, type SideNavSection } from "@/components/ui/AppSideShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import {
  getFirebaseAuth,
  performInstantSignOut,
  signInWithEmailAndPassword,
  signInWithGoogle,
} from "@/lib/firebase-client";
import type {
  CafeConfig,
  PlatformBillingConfig,
  PlatformPlan,
  SubscriptionPlanId,
  SubscriptionRequest,
} from "@/lib/types";

interface OverviewResponse {
  config: PlatformBillingConfig;
  requests: SubscriptionRequest[];
  cafes: CafeConfig[];
  eligibleUsers?: Array<{ uid: string; name: string; email: string; phone: string }>;
  pendingOwnerInvites?: Array<{
    id: string;
    email: string;
    name: string;
    cafe_id: string;
    created_at: string;
  }>;
  cafeOwners?: Array<{ uid: string; name: string; email: string; cafe_id: string }>;
  summary: {
    totalRevenueInr: number;
    approvedSubscriptions: number;
    pendingRequests: number;
    totalCafes: number;
    activeCafes: number;
  };
}

type AdminSection = "approvals" | "cafes" | "billing";

export function PlatformAdminPortal() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [section, setSection] = useState<AdminSection>("approvals");
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});

  // Login form (when signed out)
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);

  // Billing config editor state
  const [platformName, setPlatformName] = useState("Smart Cafe SaaS");
  const [upiVpa, setUpiVpa] = useState("");
  const [upiName, setUpiName] = useState("");
  const [supportWhatsapp, setSupportWhatsapp] = useState("");
  const [plansDraft, setPlansDraft] = useState<PlatformPlan[]>([]);
  const [savingConfig, setSavingConfig] = useState(false);

  // Free Trial & Custom Time Period state (Onboarded Cafes & Licenses)
  const [selectedUserUid, setSelectedUserUid] = useState("");
  const [trialEmail, setTrialEmail] = useState("");
  const [trialOwnerName, setTrialOwnerName] = useState("");
  const [trialCafeName, setTrialCafeName] = useState("");
  const [trialUpiVpa, setTrialUpiVpa] = useState("");
  const [trialPin, setTrialPin] = useState("1432");
  const [trialPlan, setTrialPlan] = useState<SubscriptionPlanId>("pro");
  const [trialPeriodChoice, setTrialPeriodChoice] = useState("14");
  const [trialCustomDays, setTrialCustomDays] = useState("14");
  const [grantingTrial, setGrantingTrial] = useState(false);

  const [cafePeriodChoices, setCafePeriodChoices] = useState<Record<string, string>>({});
  const [cafeCustomDays, setCafeCustomDays] = useState<Record<string, string>>({});
  const [cafePlanChoices, setCafePlanChoices] = useState<
    Record<string, SubscriptionPlanId>
  >({});
  const [cafeResetFromNow, setCafeResetFromNow] = useState<Record<string, boolean>>({});

  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => setNowMs(Date.now()), 0);
    return () => window.clearTimeout(id);
  }, []);

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4200);
  }, []);

  const loadOverview = useCallback(async (u: User) => {
    setLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const token = await u.getIdToken();
      const res = await fetch("/api/platform/admin/overview", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 403 || res.status === 401) {
        setForbidden(true);
        setData(null);
        return;
      }
      const json = (await res.json()) as OverviewResponse & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Failed to load platform overview");
      }
      setData(json);
      setPlatformName(json.config.platform_name || "Smart Cafe SaaS");
      setUpiVpa(json.config.platform_upi_vpa || "");
      setUpiName(json.config.platform_upi_name || "Arpit Singh Yadav");
      setSupportWhatsapp(json.config.support_whatsapp || "");
      setPlansDraft(json.config.plans || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load console");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u && !u.isAnonymous) {
        void loadOverview(u);
      } else {
        setLoading(false);
        setData(null);
      }
    });
    return () => unsub();
  }, [loadOverview]);

  async function handleGoogleLogin() {
    setLoginBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google Sign-In failed");
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginBusy(true);
    setError(null);
    try {
      await signInWithEmailAndPassword(
        getFirebaseAuth(),
        emailInput.trim(),
        passwordInput
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Email Sign-In failed");
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleSignOut() {
    await performInstantSignOut();
    router.replace("/login");
  }

  async function handleRequestDecision(
    requestId: string,
    action: "approve" | "reject"
  ) {
    if (!user) return;
    setActionBusyId(requestId);
    setError(null);
    try {
      const token = await user.getIdToken(true);
      const res = await fetch("/api/platform/admin/approve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action,
          request_id: requestId,
          rejection_reason: rejectNotes[requestId] || "",
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        cafe?: { name: string; id: string };
      };
      if (!res.ok) throw new Error(json.error || "Action failed");
      flashToast(
        action === "approve"
          ? `Approved & provisioned "${json.cafe?.name || "Cafe"}"!`
          : "Subscription request rejected."
      );
      await loadOverview(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process request");
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleUpdateCafe(
    cafeId: string,
    payload: {
      subscription_status?: "active" | "suspended" | "expired";
      subscription_plan?: SubscriptionPlanId;
      extend_days?: number;
      reset_from_now?: boolean;
    }
  ) {
    if (!user) return;
    setActionBusyId(cafeId);
    setError(null);
    try {
      const token = await user.getIdToken(true);
      const res = await fetch("/api/platform/admin/approve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: "update_cafe",
          cafe_id: cafeId,
          ...payload,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Cafe update failed");
      flashToast("Cafe license & time period updated.");
      await loadOverview(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update cafe");
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleGrantFreeTrial(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const days =
      trialPeriodChoice === "custom"
        ? Number(trialCustomDays) || 14
        : Number(trialPeriodChoice) || 14;
    if (days < 1 || days > 3650) {
      setError("Trial period must be between 1 and 3650 days.");
      return;
    }

    setGrantingTrial(true);
    setError(null);
    try {
      const token = await user.getIdToken(true);
      const res = await fetch("/api/platform/admin/approve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: "grant_free_trial",
          owner_uid: selectedUserUid || undefined,
          owner_email: trialEmail.trim(),
          owner_name: trialOwnerName.trim(),
          cafe_name: trialCafeName.trim(),
          cafe_upi_vpa: trialUpiVpa.trim(),
          pin: trialPin.trim(),
          subscription_plan: trialPlan,
          trial_days: days,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        cafe?: CafeConfig;
        activationMode?: "direct" | "invite";
        ownerEmail?: string;
        trialDays?: number;
      };
      if (!res.ok) throw new Error(json.error || "Failed to grant free trial");

      flashToast(
        json.activationMode === "direct"
          ? `Granted ${json.trialDays}-day free ${trialPlan.toUpperCase()} trial to ${json.ownerEmail} (${json.cafe?.name}) — active immediately!`
          : `Granted ${json.trialDays}-day free ${trialPlan.toUpperCase()} trial to ${json.ownerEmail} (${json.cafe?.name}) — activates when they sign in on /login!`
      );
      setSelectedUserUid("");
      setTrialEmail("");
      setTrialOwnerName("");
      setTrialCafeName("");
      setTrialUpiVpa("");
      await loadOverview(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not grant free trial");
    } finally {
      setGrantingTrial(false);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSavingConfig(true);
    setError(null);
    try {
      const token = await user.getIdToken(true);
      const res = await fetch("/api/platform/config", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          platform_name: platformName.trim(),
          platform_upi_vpa: upiVpa.trim(),
          platform_upi_name: upiName.trim(),
          support_whatsapp: supportWhatsapp.trim(),
          plans: plansDraft,
        }),
      });
      const json = (await res.json()) as { error?: string; config?: PlatformBillingConfig };
      if (!res.ok) throw new Error(json.error || "Failed to save billing settings");
      flashToast("Platform UPI & plan pricing saved live!");
      await loadOverview(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save config");
    } finally {
      setSavingConfig(false);
    }
  }

  if (!authReady || loading) {
    return (
      <div className="min-h-screen bg-[#0B0D11] text-[#F8FAFC] flex flex-col items-center justify-center p-6">
        <Loader2 className="w-8 h-8 text-[#EA580C] animate-spin mb-3" />
        <p className="text-sm text-[#94A3B8]">Loading Platform Founder Console...</p>
      </div>
    );
  }

  if (!user || user.isAnonymous) {
    return (
      <div className="min-h-screen bg-[#0B0D11] text-[#F8FAFC] flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-3xl bg-[#141821] border border-white/10 p-6 sm:p-8 shadow-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#EA580C] to-[#F97316] text-white flex items-center justify-center shadow-[0_6px_16px_-4px_rgba(234,88,12,0.5)]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="mono-label text-[10px] text-[#EA580C]">FOUNDER REVENUE CONSOLE</p>
              <h1 className="text-lg font-bold">Platform Admin Sign-In</h1>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 p-3 text-xs text-[#FCA5A5] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            disabled={loginBusy}
            onClick={handleGoogleLogin}
            className="w-full py-3 rounded-xl bg-white hover:bg-[#F8FAFC] text-[#0F172A] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition"
          >
            {loginBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            Continue with Founder Google Account
          </button>

          <form onSubmit={handleEmailLogin} className="space-y-3 pt-2 border-t border-white/10">
            <input
              type="email"
              required
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="Founder email"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
            />
            <input
              type="password"
              required
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
            />
            <button
              type="submit"
              disabled={loginBusy}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white font-semibold text-sm cursor-pointer transition"
            >
              Sign In
            </button>
          </form>

          <div className="text-center">
            <Link href="/login" className="text-xs text-[#94A3B8] hover:text-white underline">
              Back to Sign In Portal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (forbidden) {
    return (
      <div className="min-h-screen bg-[#0B0D11] text-[#F8FAFC] flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-3xl bg-[#141821] border border-[#EF4444]/40 p-6 sm:p-8 space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#EF4444]/20 text-[#F87171] flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold">Platform Founder Access Only</h1>
          <p className="text-xs text-[#94A3B8]">
            Signed in as <span className="text-white font-medium">{user.email}</span>. Only the
            SaaS Platform Founder account can approve cafe subscriptions and edit billing plans.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Link
              href="/login"
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition"
            >
              Go to Sign In
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 rounded-xl bg-[#EF4444] hover:bg-[#DC2626] text-white text-xs font-semibold cursor-pointer transition"
            >
              Sign Out Immediately
            </button>
          </div>
        </div>
      </div>
    );
  }

  const pendingRequests = (data?.requests || []).filter((r) => r.status === "pending");
  const historyRequests = (data?.requests || []).filter((r) => r.status !== "pending");
  const cafes = data?.cafes || [];

  const navSections: SideNavSection[] = [
    {
      heading: "FOUNDER REVENUE",
      items: [
        {
          id: "approvals",
          label: "Approvals & Revenue",
          icon: BadgeCheck,
          active: section === "approvals",
          badge: pendingRequests.length > 0 ? pendingRequests.length : undefined,
          onClick: () => setSection("approvals"),
        },
        {
          id: "cafes",
          label: "All Onboarded Cafes",
          icon: Building2,
          active: section === "cafes",
          badge: cafes.length,
          onClick: () => setSection("cafes"),
        },
        {
          id: "billing",
          label: "Platform UPI & Plans",
          icon: Settings,
          active: section === "billing",
          onClick: () => setSection("billing"),
        },
      ],
    },
    {
      heading: "QUICK SWITCH",
      items: [
        {
          id: "my-owner",
          label: "My Owner Dashboard",
          icon: LayoutDashboard,
          href: "/owner",
        },
        {
          id: "home",
          label: "Platform Home",
          icon: Store,
          href: "/",
        },
      ],
    },
  ];

  return (
    <AppSideShell
      theme="dark"
      brandName="Smart Cafe SaaS"
      subtitle="FOUNDER REVENUE CONSOLE"
      brandHref="/platform-admin"
      sections={navSections}
      topRightSlot={
        <button
          type="button"
          onClick={() => user && loadOverview(user)}
          className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#94A3B8] hover:text-white flex items-center gap-1.5 cursor-pointer transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      }
      sidebarFooterSlot={
        <div className="space-y-2">
          <div className="px-2.5 py-2 rounded-xl bg-[#141821] border border-white/10">
            <p className="text-xs font-semibold text-[#F8FAFC] truncate">
              {user.displayName || "Platform Founder"}
            </p>
            <p className="text-[10px] text-[#94A3B8] truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full py-2 rounded-xl bg-[#141821] border border-white/10 text-xs font-semibold text-[#94A3B8] hover:text-white hover:bg-[#1C2230] flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      }
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {toast && (
          <div className="rounded-2xl bg-[#10B981]/15 border border-[#10B981]/40 px-4 py-3 text-sm text-[#6EE7B7] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#34D399]" />
            <span>{toast}</span>
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-[#EF4444]/15 border border-[#EF4444]/40 px-4 py-3 text-sm text-[#FCA5A5] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!data?.config.platform_upi_vpa && (
          <div className="rounded-2xl bg-[#EA580C]/15 border border-[#EA580C]/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CreditCard className="w-5 h-5 text-[#FB923C] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-[#F8FAFC]">
                  Configure Your Platform UPI VPA to Receive Subscription Money
                </p>
                <p className="text-xs text-[#94A3B8]">
                  New cafe owners cannot generate your payment QR until you save your own UPI ID
                  (e.g. yourname@paytm) in Platform UPI & Plans.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSection("billing")}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              Set UPI VPA Now
            </button>
          </div>
        )}

        {/* Revenue Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-[#141821] border border-white/10 p-4">
            <p className="mono-label text-[10px] text-[#94A3B8] flex items-center gap-1">
              <IndianRupee className="w-3.5 h-3.5 text-[#10B981]" />
              APPROVED REVENUE
            </p>
            <p className="text-2xl font-bold mt-1 text-[#F8FAFC]">
              ₹{(data?.summary.totalRevenueInr || 0).toLocaleString("en-IN")}
            </p>
            <p className="text-[11px] text-[#94A3B8] mt-0.5">
              {data?.summary.approvedSubscriptions || 0} paid subscriptions verified
            </p>
          </div>

          <div className="rounded-2xl bg-[#141821] border border-[#EA580C]/35 p-4">
            <p className="mono-label text-[10px] text-[#FB923C] flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              PENDING VERIFICATION
            </p>
            <p className="text-2xl font-bold mt-1 text-[#F8FAFC]">
              ₹{pendingRequests.reduce((s, r) => s + (r.amount || 0), 0).toLocaleString("en-IN")}
            </p>
            <p className="text-[11px] text-[#94A3B8] mt-0.5">
              {data?.summary.pendingRequests || 0} UTR submissions awaiting approval
            </p>
          </div>

          <div className="rounded-2xl bg-[#141821] border border-white/10 p-4">
            <p className="mono-label text-[10px] text-[#94A3B8] flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5 text-[#EA580C]" />
              ACTIVE CAFES
            </p>
            <p className="text-2xl font-bold mt-1 text-[#F8FAFC]">
              {data?.summary.activeCafes || 0}
            </p>
            <p className="text-[11px] text-[#94A3B8] mt-0.5">
              of {data?.summary.totalCafes || 0} onboarded tenants
            </p>
          </div>

          <div className="rounded-2xl bg-[#141821] border border-white/10 p-4">
            <p className="mono-label text-[10px] text-[#94A3B8] flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-[#D4A373]" />
              PLATFORM UPI VPA
            </p>
            <p className="text-sm font-bold mt-2 text-[#F8FAFC] truncate">
              {data?.config.platform_upi_vpa || "Not Configured Yet"}
            </p>
            <p className="text-[11px] text-[#94A3B8] mt-1">0% gateway fee · Direct settlement</p>
          </div>
        </div>

        {/* SECTION 1: APPROVALS */}
        {section === "approvals" && (
          <div className="space-y-6">
            <div className="rounded-3xl bg-[#141821] border border-white/10 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-[#F8FAFC]">
                    Pending Subscription Approvals
                  </h2>
                  <SectionInfoButton
                    title="Paid Onboarding Verification"
                    description="Verify the cafe owner's UPI UTR reference against your UPI app (Paytm / GPay / PhonePe), then click Approve & Activate Cafe to instantly provision their cafe, tables, menu categories, and Owner Dashboard access."
                  />
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#EA580C]/20 border border-[#EA580C]/30 text-[#FB923C] text-xs font-bold">
                  {pendingRequests.length} pending
                </span>
              </div>

              {pendingRequests.length === 0 ? (
                <div className="rounded-2xl bg-[#0B0D11] border border-white/10 p-8 text-center text-sm text-[#94A3B8]">
                  No pending subscription requests right now. New cafe owners who pay on{" "}
                  <span className="text-white font-semibold">/login</span> appear here in real
                  time.
                </div>
              ) : (
                <div className="space-y-3">
                  {pendingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-2xl bg-[#0B0D11] border border-white/10 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold text-[#F8FAFC]">
                            {req.cafe_name}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[#EA580C]/20 text-[#FB923C] text-[11px] font-bold">
                            {req.plan_name} · ₹{req.amount.toLocaleString("en-IN")}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-white/10 text-[#94A3B8] text-[11px] font-mono">
                            /{req.cafe_id}
                          </span>
                        </div>
                        <p className="text-xs text-[#94A3B8]">
                          Owner: <strong className="text-[#F8FAFC]">{req.owner_name}</strong> ·{" "}
                          {req.owner_email} · {req.owner_phone || "No phone"}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <span className="px-2.5 py-1 rounded-lg bg-[#10B981]/15 border border-[#10B981]/30 text-[#6EE7B7] font-mono">
                            UTR / Ref: <strong>{req.utr_number}</strong>
                          </span>
                          <span className="text-[#94A3B8]">
                            Cafe Merchant UPI: <strong className="text-[#F8FAFC]">{req.cafe_upi_vpa}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                        <input
                          type="text"
                          value={rejectNotes[req.id] || ""}
                          onChange={(e) =>
                            setRejectNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder="Optional note (if rejecting)"
                          className="px-3 py-2 rounded-xl bg-[#141821] border border-white/10 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                        />
                        <button
                          type="button"
                          disabled={actionBusyId === req.id}
                          onClick={() => handleRequestDecision(req.id, "approve")}
                          className="px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
                        >
                          {actionBusyId === req.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          Approve & Activate Cafe
                        </button>
                        <button
                          type="button"
                          disabled={actionBusyId === req.id}
                          onClick={() => handleRequestDecision(req.id, "reject")}
                          className="px-3 py-2.5 rounded-xl bg-[#EF4444]/20 hover:bg-[#EF4444]/30 border border-[#EF4444]/40 text-[#FCA5A5] text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 transition"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {historyRequests.length > 0 && (
              <div className="rounded-3xl bg-[#141821] border border-white/10 p-5 sm:p-6 space-y-3">
                <h3 className="text-sm font-bold text-[#D4A373] uppercase tracking-wider">
                  Recent Reviewed Requests
                </h3>
                <div className="space-y-2 max-h-72 overflow-y-auto custom-scrollbar pr-1">
                  {historyRequests.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-xl bg-[#0B0D11] border border-white/5 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-[#F8FAFC]">{req.cafe_name}</span>
                        <span className="text-[#94A3B8]">
                          {" "}
                          ({req.owner_email}) · {req.plan_name} ₹{req.amount} · UTR{" "}
                          {req.utr_number}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                          req.status === "approved"
                            ? "bg-[#10B981]/20 text-[#34D399]"
                            : "bg-[#EF4444]/20 text-[#FCA5A5]"
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SECTION 2: ONBOARDED CAFES & FREE TRIAL LICENSING */}
        {section === "cafes" && (
          <div className="space-y-5">
            {/* Grant Free Trial / Complimentary Subscription Form */}
            <form
              onSubmit={handleGrantFreeTrial}
              className="rounded-3xl bg-[#141821] border border-[#EA580C]/35 p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-[#EA580C]/20 border border-[#EA580C]/40 flex items-center justify-center text-[#FB923C]">
                    <Gift className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base sm:text-lg font-bold text-[#F8FAFC]">
                        Grant Free Trial / Complimentary Subscription
                      </h2>
                      <SectionInfoButton
                        title="Free Trial License Generator"
                        description="Give any user free access to run their own cafe with your chosen plan tier and validity period — ₹0 payment needed."
                        steps={[
                          "Pick a registered user from the dropdown or enter any new user's Gmail/Email.",
                          "Choose the Cafe Name, Plan Tier (Starter / Pro / Annual), and Free Time Period (3, 7, 14, 30, 90, 365 days or Custom Days).",
                          "Click Grant Free Trial — existing users get instant access, and new emails activate automatically on first Google/Email sign-in.",
                        ]}
                      />
                    </div>
                    <p className="text-xs text-[#94A3B8]">
                      Select any registered user or enter a new email, pick a free time period,
                      and provision their cafe instantly at ₹0.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#94A3B8] mb-1">
                    Quick-Pick Registered User (Optional)
                  </label>
                  <CustomSelect
                    ariaLabel="Pick existing user"
                    value={selectedUserUid}
                    onChange={(uidVal) => {
                      setSelectedUserUid(uidVal);
                      const picked = (data?.eligibleUsers || []).find(
                        (u) => u.uid === uidVal
                      );
                      if (picked) {
                        setTrialEmail(picked.email);
                        setTrialOwnerName(picked.name);
                      }
                    }}
                    options={[
                      { value: "", label: "Enter any user email manually" },
                      ...(data?.eligibleUsers || []).map((u) => ({
                        value: u.uid,
                        label: `${u.name} (${u.email})`,
                      })),
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#94A3B8] mb-1">
                    User Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={trialEmail}
                    onChange={(e) => {
                      setTrialEmail(e.target.value);
                      if (selectedUserUid) setSelectedUserUid("");
                    }}
                    placeholder="owner@gmail.com"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#94A3B8] mb-1">
                    Owner Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={trialOwnerName}
                    onChange={(e) => setTrialOwnerName(e.target.value)}
                    placeholder="e.g. Rahul Verma"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#94A3B8] mb-1">
                    Cafe Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={trialCafeName}
                    onChange={(e) => setTrialCafeName(e.target.value)}
                    placeholder="e.g. Aroma Coffee House"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#94A3B8] mb-1">
                    Plan Tier
                  </label>
                  <CustomSelect
                    ariaLabel="Trial Plan Tier"
                    value={trialPlan}
                    onChange={(val) => setTrialPlan(val as SubscriptionPlanId)}
                    options={[
                      { value: "starter", label: "Starter Plan" },
                      { value: "pro", label: "Pro Cafe Plan (Recommended)" },
                      { value: "annual", label: "Annual Enterprise" },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#94A3B8] mb-1">
                    Free Time Period *
                  </label>
                  <CustomSelect
                    ariaLabel="Free Trial Time Period"
                    value={trialPeriodChoice}
                    onChange={(val) => setTrialPeriodChoice(val)}
                    options={[
                      { value: "3", label: "3 Days Free Trial" },
                      { value: "7", label: "7 Days Free Trial" },
                      { value: "14", label: "14 Days Free Trial" },
                      { value: "30", label: "30 Days Free (1 Month)" },
                      { value: "90", label: "90 Days Free (3 Months)" },
                      { value: "180", label: "180 Days Free (6 Months)" },
                      { value: "365", label: "365 Days Free (1 Year)" },
                      { value: "custom", label: "Custom Days..." },
                    ]}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {trialPeriodChoice === "custom" ? (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#FB923C] mb-1">
                        Days (1–3650)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        required
                        value={trialCustomDays}
                        onChange={(e) => setTrialCustomDays(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0D11] border border-[#EA580C]/50 text-sm text-[#F8FAFC] font-mono focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#94A3B8] mb-1">
                        Cafe UPI (Opt.)
                      </label>
                      <input
                        type="text"
                        value={trialUpiVpa}
                        onChange={(e) => setTrialUpiVpa(e.target.value)}
                        placeholder="shop@paytm"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0D11] border border-white/10 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] font-semibold text-[#94A3B8] mb-1">
                      Default PIN
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{4,6}"
                      required
                      value={trialPin}
                      onChange={(e) => setTrialPin(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-[#F8FAFC] font-mono focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-[11px] text-[#94A3B8]">
                  Selected Trial:{" "}
                  <strong className="text-[#F8FAFC]">
                    {trialPeriodChoice === "custom" ? trialCustomDays || "14" : trialPeriodChoice}{" "}
                    Days
                  </strong>{" "}
                  on <strong className="text-[#FB923C] uppercase">{trialPlan}</strong> plan · Price{" "}
                  <strong className="text-[#34D399]">₹0 (FREE)</strong>
                </p>
                <button
                  type="submit"
                  disabled={grantingTrial}
                  className="min-h-[42px] px-5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer disabled:opacity-55 transition"
                >
                  {grantingTrial ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UserPlus className="w-4 h-4" />
                  )}
                  {grantingTrial
                    ? "Provisioning Free Trial..."
                    : "Grant Free Trial Subscription"}
                </button>
              </div>
            </form>

            {/* Onboarded Cafes & Licenses Directory */}
            <div className="rounded-3xl bg-[#141821] border border-white/10 p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-[#F8FAFC]">Onboarded Cafes &amp; Licenses</h2>
                <SectionInfoButton
                  title="Multi-Tenant Cafe Directory"
                  description="Manage active cafe tenants across the platform. Grant custom free time periods (7d, 14d, 30d, 90d, 1yr, or custom days), switch plan tier, or suspend/reactivate any cafe anytime."
                />
              </div>

              <div className="space-y-3">
                {cafes.map((c) => {
                  const expiresMs = c.subscription_expires_at
                    ? new Date(c.subscription_expires_at).getTime()
                    : null;
                  const isExpiredByTime = Boolean(expiresMs && nowMs && expiresMs < nowMs);
                  const statusLabel =
                    c.subscription_status === "suspended"
                      ? "suspended"
                      : c.subscription_status === "expired" || isExpiredByTime
                      ? "expired"
                      : "active";

                  const cafeOwner = (data?.cafeOwners || []).find(
                    (o) => o.cafe_id === c.id
                  );
                  const pendingInvite = (data?.pendingOwnerInvites || []).find(
                    (inv) => inv.cafe_id === c.id
                  );
                  const periodChoice = cafePeriodChoices[c.id] || "14";
                  const customDaysVal = cafeCustomDays[c.id] || "14";
                  const planChoice =
                    cafePlanChoices[c.id] || c.subscription_plan || "pro";
                  const resetNow = cafeResetFromNow[c.id] ?? false;

                  return (
                    <div
                      key={c.id}
                      className="rounded-2xl bg-[#0B0D11] border border-white/10 p-4 space-y-3"
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-[#F8FAFC] text-base">{c.name}</span>
                            <span className="text-[11px] font-mono text-[#94A3B8] px-2 py-0.5 rounded-md bg-white/5">
                              {c.id}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                statusLabel === "active"
                                  ? "bg-[#10B981]/20 text-[#34D399]"
                                  : statusLabel === "suspended"
                                  ? "bg-[#EF4444]/20 text-[#FCA5A5]"
                                  : "bg-[#F59E0B]/20 text-[#FBBF24]"
                              }`}
                            >
                              {statusLabel}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[#EA580C]/15 text-[#FB923C] text-[10px] font-bold uppercase">
                              {c.subscription_plan || "pro"}
                            </span>
                          </div>
                          <p className="text-xs text-[#94A3B8]">
                            Owner:{" "}
                            <strong className="text-[#F8FAFC]">
                              {cafeOwner
                                ? `${cafeOwner.name} (${cafeOwner.email})`
                                : pendingInvite
                                ? `${pendingInvite.name} (${pendingInvite.email} — Pending First Login)`
                                : c.contact_email || "Platform Owner"}
                            </strong>
                          </p>
                          <p className="text-xs text-[#94A3B8]">
                            Merchant UPI: <strong className="text-[#F8FAFC]">{c.upi_vpa || "—"}</strong>{" "}
                            · GST {c.gst_rate_pct}% ·{" "}
                            {c.subscription_expires_at
                              ? `Valid until ${new Date(c.subscription_expires_at).toLocaleDateString("en-IN")}`
                              : "Lifetime / Founder License"}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={actionBusyId === c.id}
                            onClick={() =>
                              handleUpdateCafe(c.id, {
                                subscription_status: "active",
                                extend_days: 30,
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#F8FAFC] flex items-center gap-1 cursor-pointer transition"
                          >
                            <CalendarPlus className="w-3.5 h-3.5 text-[#EA580C]" />
                            +30 Days
                          </button>
                          <button
                            type="button"
                            disabled={actionBusyId === c.id}
                            onClick={() =>
                              handleUpdateCafe(c.id, {
                                subscription_status: "active",
                                extend_days: 365,
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#F8FAFC] flex items-center gap-1 cursor-pointer transition"
                          >
                            <CalendarPlus className="w-3.5 h-3.5 text-[#10B981]" />
                            +1 Year
                          </button>
                          {statusLabel === "active" ? (
                            <button
                              type="button"
                              disabled={actionBusyId === c.id}
                              onClick={() =>
                                handleUpdateCafe(c.id, { subscription_status: "suspended" })
                              }
                              className="px-3 py-1.5 rounded-xl bg-[#EF4444]/15 hover:bg-[#EF4444]/25 border border-[#EF4444]/30 text-xs font-semibold text-[#FCA5A5] flex items-center gap-1 cursor-pointer transition"
                            >
                              <PauseCircle className="w-3.5 h-3.5" />
                              Suspend
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={actionBusyId === c.id}
                              onClick={() =>
                                handleUpdateCafe(c.id, { subscription_status: "active" })
                              }
                              className="px-3 py-1.5 rounded-xl bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/30 text-xs font-semibold text-[#6EE7B7] flex items-center gap-1 cursor-pointer transition"
                            >
                              <PlayCircle className="w-3.5 h-3.5" />
                              Activate
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Custom Free Trial / Time-Period Control Strip */}
                      <div className="pt-3 border-t border-white/10 flex flex-wrap items-center gap-2.5">
                        <span className="mono-label text-[10px] text-[#FB923C] flex items-center gap-1 shrink-0">
                          <Gift className="w-3.5 h-3.5" />
                          FREE PERIOD:
                        </span>
                        <div className="min-w-[140px]">
                          <CustomSelect
                            ariaLabel={`Plan for ${c.name}`}
                            value={planChoice}
                            onChange={(val) =>
                              setCafePlanChoices((prev) => ({
                                ...prev,
                                [c.id]: val as SubscriptionPlanId,
                              }))
                            }
                            options={[
                              { value: "starter", label: "Starter" },
                              { value: "pro", label: "Pro Plan" },
                              { value: "annual", label: "Annual" },
                            ]}
                          />
                        </div>
                        <div className="min-w-[175px]">
                          <CustomSelect
                            ariaLabel={`Free period for ${c.name}`}
                            value={periodChoice}
                            onChange={(val) =>
                              setCafePeriodChoices((prev) => ({ ...prev, [c.id]: val }))
                            }
                            options={[
                              { value: "7", label: "7 Days Free Trial" },
                              { value: "14", label: "14 Days Free Trial" },
                              { value: "30", label: "30 Days (1 Month)" },
                              { value: "90", label: "90 Days (3 Months)" },
                              { value: "180", label: "180 Days (6 Months)" },
                              { value: "365", label: "365 Days (1 Year)" },
                              { value: "custom", label: "Custom Days..." },
                            ]}
                          />
                        </div>
                        {periodChoice === "custom" && (
                          <input
                            type="number"
                            min={1}
                            max={3650}
                            value={customDaysVal}
                            onChange={(e) =>
                              setCafeCustomDays((prev) => ({
                                ...prev,
                                [c.id]: e.target.value,
                              }))
                            }
                            placeholder="Days"
                            className="w-24 min-h-[38px] px-3 rounded-xl bg-[#141821] border border-[#EA580C]/45 text-xs text-[#F8FAFC] font-mono focus:outline-none focus:border-[#EA580C]"
                          />
                        )}
                        <label className="flex items-center gap-1.5 text-[11px] text-[#94A3B8] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={resetNow}
                            onChange={(e) =>
                              setCafeResetFromNow((prev) => ({
                                ...prev,
                                [c.id]: e.target.checked,
                              }))
                            }
                            className="accent-[#EA580C]"
                          />
                          Start from today
                        </label>
                        <button
                          type="button"
                          disabled={actionBusyId === c.id}
                          onClick={() => {
                            const days =
                              periodChoice === "custom"
                                ? Math.max(1, Number(customDaysVal) || 14)
                                : Number(periodChoice) || 14;
                            void handleUpdateCafe(c.id, {
                              subscription_status: "active",
                              subscription_plan: planChoice,
                              extend_days: days,
                              reset_from_now: resetNow,
                            });
                          }}
                          className="min-h-[38px] px-3.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-55 transition"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Apply Free Period ✓
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* SECTION 3: PLATFORM UPI & PLANS */}
        {section === "billing" && (
          <form
            onSubmit={handleSaveConfig}
            className="rounded-3xl bg-[#141821] border border-white/10 p-5 sm:p-6 space-y-6"
          >
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-[#F8FAFC]">
                Platform UPI Receiving Account & Plan Pricing
              </h2>
              <SectionInfoButton
                title="Direct Zero-Fee UPI Revenue"
                description="Your personal or business UPI VPA is embedded in the subscription QR shown to every new cafe owner during New Cafe Setup. Subscription payments go 100% directly to your bank via UPI with 0% gateway fees."
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1.5">
                  Founder Platform UPI VPA *
                </label>
                <input
                  type="text"
                  required
                  value={upiVpa}
                  onChange={(e) => setUpiVpa(e.target.value)}
                  placeholder="e.g. arpitsingh@paytm or 98XXXXXXXX@ybl"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1.5">
                  UPI Payee Display Name
                </label>
                <input
                  type="text"
                  value={upiName}
                  onChange={(e) => setUpiName(e.target.value)}
                  placeholder="Arpit Singh Yadav"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1.5">
                  Platform Brand Name
                </label>
                <input
                  type="text"
                  value={platformName}
                  onChange={(e) => setPlatformName(e.target.value)}
                  placeholder="Smart Cafe SaaS"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1.5">
                  Founder WhatsApp (digits with country code)
                </label>
                <input
                  type="text"
                  value={supportWhatsapp}
                  onChange={(e) => setSupportWhatsapp(e.target.value)}
                  placeholder="9198XXXXXXXX"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-white/10">
              <h3 className="text-sm font-bold text-[#F8FAFC]">Subscription Plans</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {plansDraft.map((plan, idx) => (
                  <div
                    key={plan.id}
                    className="rounded-2xl bg-[#0B0D11] border border-white/10 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#F8FAFC] text-sm">{plan.name}</span>
                      <span className="mono-label text-[10px] text-[#EA580C] uppercase">
                        {plan.id}
                      </span>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] mb-1">
                        Price (₹ INR)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={plan.price_inr}
                        onChange={(e) => {
                          const nextVal = Math.max(1, Number(e.target.value) || 0);
                          setPlansDraft((prev) =>
                            prev.map((p, i) => (i === idx ? { ...p, price_inr: nextVal } : p))
                          );
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-[#141821] border border-white/10 text-sm text-[#F8FAFC] font-semibold focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">
                          Max Tables
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={plan.max_tables}
                          onChange={(e) => {
                            const nextVal = Math.max(1, Number(e.target.value) || 1);
                            setPlansDraft((prev) =>
                              prev.map((p, i) =>
                                i === idx ? { ...p, max_tables: nextVal } : p
                              )
                            );
                          }}
                          className="w-full px-3 py-1.5 rounded-xl bg-[#141821] border border-white/10 text-xs text-[#F8FAFC] focus:outline-none focus:border-[#EA580C]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">
                          Max Staff
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={plan.max_staff}
                          onChange={(e) => {
                            const nextVal = Math.max(1, Number(e.target.value) || 1);
                            setPlansDraft((prev) =>
                              prev.map((p, i) =>
                                i === idx ? { ...p, max_staff: nextVal } : p
                              )
                            );
                          }}
                          className="w-full px-3 py-1.5 rounded-xl bg-[#141821] border border-white/10 text-xs text-[#F8FAFC] focus:outline-none focus:border-[#EA580C]"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingConfig}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white font-semibold text-sm flex items-center gap-2 cursor-pointer disabled:opacity-50 transition"
              >
                {savingConfig ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                Save Platform Billing Config
              </button>
            </div>
          </form>
        )}
      </div>
    </AppSideShell>
  );
}
