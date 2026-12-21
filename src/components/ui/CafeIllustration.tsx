"use client";

import React from "react";
import type { MenuItem } from "@/lib/types";

interface CafeIllustrationProps {
  type: MenuItem["illustration_type"];
  photoUrl?: string;
  alt: string;
  size?: "sm" | "lg";
  className?: string;
}

export function CafeIllustration({
  type,
  photoUrl,
  alt,
  size = "sm",
  className = "",
}: CafeIllustrationProps) {
  const [imgError, setImgError] = React.useState(false);

  if (photoUrl && !imgError) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt={alt}
        onError={() => setImgError(true)}
        className={`object-cover ${
          size === "sm" ? "w-14 h-14 rounded-full" : "w-32 h-32 rounded-full"
        } border border-slate-900/10 bg-[#EFECE6] ${className}`}
      />
    );
  }

  const dim = size === "sm" ? "w-14 h-14" : "w-32 h-32";

  return (
    <div
      className={`${dim} rounded-full flex items-center justify-center shrink-0 overflow-hidden border border-slate-900/10 bg-[#EFECE6] ${className}`}
      aria-label={alt}
      role="img"
    >
      <svg viewBox="0 0 96 96" className="w-full h-full" fill="none">
        {type === "cappuccino" || type === "flat-white" ? (
          <>
            <circle cx="48" cy="48" r="46" fill="#F2E7D5" />
            <circle cx="48" cy="48" r="34" fill="#FDF9F3" stroke="#D5C2A8" strokeWidth="2.5" />
            <circle cx="48" cy="48" r="26" fill={type === "flat-white" ? "#B87C4C" : "#A66A3E"} />
            <circle cx="48" cy="48" r="22" fill="#C98A5B" />
            <path
              d="M48 35c-5 0-9 3.6-9 7.8 0 6.5 9 13.7 9 13.7s9-7.2 9-13.7C57 38.6 53 35 48 35Z"
              fill="#FBF5EC"
            />
            <rect x="74" y="43" width="12" height="10" rx="5" fill="#FDF9F3" stroke="#D5C2A8" strokeWidth="2.5" />
          </>
        ) : type === "matcha" ? (
          <>
            <circle cx="48" cy="48" r="46" fill="#EBF0E1" />
            <circle cx="48" cy="48" r="34" fill="#FCFBF7" stroke="#C5D4B2" strokeWidth="2.5" />
            <circle cx="48" cy="48" r="26" fill="#7BA05B" />
            <circle cx="48" cy="48" r="20" fill="#8FB56E" />
            <path
              d="M48 36c-4.5 0-8 3.2-8 7 0 5.5 8 11.5 8 11.5s8-6 8-11.5c0-3.8-3.5-7-8-7Z"
              fill="#F5F8EE"
            />
          </>
        ) : type === "cold-coffee" ? (
          <>
            <circle cx="48" cy="48" r="46" fill="#EADFCB" />
            <circle cx="48" cy="48" r="31" fill="#8F5732" stroke="#FCF8F2" strokeWidth="3" />
            <circle cx="48" cy="48" r="24" fill="#B57A4F" />
            <rect x="34" y="34" width="13" height="13" rx="3" transform="rotate(14 34 34)" fill="#F6EEE1" fillOpacity="0.65" />
            <rect x="49" y="44" width="14" height="14" rx="3" transform="rotate(-12 49 44)" fill="#F6EEE1" fillOpacity="0.7" />
            <circle cx="58" cy="36" r="5" fill="#F26B2C" />
          </>
        ) : type === "mango-shake" ? (
          <>
            <circle cx="48" cy="48" r="46" fill="#F8EBD2" />
            <circle cx="48" cy="48" r="31" fill="#E8A93B" stroke="#FCF8F2" strokeWidth="3" />
            <circle cx="48" cy="48" r="22" fill="#F5C05B" />
            <circle cx="44" cy="44" r="7" fill="#FFF7E4" fillOpacity="0.8" />
            <circle cx="58" cy="34" r="4.5" fill="#7BA05B" />
          </>
        ) : type === "sandwich" ? (
          <>
            <circle cx="48" cy="48" r="46" fill="#EFE4D1" />
            <path d="M24 62L48 22l24 40H24Z" fill="#D49A56" stroke="#8C5828" strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M30 58L48 28l18 30H30Z" fill="#F6DFB7" />
            <circle cx="48" cy="47" r="6" fill="#7BA05B" />
            <rect x="39" y="49" width="18" height="5" rx="2" fill="#FFFFFF" />
          </>
        ) : type === "brownie" ? (
          <>
            <circle cx="48" cy="48" r="46" fill="#EAE0D2" />
            <rect x="25" y="25" width="46" height="46" rx="10" fill="#4A2B1B" />
            <rect x="30" y="30" width="36" height="36" rx="6" fill="#643B25" />
            <circle cx="40" cy="41" r="3.5" fill="#C9A37A" />
            <circle cx="55" cy="54" r="4" fill="#C9A37A" />
            <path d="M29 52c8-6 14 4 21-3s11-6 17-3" stroke="#2D180E" strokeWidth="3" strokeLinecap="round" />
          </>
        ) : type === "pasta" ? (
          <>
            <circle cx="48" cy="48" r="46" fill="#F2E7D5" />
            <circle cx="48" cy="48" r="34" fill="#FFFDF9" stroke="#D9C6AC" strokeWidth="2.5" />
            <circle cx="48" cy="48" r="24" fill="#E36D3E" />
            <path d="M35 45c6-8 20-8 26 0M36 53c7 6 17 6 24 0" stroke="#F7CE7B" strokeWidth="4.5" strokeLinecap="round" />
            <circle cx="48" cy="44" r="4" fill="#7BA05B" />
          </>
        ) : type === "croissant" ? (
          <>
            <circle cx="48" cy="48" r="46" fill="#EFE4D1" />
            <path
              d="M24 54c4-14 14-22 24-22s20 8 24 22c-6 4-13 2-17-2-5 3-9 3-14 0-4 4-11 6-17 2Z"
              fill="#D58A3E"
              stroke="#8C4E1B"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <path d="M38 35l3 16M48 32v20M58 35l-3 16" stroke="#F4C78D" strokeWidth="2.5" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="48" cy="48" r="46" fill="#EADFCB" />
            <circle cx="48" cy="48" r="25" fill="#C48B54" stroke="#8A572B" strokeWidth="2.5" />
            <circle cx="40" cy="41" r="3.5" fill="#3B2113" />
            <circle cx="56" cy="43" r="3" fill="#3B2113" />
            <circle cx="46" cy="56" r="3.5" fill="#3B2113" />
            <circle cx="57" cy="55" r="2.5" fill="#3B2113" />
          </>
        )}
      </svg>
    </div>
  );
}
