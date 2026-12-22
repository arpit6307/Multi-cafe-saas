"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import { doc, onSnapshot } from "firebase/firestore";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Coffee,
  CreditCard,
  Home,
  KeyRound,
  LogIn,
  LogOut,
  MessageCircle,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserPlus,
} from "lucide-react";
import {
  completeGoogleRedirectIfAny,
  formatFirebaseAuthError,
  getAuthHeaders,
  getFirebaseAuth,
  getFirebaseDb,
  onAuthStateChanged,
  performInstantSignOut,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithGoogle,
  signOut,
  signUpWithEmail,
} from "@/lib/firebase-client";
import {
  getDefaultRouteForRole,
  resolvePostLoginRoute,
  type AppRole,
} from "@/lib/roles";
import { AppSideShell } from "@/components/ui/AppSideShell";
import { GoogleIcon } from "@/components/ui/GoogleIcon";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import {
  buildPlatformUpiUri,
  DEFAULT_PLATFORM_BILLING,
} from "@/lib/platform-billing";
import type {
  PlatformBillingConfig,
  SubscriptionPlanId,
  SubscriptionRequest,
} from "@/lib/types";

type PortalAuthTab = "signin" | "signup" | "owner_setup";

interface AuthResolution {
  role: AppRole;
  isPlatformAdmin?: boolean;
  cafeInitialized: boolean;
  cafeId?: string;
  cafeName?: string;
  pendingSubscription?: SubscriptionRequest | null;
  user: { uid: string; email: string; name: string };
}

export function UnifiedAuthPortal() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");

  const [tab, setTab] = useState<PortalAuthTab>("signin");
  const tabRef = useRef<PortalAuthTab>("signin");
  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

  const [checking, setChecking] = useState(true);
  const [redirecting, setRedirecting] = useState(false);
  const [resolved, setResolved] = useState<AuthResolution | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [cafeName, setCafeName] = useState("");
  const [upiVpa, setUpiVpa] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Paid SaaS Onboarding state (Option B)
  const [platformConfig, setPlatformConfig] = useState<PlatformBillingConfig>(
    DEFAULT_PLATFORM_BILLING
  );
  const [selectedPlanId, setSelectedPlanId] = useState<SubscriptionPlanId>("pro");
  const [setupStep, setSetupStep] = useState<1 | 2>(1);
  const [utrNumber, setUtrNumber] = useState("");
  const [platformQrDataUrl, setPlatformQrDataUrl] = useState("");
  const [pendingSubscription, setPendingSubscription] =
    useState<SubscriptionRequest | null>(null);
  const [waitNowMs, setWaitNowMs] = useState<number | null>(null);
  const [checkingApproval, setCheckingApproval] = useState(false);
  const [approvalCheckNote, setApprovalCheckNote] = useState("");
  const [justApproved, setJustApproved] = useState(false);

  useEffect(() => {
    fetch("/api/platform/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { config?: PlatformBillingConfig } | null) => {
        if (json?.config) {
          setPlatformConfig(json.config);
        }
      })
      .catch(() => {
        // fallback stays DEFAULT_PLATFORM_BILLING
      });
  }, []);

  const selectedPlan =
    platformConfig.plans.find((p) => p.id === selectedPlanId) ||
    platformConfig.plans[0];

  useEffect(() => {
    if (setupStep !== 2 || !platformConfig.platform_upi_vpa || !selectedPlan) {
      return;
    }
    let cancelled = false;
    const uri = buildPlatformUpiUri({
      vpa: platformConfig.platform_upi_vpa,
      payeeName: platformConfig.platform_upi_name || "Smart Cafe SaaS",
      amount: selectedPlan.price_inr,
      note: `CAFE-${(cafeName || "NEW").replace(/[^a-zA-Z0-9]/g, "").slice(0, 10).toUpperCase()}`,
    });
    QRCode.toDataURL(uri, {
      width: 240,
      margin: 2,
      color: { dark: "#0F172A", light: "#FFFFFF" },
    })
      .then((url) => {
        if (!cancelled) setPlatformQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPlatformQrDataUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [setupStep, platformConfig, selectedPlan, cafeName]);

  const resolveAndRedirect = useCallback(
    async (syncInput?: { name?: string; phone?: string }) => {
      try {
        const auth = getFirebaseAuth();
        const user = auth.currentUser;
        if (!user) {
          setResolved(null);
          setChecking(false);
          return;
        }
        if (user.isAnonymous) {
          await signOut(auth);
          setResolved(null);
          setChecking(false);
          return;
        }

        const headers = await getAuthHeaders();
        const res = await fetch("/api/auth/me", {
          method: syncInput ? "POST" : "GET",
          headers,
          body: syncInput ? JSON.stringify(syncInput) : undefined,
        });
        const rawText = await res.text();
        let data: {
          role?: string;
          isPlatformAdmin?: boolean;
          cafeInitialized?: boolean;
          cafeId?: string;
          cafeName?: string;
          pendingSubscription?: SubscriptionRequest | null;
          user?: { uid: string; email: string; name: string };
          disabled?: boolean;
          error?: string;
        } = {};
        try {
          data = rawText ? (JSON.parse(rawText) as typeof data) : {};
        } catch {
          setError(
            `Server returned an invalid response (HTTP ${res.status}). Please check Vercel env vars / logs.`
          );
          setResolved(null);
          setChecking(false);
          return;
        }
        if (!res.ok) {
          if (data.disabled) {
            setError(data.error || "Your account has been disabled.");
            await signOut(auth);
          } else if (data.error) {
            setError(data.error);
          }
          setResolved(null);
          setChecking(false);
          return;
        }

        const authInfo: AuthResolution = {
          role: (data.role as AppRole) || "customer",
          isPlatformAdmin: Boolean(data.isPlatformAdmin),
          cafeInitialized: Boolean(data.cafeInitialized),
          cafeId: data.cafeId,
          cafeName: data.cafeName,
          pendingSubscription: data.pendingSubscription ?? null,
          user: data.user ?? {
            uid: user.uid,
            email: user.email || "",
            name: user.displayName || user.email?.split("@")[0] || "Account",
          },
        };
        setResolved(authInfo);
        if (data.pendingSubscription) {
          setPendingSubscription(data.pendingSubscription as SubscriptionRequest);
        }
        setChecking(false);

        // Stay on Paid Onboarding / Waiting Screen if user is on owner_setup or has a pending cafe request
        const hasPendingCafe = data.pendingSubscription?.status === "pending";
        if (
          (tabRef.current === "owner_setup" || hasPendingCafe) &&
          authInfo.role === "customer"
        ) {
          if (hasPendingCafe && tabRef.current !== "owner_setup") {
            setTab("owner_setup");
          }
          if (!fullName.trim() && authInfo.user.name) {
            setFullName(authInfo.user.name);
          }
          return;
        }

        const target = resolvePostLoginRoute(authInfo.role, nextParam);
        setRedirecting(true);
        router.replace(target);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not verify account role.");
        setChecking(false);
      }
    },
    [fullName, nextParam, router]
  );

  useEffect(() => {
    const auth = getFirebaseAuth();
    completeGoogleRedirectIfAny().catch((err) => {
      setError(formatFirebaseAuthError(err));
    });
    const unsub = onAuthStateChanged(auth, () => {
      void resolveAndRedirect();
    });
    return () => unsub();
  }, [resolveAndRedirect]);

  async function handleGoogleAuth() {
    setError("");
    setNotice("");
    setSubmitting(true);
    try {
      await signInWithGoogle();
      await resolveAndRedirect();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEmailAuth(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSubmitting(true);
    try {
      const auth = getFirebaseAuth();
      if (tab === "signin") {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        await resolveAndRedirect();
      } else {
        const createdUser = await signUpWithEmail(email, password, fullName);
        await createdUser.getIdToken(true);
        await resolveAndRedirect({
          name: fullName.trim(),
          phone: phone.trim(),
        });
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  // Live 24-hour verification countdown + real-time Firestore auto-redirect when Founder approves
  const pendingReqId =
    pendingSubscription?.status === "pending" ? pendingSubscription.id : "";

  useEffect(() => {
    if (!pendingReqId) return;
    const initTimer = window.setTimeout(() => setWaitNowMs(Date.now()), 0);
    const clock = window.setInterval(() => setWaitNowMs(Date.now()), 1000);

    const db = getFirebaseDb();
    const unsubReq = onSnapshot(
      doc(db, "subscription_requests", pendingReqId),
      (snap) => {
        if (!snap.exists()) return;
        const nextReq = {
          id: snap.id,
          ...(snap.data() as Omit<SubscriptionRequest, "id">),
        };
        setPendingSubscription(nextReq);
        if (nextReq.status === "approved") {
          setJustApproved(true);
          window.setTimeout(() => {
            void resolveAndRedirect();
          }, 900);
        }
      },
      () => {}
    );

    const poll = window.setInterval(() => {
      void resolveAndRedirect();
    }, 8000);

    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(clock);
      window.clearInterval(poll);
      unsubReq();
    };
  }, [pendingReqId, resolveAndRedirect]);

  async function handleManualApprovalRefresh() {
    setCheckingApproval(true);
    setApprovalCheckNote("");
    try {
      await resolveAndRedirect();
      setApprovalCheckNote(
        `Checked at ${new Date().toLocaleTimeString()} — verification in progress (within 24 hrs).`
      );
    } finally {
      setCheckingApproval(false);
    }
  }

  async function handleForgotPassword() {
    setError("");
    setNotice("");
    if (!email.trim()) {
      setError("Enter your email address above first.");
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), email.trim());
      setNotice("Password reset link sent to your email.");
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleProceedToSetupPayment(useGoogle: boolean) {
    setError("");
    setNotice("");
    if (!fullName.trim()) {
      setError("Owner name is required.");
      return;
    }
    if (!/^\d{4,6}$/.test(pin.trim())) {
      setError("Confirmation PIN must be 4–6 digits.");
      return;
    }
    if (!cafeName.trim() || !upiVpa.trim()) {
      setError("Cafe Name and your Cafe Merchant UPI ID (VPA) are required.");
      return;
    }

    setSubmitting(true);
    try {
      const auth = getFirebaseAuth();
      let user = auth.currentUser;
      if (!user || user.isAnonymous) {
        if (useGoogle) {
          user = await signInWithGoogle();
          if (!user) return;
        } else {
          try {
            user = await signUpWithEmail(email, password, fullName);
          } catch (createErr: unknown) {
            const code = (createErr as { code?: string })?.code ?? "";
            if (code === "auth/email-already-in-use") {
              const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
              user = cred.user;
            } else {
              throw createErr;
            }
          }
        }
        await resolveAndRedirect();
      }
      setSetupStep(2);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitSubscriptionPayment(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    const cleanUtr = utrNumber.trim();
    if (cleanUtr.length < 6) {
      setError("Enter a valid 6+ character UPI UTR / Transaction Reference Number.");
      return;
    }

    setSubmitting(true);
    try {
      const auth = getFirebaseAuth();
      const user = auth.currentUser;
      if (!user || user.isAnonymous) {
        throw new Error("Please authenticate first on Step 1.");
      }
      const idToken = await user.getIdToken();
      const res = await fetch("/api/platform/subscribe", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          plan_id: selectedPlanId,
          cafe_name: cafeName.trim(),
          owner_name: fullName.trim(),
          owner_phone: phone.trim(),
          cafe_upi_vpa: upiVpa.trim(),
          pin: pin.trim(),
          utr_number: cleanUtr,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        request?: SubscriptionRequest;
        message?: string;
      };
      if (!res.ok || !json.request) {
        throw new Error(json.error || "Failed to submit subscription payment");
      }
      setPendingSubscription(json.request);
      setNotice(
        json.message ||
          "Subscription payment submitted! Your cafe activates once the Platform Founder approves it."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit payment");
    } finally {
      setSubmitting(false);
    }
  }

  if (checking || redirecting) {
    return (
      <div className="min-h-dvh dark-surface flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-2xl bg-[#141821] border border-white/10 p-6 text-center space-y-3 shadow-2xl">
          <Coffee className="w-8 h-8 text-[#EA580C] animate-pulse mx-auto" strokeWidth={1.75} />
          <p className="text-base font-semibold text-white">
            {redirecting && resolved
              ? `Signed in as ${resolved.user.name} (${resolved.role.toUpperCase()})`
              : "Checking your session..."}
          </p>
          {redirecting && resolved && (
            <p className="text-xs text-[#94A3B8]">
              Redirecting to {resolvePostLoginRoute(resolved.role, nextParam)}...
            </p>
          )}
        </div>
      </div>
    );
  }

  if (
    resolved &&
    !(
      resolved.role === "customer" &&
      (tab === "owner_setup" || pendingSubscription?.status === "pending")
    )
  ) {
    const dest = getDefaultRouteForRole(resolved.role);
    return (
      <div className="min-h-dvh dark-surface flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#141821] border border-white/10 p-6 space-y-4 text-center shadow-2xl">
          <ShieldCheck className="w-9 h-9 text-[#10B981] mx-auto" strokeWidth={1.75} />
          <h1 className="text-xl font-bold text-white">Already Signed In</h1>
          <p className="text-sm text-[#94A3B8]">
            {resolved.user.name} ({resolved.role.toUpperCase()})
            {resolved.cafeName ? ` · ${resolved.cafeName}` : ""}
          </p>
          <div className="flex flex-wrap gap-2.5 justify-center">
            <Link
              href={dest}
              className="min-h-[44px] px-5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-sm font-semibold flex items-center"
            >
              Open {resolved.role.toUpperCase()} Portal
            </Link>
            {resolved.isPlatformAdmin && (
              <Link
                href="/platform-admin"
                className="min-h-[44px] px-4 rounded-full bg-[#10B981] text-white text-sm font-semibold flex items-center gap-1.5"
              >
                <BadgeCheck className="w-4 h-4" />
                Founder Revenue Console
              </Link>
            )}
            <button
              type="button"
              onClick={() => void performInstantSignOut("/login")}
              className="min-h-[44px] px-4 rounded-full bg-[#0B0D11] border border-white/15 text-xs font-semibold text-[#CBD5E1] flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.75} />
              Sign Out / Switch
            </button>
          </div>
          {resolved.role === "customer" && (
            <button
              type="button"
              onClick={() => {
                setTab("owner_setup");
                setSetupStep(1);
              }}
              className="text-xs text-[#FB923C] hover:underline cursor-pointer"
            >
              Launch your own Cafe on this platform → New Cafe Setup
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <AppSideShell
      theme="dark"
      brandName="Smart Cafe"
      subtitle="ACCOUNT PORTAL"
      brandHref="/"
      showFooter
      sections={[
        {
          heading: "Navigation",
          items: [
            { id: "home", label: "Home", icon: Home, href: "/" },
            { id: "customer", label: "Order Menu & Tables", icon: Smartphone, href: "/customer" },
          ],
        },
        {
          heading: "Account",
          items: [
            {
              id: "signin",
              label: "Sign In",
              icon: LogIn,
              active: tab === "signin",
              onClick: () => {
                setTab("signin");
                setError("");
              },
            },
            {
              id: "signup",
              label: "Create Account",
              icon: UserPlus,
              active: tab === "signup",
              onClick: () => {
                setTab("signup");
                setError("");
              },
            },
            {
              id: "owner_setup",
              label: "New Cafe Setup",
              icon: KeyRound,
              accent: true,
              active: tab === "owner_setup",
              onClick: () => {
                setTab("owner_setup");
                setError("");
              },
            },
          ],
        },
      ]}
    >
      <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6">
        <div
          className={`w-full rounded-3xl bg-[#141821]/95 backdrop-blur-xl border border-white/10 p-6 sm:p-8 space-y-5 shadow-2xl shadow-black/40 ${
            tab === "owner_setup" ? "max-w-xl" : "max-w-md"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#EA580C] to-[#F97316] flex items-center justify-center text-white shadow-md shadow-[#EA580C]/25">
                <Coffee className="w-5 h-5" strokeWidth={1.75} />
              </div>
              <div>
                <p className="mono-label text-[#D4A373]">CAFE ACCOUNT</p>
                <h1 className="text-xl font-bold text-[#F8FAFC] tracking-tight">
                  {tab === "signup"
                    ? "Create Customer Account"
                    : tab === "owner_setup"
                    ? "Setup Your Cafe"
                    : "Sign In to Continue"}
                </h1>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <SectionInfoButton
                title="Sign In & Registration"
                description="Sign in with Google or Email to place orders, track loyalty points, or manage cafe operations."
                steps={[
                  "Customers can sign in with Google or create a new account in seconds.",
                  "Staff and Owner accounts automatically open their assigned workspace after login.",
                  "Setting up a brand-new cafe? Use New Cafe Setup to create the Owner account.",
                ]}
                theme="dark"
              />
            </div>
          </div>

        <p className="text-xs text-[#94A3B8] leading-relaxed">
          Sign in or register to order at any table, earn loyalty rewards, and track live preparation status.
        </p>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0B0D11] border border-white/[0.08]">
          {(
            [
              { id: "signin", label: "Sign In" },
              { id: "signup", label: "Create Account" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError("");
                setNotice("");
              }}
              className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === item.id
                  ? "bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white shadow-sm"
                  : "text-[#94A3B8] hover:text-white"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-3 text-xs text-red-200"
          >
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-[#10B981]/40 bg-[#10B981]/10 px-4 py-3 text-xs text-emerald-200">
            {notice}
          </div>
        )}

        {tab !== "owner_setup" ? (
          <div className="space-y-4">
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleAuth}
              className="w-full min-h-[48px] rounded-full bg-white hover:bg-[#F8F7F4] text-[#0F172A] font-semibold text-sm flex items-center justify-center gap-2.5 transition cursor-pointer disabled:opacity-60 shadow-sm"
            >
              <GoogleIcon className="w-5 h-5" />
              <span>Continue with Google</span>
            </button>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-white/10 w-full" />
              <span className="px-3 bg-[#141821] mono-label text-[#94A3B8] shrink-0">
                OR EMAIL
              </span>
              <div className="border-t border-white/10 w-full" />
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-3.5">
              {tab === "signup" && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Your full name"
                      autoComplete="name"
                      className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                      WhatsApp / Phone Number (Optional)
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      autoComplete="tel"
                      className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#CBD5E1]">Password</label>
                  {tab === "signin" && (
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      className="text-xs text-[#FB923C] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete={tab === "signin" ? "current-password" : "new-password"}
                  className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] disabled:opacity-60 text-white font-semibold text-base flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-[#EA580C]/20"
              >
                {tab === "signin" ? (
                  <>
                    <KeyRound className="w-4 h-4" strokeWidth={1.75} />
                    {submitting ? "Signing in..." : "Sign In"}
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" strokeWidth={1.75} />
                    {submitting ? "Creating account..." : "Create Customer Account"}
                  </>
                )}
              </button>
            </form>
          </div>
        ) : justApproved ? (
          <div className="rounded-3xl bg-[#0B0D11] border border-[#10B981]/45 p-7 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-[#10B981]/20 border border-[#10B981]/50 flex items-center justify-center mx-auto animate-bounce">
              <Rocket className="w-8 h-8 text-[#10B981]" />
            </div>
            <p className="mono-label text-[11px] text-[#34D399]">VERIFIED &amp; ACTIVATED</p>
            <h2 className="text-xl font-bold text-white">
              Welcome, {pendingSubscription?.cafe_name || "Cafe Owner"}!
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Founder approved your subscription. Launching your Owner Dashboard right now...
            </p>
          </div>
        ) : pendingSubscription && pendingSubscription.status === "pending" ? (
          (() => {
            const submittedMs = new Date(pendingSubscription.created_at).getTime();
            const deadlineMs = Number.isNaN(submittedMs)
              ? null
              : submittedMs + 24 * 60 * 60 * 1000;
            const remainingSec =
              deadlineMs && waitNowMs
                ? Math.max(0, Math.floor((deadlineMs - waitNowMs) / 1000))
                : 24 * 3600;
            const hrs = String(Math.floor(remainingSec / 3600)).padStart(2, "0");
            const mins = String(Math.floor((remainingSec % 3600) / 60)).padStart(2, "0");
            const secs = String(remainingSec % 60).padStart(2, "0");
            const elapsedPct =
              deadlineMs && waitNowMs
                ? Math.min(
                    94,
                    Math.max(
                      18,
                      Math.round(((waitNowMs - submittedMs) / (24 * 3600 * 1000)) * 100) + 18
                    )
                  )
                : 24;
            const waDigits = (platformConfig.support_whatsapp || "918887547804").replace(
              /\D/g,
              ""
            );
            const waLink = `https://wa.me/${waDigits}?text=${encodeURIComponent(
              `Hi Founder! I submitted payment for "${pendingSubscription.cafe_name}" (${pendingSubscription.plan_name}, ₹${pendingSubscription.amount}, UTR: ${pendingSubscription.utr_number}). Please approve my cafe.`
            )}`;

            return (
              <div className="space-y-4">
                <div className="rounded-3xl bg-[#0B0D11] border border-[#EA580C]/35 p-5 sm:p-6 space-y-5 relative overflow-hidden">
                  {/* Animated Orbit Verification Emblem */}
                  <div className="flex flex-col items-center text-center space-y-3 pt-1">
                    <div className="relative w-20 h-20 flex items-center justify-center">
                      <span className="absolute inset-0 rounded-full border-2 border-dashed border-[#EA580C]/60 animate-[spin_9s_linear_infinite]" />
                      <span className="absolute inset-2 rounded-full bg-[#EA580C]/15 animate-ping" />
                      <div className="relative w-14 h-14 rounded-full bg-gradient-to-br from-[#EA580C] to-[#F97316] text-white flex items-center justify-center shadow-lg shadow-[#EA580C]/30">
                        <Clock className="w-7 h-7 animate-pulse" strokeWidth={1.9} />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EA580C]/15 border border-[#EA580C]/30 text-[11px] font-bold uppercase tracking-wider text-[#FB923C]">
                        <span className="w-2 h-2 rounded-full bg-[#EA580C] animate-live-dot" />
                        Verifying Payment · Within 24 Hours
                      </span>
                      <h2 className="text-xl font-bold text-white pt-1">
                        {pendingSubscription.cafe_name}
                      </h2>
                      <p className="text-xs text-[#94A3B8]">
                        Keep this page open or refresh anytime — you&apos;ll be{" "}
                        <strong className="text-white">automatically redirected</strong> to your
                        Owner Dashboard the moment Founder approves.
                      </p>
                    </div>
                  </div>

                  {/* Live 24-Hour Countdown Strip */}
                  <div className="rounded-2xl bg-[#141821] border border-white/10 p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#94A3B8] font-medium">
                        Max Verification Window (24 Hours)
                      </span>
                      <span className="font-mono text-sm font-bold text-[#FB923C] tabular-nums">
                        {hrs}:{mins}:{secs}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#0B0D11] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#EA580C] via-[#F59E0B] to-[#10B981] transition-all duration-700 animate-pulse"
                        style={{ width: `${elapsedPct}%` }}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1 text-[10px] font-semibold">
                      <div className="text-[#34D399] flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        UTR Submitted
                      </div>
                      <div className="text-[#FB923C] text-center animate-pulse">
                        ● Verifying (&lt;24h)
                      </div>
                      <div className="text-[#94A3B8] text-right">Dashboard Live</div>
                    </div>
                  </div>

                  {/* Receipt Summary */}
                  <div className="rounded-2xl bg-[#141821]/80 border border-white/[0.08] p-3.5 text-xs space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#94A3B8]">Plan &amp; Amount</span>
                      <span className="font-bold text-white">
                        {pendingSubscription.plan_name} · ₹
                        {pendingSubscription.amount.toLocaleString("en-IN")}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#94A3B8]">Submitted UTR / Ref</span>
                      <span className="font-mono font-bold text-[#34D399]">
                        {pendingSubscription.utr_number}
                      </span>
                    </div>
                  </div>

                  {approvalCheckNote && (
                    <p className="text-[11px] text-center text-[#CBD5E1] bg-[#141821] rounded-xl px-3 py-2 border border-white/[0.06]">
                      {approvalCheckNote}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={checkingApproval}
                    onClick={() => void handleManualApprovalRefresh()}
                    className="flex-1 min-h-[46px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-[#EA580C]/25"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${checkingApproval ? "animate-spin" : ""}`}
                    />
                    {checkingApproval ? "Checking Status..." : "Refresh Approval Status"}
                  </button>
                  <a
                    href={waLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[46px] px-4 rounded-full bg-[#10B981]/15 border border-[#10B981]/40 text-[#34D399] text-xs font-semibold flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Ping Founder
                  </a>
                  <button
                    type="button"
                    onClick={() => void performInstantSignOut("/login")}
                    className="min-h-[46px] px-4 rounded-full bg-[#0B0D11] border border-white/15 text-xs font-semibold text-[#CBD5E1] flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              </div>
            );
          })()
        ) : (
          <div className="space-y-4">
            {/* 2-Step Paid Onboarding Header */}
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0B0D11] border border-white/10 px-3.5 py-2.5 text-xs">
              <span
                className={`font-semibold flex items-center gap-1.5 ${
                  setupStep === 1 ? "text-[#FB923C]" : "text-[#10B981]"
                }`}
              >
                {setupStep === 2 ? <CheckCircle2 className="w-3.5 h-3.5" /> : "1."} Plan & Cafe
                Details
              </span>
              <span className="text-[#64748B]">→</span>
              <span
                className={`font-semibold flex items-center gap-1.5 ${
                  setupStep === 2 ? "text-[#FB923C]" : "text-[#94A3B8]"
                }`}
              >
                2. Platform Subscription Pay
              </span>
            </div>

            {pendingSubscription && pendingSubscription.status === "rejected" && (
              <div className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/40 p-3 text-xs text-red-200">
                Previous subscription request was rejected
                {pendingSubscription.rejection_reason
                  ? `: ${pendingSubscription.rejection_reason}`
                  : "."}{" "}
                Please submit a verified UPI payment below.
              </div>
            )}

            {setupStep === 1 ? (
              <div className="space-y-4">
                {/* Plan Picker */}
                <div className="space-y-2">
                  <p className="mono-label text-[10px] text-[#D4A373]">
                    CHOOSE SUBSCRIPTION PLAN
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {platformConfig.plans.map((plan) => {
                      const active = selectedPlanId === plan.id;
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          onClick={() => setSelectedPlanId(plan.id)}
                          className={`text-left rounded-2xl p-3 border transition cursor-pointer ${
                            active
                              ? "bg-[#EA580C]/15 border-[#EA580C] ring-1 ring-[#EA580C]"
                              : "bg-[#0B0D11] border-white/10 hover:border-white/25"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold text-white">
                              {plan.name}
                            </span>
                            {plan.popular && (
                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#EA580C] text-white">
                                Popular
                              </span>
                            )}
                          </div>
                          <p className="text-lg font-extrabold text-white mt-1 tabular-nums">
                            ₹{plan.price_inr.toLocaleString("en-IN")}
                          </p>
                          <p className="text-[10px] text-[#94A3B8]">
                            {plan.duration_days} days · up to {plan.max_tables} tables
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Owner & Cafe Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Owner Name *"
                    className="min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                  />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Owner WhatsApp / Phone"
                    className="min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={cafeName}
                    onChange={(e) => setCafeName(e.target.value)}
                    placeholder="Your Cafe / Restaurant Name *"
                    className="min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="4–6 digit Staff PIN *"
                    className="min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm font-mono text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                  />
                </div>

                <input
                  type="text"
                  required
                  value={upiVpa}
                  onChange={(e) => setUpiVpa(e.target.value)}
                  placeholder="Your Cafe's Merchant UPI ID (for guest food payments) *"
                  className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3 text-sm font-mono text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                />

                {resolved ? (
                  <div className="space-y-3 pt-1">
                    <div className="rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 px-3 py-2 text-xs text-emerald-200 flex items-center justify-between gap-2">
                      <span>Signed in as {resolved.user.email}</span>
                      <button
                        type="button"
                        onClick={() => void performInstantSignOut("/login")}
                        className="underline text-white cursor-pointer"
                      >
                        Switch account
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleProceedToSetupPayment(false)}
                      className="w-full min-h-[46px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>
                        Continue to Payment (₹{selectedPlan?.price_inr.toLocaleString("en-IN")})
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleProceedToSetupPayment(true)}
                      className="w-full min-h-[46px] rounded-full bg-white hover:bg-[#F8F7F4] text-[#0F172A] font-semibold text-sm flex items-center justify-center gap-2.5 transition cursor-pointer disabled:opacity-60"
                    >
                      <GoogleIcon className="w-5 h-5" />
                      <span>Continue with Google → Payment</span>
                    </button>

                    <div className="relative flex items-center justify-center">
                      <div className="border-t border-white/10 w-full" />
                      <span className="px-3 bg-[#141821] mono-label text-[#94A3B8] shrink-0">
                        OR EMAIL + PASSWORD
                      </span>
                      <div className="border-t border-white/10 w-full" />
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleProceedToSetupPayment(false);
                      }}
                      className="space-y-3"
                    >
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@yourcafe.com"
                        className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                      />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Password (min 6 chars)"
                        className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                      />
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full min-h-[48px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] disabled:opacity-60 text-white font-semibold text-base flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <CreditCard className="w-4 h-4" strokeWidth={1.75} />
                        {submitting
                          ? "Continuing..."
                          : `Continue to Payment (₹${selectedPlan?.price_inr.toLocaleString("en-IN")})`}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            ) : (
              /* Step 2: Platform UPI QR + UTR Submission */
              <form onSubmit={handleSubmitSubscriptionPayment} className="space-y-4">
                <div className="rounded-2xl bg-[#0B0D11] border border-white/10 p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#94A3B8]">
                      Setting up <strong className="text-white">{cafeName}</strong>
                    </span>
                    <span className="font-bold text-[#FB923C]">
                      {selectedPlan?.name} · ₹{selectedPlan?.price_inr.toLocaleString("en-IN")}
                    </span>
                  </div>

                  {!platformConfig.platform_upi_vpa ? (
                    <div className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/40 p-3 text-xs text-red-200">
                      The Platform Founder has not set the receiving Platform UPI VPA yet in{" "}
                      <code>/platform-admin</code>. Please ask the Founder to configure Platform UPI
                      or check back shortly.
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
                      {platformQrDataUrl && (
                        <Image
                          src={platformQrDataUrl}
                          alt="Platform Subscription UPI QR"
                          width={160}
                          height={160}
                          unoptimized
                          className="w-40 h-40 rounded-2xl border border-white/15 bg-white p-2 shrink-0"
                        />
                      )}
                      <div className="space-y-2 text-xs text-center sm:text-left">
                        <p className="text-[#CBD5E1] font-medium">
                          Scan this QR or tap Pay via UPI App to send{" "}
                          <strong className="text-white">
                            ₹{selectedPlan?.price_inr.toLocaleString("en-IN")}
                          </strong>{" "}
                          to Platform Founder:
                        </p>
                        <p className="font-mono text-[#FB923C] font-semibold break-all">
                          {platformConfig.platform_upi_vpa}
                        </p>
                        <a
                          href={buildPlatformUpiUri({
                            vpa: platformConfig.platform_upi_vpa,
                            payeeName: platformConfig.platform_upi_name || "Smart Cafe SaaS",
                            amount: selectedPlan?.price_inr || 1999,
                            note: `CAFE-${(cafeName || "NEW").replace(/[^a-zA-Z0-9]/g, "").slice(0, 10).toUpperCase()}`,
                          })}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#0F172A] font-bold text-xs"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#EA580C]" />
                          Open UPI App to Pay ₹{selectedPlan?.price_inr.toLocaleString("en-IN")}
                        </a>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#CBD5E1] mb-1.5">
                    12-Digit UPI UTR / Transaction Reference Number *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value)}
                    placeholder="Enter UTR / Ref No after paying (e.g. 435612987654)"
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0D11] border border-white/15 px-3.5 text-sm font-mono text-white placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                  />
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSetupStep(1)}
                    className="min-h-[46px] px-4 rounded-full bg-[#0B0D11] border border-white/15 text-xs font-semibold text-[#CBD5E1] flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || !platformConfig.platform_upi_vpa}
                    className="flex-1 min-h-[46px] rounded-full bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <BadgeCheck className="w-4 h-4" />
                    {submitting
                      ? "Submitting Payment..."
                      : "Submit Payment & Activate Cafe"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
        </div>
      </div>
    </AppSideShell>
  );
}
