"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { Clock, Coffee, Mail, MapPin, Phone, ShieldCheck } from "lucide-react";

interface SiteFooterProps {
  theme?: "dark" | "crema";
  brandName?: string;
  logoUrl?: string;
  tagline?: string;
  contactEmail?: string;
  contactPhone?: string;
  location?: string;
  openingHours?: string;
}

export function SiteFooter({
  theme = "dark",
  brandName = "Smart Cafe",
  logoUrl,
  tagline,
  contactEmail,
  contactPhone,
  location,
  openingHours,
}: SiteFooterProps) {
  const isDark = theme === "dark";
  const hasCustomLogo = Boolean(logoUrl && logoUrl !== "/icon.svg");
  const displayEmail = contactEmail?.trim() || "arpitsinghyadav56@gmail.com";
  const displayLocation =
    location?.trim() || "Dine-in QR · Takeaway Counter · Bar & Kitchen";
  const displayTagline = tagline?.trim() || "SMART CAFE ORDERING SYSTEM";

  return (
    <footer
      className={`no-print border-t mt-auto ${
        isDark
          ? "bg-[#0B0D11]/95 border-white/[0.08] text-[#CBD5E1]"
          : "bg-white/95 border-slate-900/10 text-[#0F172A]"
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8">
          {/* Brand Column */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center gap-2.5">
              {hasCustomLogo ? (
                <div className="w-10 h-10 rounded-xl overflow-hidden border border-white/15 bg-[#141821] shrink-0">
                  <Image
                    src={logoUrl!}
                    alt={`${brandName} logo`}
                    width={40}
                    height={40}
                    unoptimized
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#EA580C] to-[#F97316] text-white flex items-center justify-center shadow-md shadow-[#EA580C]/20 shrink-0">
                  <Coffee className="w-5 h-5" strokeWidth={1.85} />
                </div>
              )}
              <div>
                <p className="font-bold text-base tracking-tight">{brandName}</p>
                <p
                  className={`mono-label text-[10px] ${
                    isDark ? "text-[#D4A373]" : "text-[#64748B]"
                  }`}
                >
                  {displayTagline}
                </p>
              </div>
            </div>
            <p
              className={`text-xs leading-relaxed max-w-sm ${
                isDark ? "text-[#94A3B8]" : "text-[#64748B]"
              }`}
            >
              Real-time QR table ordering, automated Kitchen Display System, live waiter
              alerts, bill splitting, Paytm UPI verification, and customer CRM powered by
              Cloud Firestore.
            </p>
            <div
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-medium border ${
                isDark
                  ? "bg-[#141821] border-white/10 text-[#34D399]"
                  : "bg-[#F8F7F4] border-slate-900/10 text-[#059669]"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" strokeWidth={2} />
              <span>100% Live Cloud Firestore Sync</span>
            </div>
          </div>

          {/* Quick Links */}
          <div className="lg:col-span-3 space-y-3">
            <p
              className={`mono-label ${
                isDark ? "text-[#94A3B8]" : "text-[#64748B]"
              }`}
            >
              QUICK LINKS
            </p>
            <ul className="grid grid-cols-2 sm:grid-cols-1 gap-2 text-xs font-medium">
              {(isDark
                ? [
                    { href: "/", label: "Home" },
                    { href: "/login", label: "Sign In / Register" },
                    { href: "/customer", label: "Order Menu & Tables" },
                    { href: "/staff", label: "Staff Tablet" },
                    { href: "/kitchen", label: "Kitchen Display" },
                    { href: "/owner", label: "Owner Dashboard" },
                  ]
                : [
                    { href: "/customer", label: "Order Menu & Tables" },
                    { href: "/customer/profile", label: "My Profile & Offers" },
                    { href: "/login", label: "Sign In" },
                  ]
              ).map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className={`hover:text-[#EA580C] transition-colors ${
                      isDark ? "text-[#CBD5E1]" : "text-[#0F172A]"
                    }`}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact Info */}
          <div className="lg:col-span-4 space-y-3">
            <p
              className={`mono-label ${
                isDark ? "text-[#94A3B8]" : "text-[#64748B]"
              }`}
            >
              CONTACT &amp; SUPPORT
            </p>
            <div
              className={`space-y-2.5 text-xs ${
                isDark ? "text-[#CBD5E1]" : "text-[#0F172A]"
              }`}
            >
              <a
                href={`mailto:${displayEmail}`}
                className="flex items-center gap-2 hover:text-[#EA580C] transition-colors"
              >
                <Mail className="w-4 h-4 text-[#EA580C] shrink-0" strokeWidth={1.75} />
                <span className="break-all">{displayEmail}</span>
              </a>
              <p className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>{displayLocation}</span>
              </p>
              {contactPhone?.trim() && (
                <a
                  href={`tel:${contactPhone.trim()}`}
                  className="flex items-center gap-2 hover:text-[#EA580C] transition-colors"
                >
                  <Phone className="w-4 h-4 text-[#EA580C] shrink-0" strokeWidth={1.75} />
                  <span>{contactPhone.trim()}</span>
                </a>
              )}
              {openingHours?.trim() && (
                <p className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#EA580C] shrink-0" strokeWidth={1.75} />
                  <span>{openingHours.trim()}</span>
                </p>
              )}
              <p
                className={`text-[11px] leading-relaxed ${
                  isDark ? "text-[#94A3B8]" : "text-[#64748B]"
                }`}
              >
                Need help with table setup or guest orders? Reach out anytime via email or
                sign in to manage your account.
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Credit Bar */}
        <div
          className={`pt-6 border-t flex flex-col sm:flex-row items-center justify-between gap-2 text-xs ${
            isDark
              ? "border-white/[0.08] text-[#94A3B8]"
              : "border-slate-900/10 text-[#64748B]"
          }`}
        >
          <span>© 2026 {brandName}. All rights reserved.</span>
          <span className="font-medium">
            Developed with <span aria-label="love">❤️</span> by{" "}
            <strong className={isDark ? "text-white" : "text-[#0F172A]"}>
              Arpit Singh Yadav
            </strong>
          </span>
        </div>
      </div>
    </footer>
  );
}
