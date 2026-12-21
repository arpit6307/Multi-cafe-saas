"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Coffee, LogOut, ShieldCheck } from "lucide-react";
import {
  getAuthHeaders,
  getFirebaseAuth,
  onAuthStateChanged,
  performInstantSignOut,
  signOut,
} from "@/lib/firebase-client";
import { getDefaultRouteForRole, type AppRole } from "@/lib/roles";
import type { StaffRole } from "@/lib/types";

export interface AuthenticatedStaff {
  uid: string;
  cafe_id?: string;
  isPlatformAdmin?: boolean;
  name: string;
  email: string;
  role: StaffRole;
  is_active: boolean;
  created_at?: string;
}

interface StaffAuthGateProps {
  portalTitle: string;
  allowedRoles: StaffRole[];
  children: (
    staff: AuthenticatedStaff,
    signOutFn: () => Promise<void>
  ) => React.ReactNode;
}

export function StaffAuthGate({
  portalTitle,
  allowedRoles,
  children,
}: StaffAuthGateProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [loading, setLoading] = useState(true);
  const [resolvedRole, setResolvedRole] = useState<AppRole | null>(null);
  const [staff, setStaff] = useState<AuthenticatedStaff | null>(null);

  const refreshProfile = useCallback(async () => {
    try {
      const auth = getFirebaseAuth();
      const user = auth.currentUser;
      if (!user || user.isAnonymous) {
        if (user?.isAnonymous) {
          await signOut(auth);
        }
        setStaff(null);
        setResolvedRole(null);
        setLoading(false);
        router.replace(`/login?next=${encodeURIComponent(pathname || "/")}`);
        return;
      }

      const headers = await getAuthHeaders();
      const res = await fetch("/api/auth/me", { headers });
      const data = await res.json();
      if (res.ok && data.staff) {
        setStaff({
          ...data.staff,
          isPlatformAdmin: Boolean(data.isPlatformAdmin),
        });
        setResolvedRole(data.role);
      } else {
        setStaff(null);
        setResolvedRole((data.role as AppRole) || "customer");
      }
    } catch {
      setStaff(null);
      setResolvedRole(null);
    } finally {
      setLoading(false);
    }
  }, [pathname, router]);

  useEffect(() => {
    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, () => {
      void refreshProfile();
    });
    return () => unsub();
  }, [refreshProfile]);

  async function handleSignOut() {
    setStaff(null);
    setResolvedRole(null);
    await performInstantSignOut("/login");
  }

  if (loading) {
    return (
      <div className="min-h-dvh dark-surface flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-[#94A3B8]">
          <Coffee className="w-6 h-6 text-[#EA580C] animate-pulse" strokeWidth={1.75} />
          <span className="text-base font-medium">Verifying {portalTitle} access...</span>
        </div>
      </div>
    );
  }

  if (!staff) {
    const homeHref = resolvedRole ? getDefaultRouteForRole(resolvedRole) : "/login";
    return (
      <div className="min-h-dvh dark-surface flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#141821] border border-white/10 p-6 text-center space-y-4 shadow-2xl">
          <ShieldCheck className="w-10 h-10 text-[#EA580C] mx-auto" strokeWidth={1.75} />
          <h2 className="text-lg font-bold text-white">{portalTitle} — Staff Access Required</h2>
          <p className="text-sm text-[#94A3B8]">
            {resolvedRole === "customer"
              ? "You are currently signed in as a Customer. Only authorized cafe staff can open this portal."
              : "Please sign in to your account to continue."}
          </p>
          <div className="flex flex-wrap gap-3 justify-center">
            <Link
              href={homeHref}
              className="min-h-[44px] px-5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-sm font-semibold flex items-center"
            >
              {resolvedRole ? "Go to My Portal" : "Go to Login"}
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[44px] px-4 rounded-full bg-[#0B0D11] border border-white/15 text-xs font-semibold text-[#CBD5E1] flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.75} />
              Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!staff.is_active || !allowedRoles.includes(staff.role)) {
    const ownPortal = getDefaultRouteForRole(resolvedRole || "customer");
    return (
      <div className="min-h-dvh dark-surface flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#141821] border border-[#EF4444]/40 p-6 text-center space-y-4 shadow-2xl">
          <ShieldCheck className="w-10 h-10 text-[#EF4444] mx-auto" strokeWidth={1.75} />
          <h2 className="text-lg font-bold text-white">Access Restricted</h2>
          <p className="text-sm text-[#94A3B8]">
            Signed in as <strong>{staff.name}</strong> ({staff.role}). This portal
            requires role: {allowedRoles.join(" / ")}.
          </p>
          <div className="flex gap-3 justify-center">
            <Link
              href={ownPortal}
              className="min-h-[44px] px-5 rounded-full border border-white/15 flex items-center text-sm text-white"
            >
              Go to My Portal
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[44px] px-5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.75} />
              Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children(staff, handleSignOut)}</>;
}
