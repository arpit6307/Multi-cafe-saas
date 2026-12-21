"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Flame,
  Home,
  LayoutDashboard,
  LogIn,
  LogOut,
  QrCode,
  Smartphone,
  Tablet,
} from "lucide-react";
import {
  getAuthHeaders,
  getFirebaseAuth,
  onAuthStateChanged,
  performInstantSignOut,
} from "@/lib/firebase-client";
import { getDefaultRouteForRole, type AppRole } from "@/lib/roles";
import { AppSideShell, SideNavSection } from "@/components/ui/AppSideShell";

interface HomeShellProps {
  children: React.ReactNode;
}

export function HomeShell({ children }: HomeShellProps) {
  const [signedIn, setSignedIn] = useState(false);
  const [userName, setUserName] = useState("");
  const [userRole, setUserRole] = useState<AppRole | null>(null);

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(getFirebaseAuth(), async (u) => {
      const valid = Boolean(u && !u.isAnonymous);
      if (!active) return;
      setSignedIn(valid);
      if (!valid) {
        setUserName("");
        setUserRole(null);
        return;
      }
      setUserName(u?.displayName || u?.email?.split("@")[0] || "Account");
      try {
        const headers = await getAuthHeaders();
        const res = await fetch("/api/auth/me", { headers });
        if (res.ok && active) {
          const data = (await res.json()) as {
            role?: AppRole;
            isPlatformAdmin?: boolean;
            user?: { name?: string };
          };
          if (data.user?.name) setUserName(data.user.name);
          setUserRole(
            data.isPlatformAdmin ? "owner" : (data.role as AppRole) || "customer"
          );
        }
      } catch {
        // fallback stays customer
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const portalHref = userRole ? getDefaultRouteForRole(userRole) : "/customer";

  const sections: SideNavSection[] = [
    {
      heading: "Platform",
      items: [
        {
          id: "home",
          label: "Overview",
          icon: Home,
          href: "/",
          active: true,
        },
        {
          id: "customer",
          label: "Scan QR & Order",
          icon: Smartphone,
          href: "/customer",
        },
        ...(!signedIn
          ? [
              {
                id: "login",
                label: "Sign In / Register",
                icon: LogIn,
                href: "/login",
                accent: true,
              },
            ]
          : [
              {
                id: "my-portal",
                label: "Go to My Portal",
                icon: LayoutDashboard,
                href: portalHref,
                accent: true,
              },
            ]),
      ],
    },
    {
      heading: "Cafe Portals (Login Required)",
      items: [
        {
          id: "staff",
          label: "Staff Waiter Portal",
          icon: Tablet,
          href: "/staff",
        },
        {
          id: "kitchen",
          label: "Kitchen Display",
          icon: Flame,
          href: "/kitchen",
        },
        {
          id: "owner",
          label: "Owner Command",
          icon: BarChart3,
          href: "/owner",
        },
      ],
    },
  ];

  return (
    <AppSideShell
      theme="dark"
      brandName="Smart Cafe"
      subtitle="MULTI-CAFE SAAS PLATFORM"
      brandHref="/"
      footerMeta={{
        tagline: "MULTI-TENANT QR ORDERING & SAAS OS",
        location: "Cloud Firestore · Real-Time Kitchen & Table QR SaaS",
        openingHours: "24×7 Cloud Platform",
      }}
      sections={sections}
      showFooter
      topRightSlot={
        <div className="flex items-center gap-2">
          <Link
            href="/customer"
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#141821] border border-white/10 text-xs font-semibold text-[#CBD5E1] hover:text-white hover:border-white/20 transition-colors"
          >
            <QrCode className="w-3.5 h-3.5 text-[#D4A373]" />
            Scan Table QR
          </Link>
          {signedIn ? (
            <>
              <Link
                href={portalHref}
                className="btn-modern inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-xs font-bold shadow-md shadow-[#EA580C]/25"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                My Portal
              </Link>
              <button
                type="button"
                onClick={() => void performInstantSignOut("/login")}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#141821] border border-white/10 text-xs font-semibold text-[#CBD5E1] hover:text-white cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="btn-modern inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-xs font-bold shadow-md shadow-[#EA580C]/25"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In
            </Link>
          )}
        </div>
      }
      sidebarFooterSlot={
        signedIn ? (
          <div className="space-y-2">
            <div className="rounded-xl bg-[#141821] border border-white/10 px-3 py-2 text-xs">
              <p className="font-semibold text-[#F8FAFC] truncate">{userName}</p>
              <p className="text-[10px] text-[#94A3B8] uppercase">
                {userRole || "Signed In"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void performInstantSignOut("/login")}
              className="w-full min-h-[38px] rounded-xl bg-[#141821] border border-white/10 text-xs font-semibold text-[#CBD5E1] hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        ) : undefined
      }
    >
      {children}
    </AppSideShell>
  );
}
