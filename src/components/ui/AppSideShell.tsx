"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Coffee,
  Menu,
  X,
  type LucideIcon,
} from "lucide-react";
import { SiteFooter } from "./SiteFooter";

export interface SideNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  href?: string;
  onClick?: () => void;
  active?: boolean;
  badge?: number | string;
  accent?: boolean;
}

export interface SideNavSection {
  heading?: string;
  items: SideNavItem[];
}

interface AppSideShellProps {
  theme?: "dark" | "crema";
  brandName?: string;
  brandLogoUrl?: string;
  subtitle?: string;
  brandHref?: string;
  footerMeta?: {
    tagline?: string;
    contactEmail?: string;
    contactPhone?: string;
    location?: string;
    openingHours?: string;
  };
  sections: SideNavSection[];
  topRightSlot?: React.ReactNode;
  sidebarFooterSlot?: React.ReactNode;
  showFooter?: boolean;
  children: React.ReactNode;
}

export function AppSideShell({
  theme = "dark",
  brandName = "Smart Cafe",
  brandLogoUrl,
  subtitle = "LIVE SYSTEM",
  brandHref = "/",
  footerMeta,
  sections,
  topRightSlot,
  sidebarFooterSlot,
  showFooter = true,
  children,
}: AppSideShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const isDark = theme === "dark";
  const hasCustomLogo = Boolean(brandLogoUrl && brandLogoUrl !== "/icon.svg");

  const renderNavContent = (isDrawer: boolean) => {
    const compact = !isDrawer && collapsed;
    return (
      <div className="flex flex-col h-full">
        {/* Brand Row */}
        <div
          className={`border-b shrink-0 ${
            compact
              ? "px-2 py-3 flex flex-col items-center justify-center gap-2.5"
              : "px-4 h-16 flex items-center justify-between gap-2"
          } ${isDark ? "border-white/[0.08]" : "border-slate-900/10"}`}
        >
          <Link
            href={brandHref}
            onClick={() => setMobileOpen(false)}
            title={compact ? brandName : undefined}
            className="flex items-center gap-2.5 min-w-0 group"
          >
            {hasCustomLogo ? (
              <div
                className={`${
                  compact ? "w-10 h-10" : "w-9 h-9"
                } rounded-xl overflow-hidden border border-white/15 bg-[#141821] shadow-sm transition-transform duration-300 group-hover:scale-105 shrink-0`}
              >
                <Image
                  src={brandLogoUrl!}
                  alt={`${brandName} logo`}
                  width={40}
                  height={40}
                  unoptimized
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div
                className={`${
                  compact ? "w-10 h-10" : "w-9 h-9"
                } rounded-xl bg-gradient-to-br from-[#EA580C] to-[#F97316] text-white flex items-center justify-center shadow-md shadow-[#EA580C]/25 transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3 shrink-0`}
              >
                <Coffee className="w-5 h-5" strokeWidth={1.85} />
              </div>
            )}
            {!compact && (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-sm tracking-tight truncate">
                    {brandName}
                  </span>
                  <span className="w-2 h-2 rounded-full bg-[#10B981] animate-live-dot shrink-0" />
                </div>
                <p
                  className={`mono-label text-[10px] truncate ${
                    isDark ? "text-[#D4A373]" : "text-[#64748B]"
                  }`}
                >
                  {subtitle}
                </p>
              </div>
            )}
          </Link>

          {isDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close side menu"
              className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                isDark
                  ? "bg-[#1C2230] text-[#CBD5E1]"
                  : "bg-[#EFECE6] text-[#0F172A]"
              }`}
            >
              <X className="w-4 h-4" strokeWidth={2} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Expand side menu" : "Collapse side menu"}
              title={collapsed ? "Expand side menu" : "Collapse side menu"}
              className={`hidden lg:flex ${
                compact ? "w-9 h-7 rounded-lg" : "w-8 h-8 rounded-full"
              } border items-center justify-center cursor-pointer shrink-0 transition-colors ${
                isDark
                  ? "bg-[#1C2230] border-white/10 text-[#94A3B8] hover:text-white hover:border-[#EA580C]/50"
                  : "bg-[#EFECE6]/90 border-slate-900/10 text-[#64748B] hover:text-[#0F172A] hover:border-[#EA580C]/50"
              }`}
            >
              {collapsed ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Navigation Sections */}
        <nav
          aria-label="Side menu navigation"
          className={`flex-1 overflow-y-auto px-3 py-3 space-y-4 ${
            isDark ? "custom-scrollbar" : "custom-scrollbar-crema"
          }`}
        >
          {sections.map((sec, sIdx) => (
            <div key={sec.heading || sIdx} className="space-y-1.5">
              {sec.heading && !compact && (
                <p
                  className={`px-3 mono-label text-[10px] ${
                    isDark ? "text-[#94A3B8]" : "text-[#64748B]"
                  }`}
                >
                  {sec.heading}
                </p>
              )}
              <div className="space-y-1">
                {sec.items.map((item) => {
                  const Icon = item.icon;
                  const baseClass = `no-btn-fx w-full min-h-[40px] rounded-xl px-3 flex items-center ${
                    compact ? "justify-center" : "justify-between"
                  } gap-2.5 text-xs font-semibold transition-all duration-200 cursor-pointer ${
                    item.active
                      ? "bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white shadow-md shadow-[#EA580C]/25"
                      : item.accent
                      ? isDark
                        ? "bg-[#EA580C]/15 text-[#FB923C] border border-[#EA580C]/30 hover:bg-[#EA580C] hover:text-white"
                        : "bg-[#EA580C]/10 text-[#EA580C] border border-[#EA580C]/25 hover:bg-[#EA580C] hover:text-white"
                      : isDark
                      ? "text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white hover:translate-x-0.5"
                      : "text-[#334155] hover:bg-[#EFECE6] hover:text-[#0F172A] hover:translate-x-0.5"
                  }`;

                  const inner = (
                    <>
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            item.active
                              ? "text-white"
                              : item.accent
                              ? "text-current"
                              : "text-[#EA580C]"
                          }`}
                          strokeWidth={1.85}
                        />
                        {!compact && <span className="truncate">{item.label}</span>}
                      </span>
                      {!compact && item.badge !== undefined && Number(item.badge) !== 0 && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
                            item.active
                              ? "bg-white/20 text-white"
                              : isDark
                              ? "bg-[#0B0D11] text-[#FB923C] border border-white/10"
                              : "bg-[#0F172A] text-white"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </>
                  );

                  if (item.href) {
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        title={compact ? item.label : undefined}
                        className={`btn-modern ${baseClass}`}
                      >
                        {inner}
                      </Link>
                    );
                  }

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        item.onClick?.();
                        setMobileOpen(false);
                      }}
                      title={compact ? item.label : undefined}
                      className={baseClass}
                    >
                      {inner}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Profile / Auth Footer */}
        {sidebarFooterSlot && !compact && (
          <div
            className={`p-3 border-t shrink-0 ${
              isDark ? "border-white/[0.08]" : "border-slate-900/10"
            }`}
          >
            {sidebarFooterSlot}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={`min-h-dvh flex flex-col ${
        isDark ? "dark-surface" : "guest-surface"
      }`}
    >
      {/* Desktop Fixed Left Side Menu */}
      <aside
        className={`no-print hidden lg:flex flex-col fixed inset-y-0 left-0 border-r backdrop-blur-2xl transition-all duration-300 z-40 ${
          collapsed ? "w-[78px]" : "w-[260px]"
        } ${
          isDark
            ? "bg-[#0F131A]/95 border-white/[0.08] text-[#F8FAFC]"
            : "bg-white/90 border-slate-900/10 text-[#0F172A]"
        }`}
      >
        {renderNavContent(false)}
      </aside>

      {/* Mobile Slide-Over Left Side Menu Drawer */}
      {mobileOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 flex bg-black/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile side menu"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className={`w-72 max-w-[85vw] h-full border-r shadow-2xl ${
              isDark
                ? "bg-[#0F131A] border-white/10 text-[#F8FAFC]"
                : "bg-white border-slate-900/10 text-[#0F172A]"
            }`}
          >
            {renderNavContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={`flex-1 min-w-0 flex flex-col transition-[padding] duration-300 ${
          collapsed ? "lg:pl-[78px]" : "lg:pl-[260px]"
        }`}
      >
        {/* Compact Sticky Top Utility Bar (Hamburger on Mobile + Quick Actions) */}
        <header
          className={`no-print sticky top-0 z-20 h-16 px-4 sm:px-6 border-b backdrop-blur-xl flex items-center justify-between gap-3 ${
            isDark
              ? "bg-[#0B0D11]/85 border-white/[0.08] text-[#F8FAFC]"
              : "bg-white/85 border-slate-900/10 text-[#0F172A]"
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open side menu"
              className={`lg:hidden w-10 h-10 rounded-xl border flex items-center justify-center cursor-pointer shrink-0 ${
                isDark
                  ? "bg-[#141821] border-white/10 text-[#CBD5E1]"
                  : "bg-[#EFECE6] border-slate-900/10 text-[#0F172A]"
              }`}
            >
              <Menu className="w-5 h-5" strokeWidth={1.85} />
            </button>
            <div className="flex items-center gap-2 min-w-0 lg:hidden">
              {hasCustomLogo && (
                <div className="w-8 h-8 rounded-lg overflow-hidden border border-white/15 shrink-0">
                  <Image
                    src={brandLogoUrl!}
                    alt={`${brandName} logo`}
                    width={32}
                    height={32}
                    unoptimized
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="min-w-0">
                <p className="font-bold text-sm truncate">{brandName}</p>
                <p
                  className={`mono-label text-[10px] truncate ${
                    isDark ? "text-[#D4A373]" : "text-[#64748B]"
                  }`}
                >
                  {subtitle}
                </p>
              </div>
            </div>
            <div className="hidden lg:flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold border ${
                  isDark
                    ? "bg-[#10B981]/10 border-[#10B981]/25 text-[#34D399]"
                    : "bg-[#10B981]/10 border-[#10B981]/25 text-[#059669]"
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#10B981] animate-live-dot" />
                LIVE CLOUD FIRESTORE
              </span>
            </div>
          </div>

          {topRightSlot && (
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {topRightSlot}
            </div>
          )}
        </header>

        <div className="flex-1 flex flex-col">{children}</div>

        {showFooter && (
          <SiteFooter
            theme={theme}
            brandName={brandName}
            logoUrl={brandLogoUrl}
            tagline={footerMeta?.tagline}
            contactEmail={footerMeta?.contactEmail}
            contactPhone={footerMeta?.contactPhone}
            location={footerMeta?.location}
            openingHours={footerMeta?.openingHours}
          />
        )}
      </div>
    </div>
  );
}
