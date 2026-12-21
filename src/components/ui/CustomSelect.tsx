"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface CustomSelectOption {
  value: string;
  label: string;
  badge?: string;
}

interface CustomSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: CustomSelectOption[];
  placeholder?: string;
  theme?: "dark" | "crema";
  size?: "sm" | "md" | "lg";
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

export function CustomSelect({
  value,
  onChange,
  options,
  placeholder = "Select an option...",
  theme = "dark",
  size = "md",
  ariaLabel,
  disabled = false,
  className = "",
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();
  const isDark = theme === "dark";

  const selected = options.find((opt) => opt.value === value);

  useEffect(() => {
    if (!open) return;

    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const heightClass =
    size === "sm"
      ? "min-h-[40px] text-xs px-3"
      : size === "lg"
      ? "min-h-[48px] text-sm px-3.5"
      : "min-h-[44px] text-sm px-3";

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`no-btn-fx w-full ${heightClass} rounded-xl border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          isDark
            ? `bg-[#0B0D11] text-white ${
                open
                  ? "border-[#EA580C] ring-2 ring-[#EA580C]/30"
                  : "border-white/15 hover:border-[#EA580C]/60"
              }`
            : `bg-[#F8F7F4] text-[#0F172A] ${
                open
                  ? "border-[#EA580C] ring-2 ring-[#EA580C]/25"
                  : "border-slate-900/15 hover:border-[#EA580C]/60"
              }`
        }`}
      >
        <span
          className={`truncate font-medium ${
            selected
              ? isDark
                ? "text-white"
                : "text-[#0F172A]"
              : isDark
              ? "text-[#94A3B8]"
              : "text-[#64748B]"
          }`}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
            open ? "rotate-180 text-[#EA580C]" : isDark ? "text-[#94A3B8]" : "text-[#64748B]"
          }`}
          strokeWidth={2}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel || "Options"}
          className={`absolute left-0 right-0 mt-1.5 z-50 rounded-2xl border p-1.5 shadow-2xl backdrop-blur-xl max-h-60 overflow-y-auto animate-sheet-up ${
            isDark
              ? "custom-scrollbar bg-[#141821]/98 border-white/15 shadow-black/70"
              : "custom-scrollbar-crema bg-white/98 border-slate-900/15 shadow-slate-900/15"
          }`}
        >
          {options.length === 0 ? (
            <div
              className={`px-3 py-2.5 text-xs ${
                isDark ? "text-[#94A3B8]" : "text-[#64748B]"
              }`}
            >
              No options available
            </div>
          ) : (
            options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`no-btn-fx w-full rounded-xl px-3 py-2.5 text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white font-semibold"
                      : isDark
                      ? "text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white"
                      : "text-[#0F172A] hover:bg-[#EFECE6]"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {opt.badge && (
                      <span
                        className={`mono-label text-[9px] px-1.5 py-0.5 rounded-md ${
                          isSelected
                            ? "bg-white/20 text-white"
                            : isDark
                            ? "bg-[#0B0D11] text-[#D4A373]"
                            : "bg-[#EFECE6] text-[#64748B]"
                        }`}
                      >
                        {opt.badge}
                      </span>
                    )}
                    {isSelected && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
