"use client";

import React, { useEffect, useRef, useState } from "react";
import { Info, X } from "lucide-react";

interface SectionInfoButtonProps {
  title: string;
  description: string;
  steps?: string[];
  theme?: "dark" | "crema";
}

export function SectionInfoButton({
  title,
  description,
  steps = [],
  theme = "dark",
}: SectionInfoButtonProps) {
  const [hovered, setHovered] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const hoverTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    };
  }, []);

  const isDark = theme === "dark";

  function handleMouseEnter() {
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    setHovered(true);
  }

  function handleMouseLeave() {
    hoverTimerRef.current = window.setTimeout(() => {
      setHovered(false);
    }, 120);
  }

  return (
    <>
      <span
        className="relative inline-flex items-center align-middle"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setHovered(false);
            setModalOpen(true);
          }}
          aria-label={`Info about ${title}`}
          title={`How to use ${title}`}
          className={`w-6 h-6 rounded-full border inline-flex items-center justify-center cursor-pointer shrink-0 ${
            isDark
              ? "bg-[#1C2230] border-white/15 text-[#94A3B8] hover:bg-[#EA580C] hover:border-[#EA580C] hover:text-white"
              : "bg-[#EFECE6] border-slate-900/15 text-[#64748B] hover:bg-[#EA580C] hover:border-[#EA580C] hover:text-white"
          }`}
        >
          <Info className="w-3.5 h-3.5" strokeWidth={2.2} />
        </button>

        {/* Desktop Hover Tooltip Preview */}
        {hovered && !modalOpen && (
          <div
            role="tooltip"
            className="hidden sm:block absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-64 z-50 rounded-2xl p-3.5 shadow-2xl border border-white/15 text-left pointer-events-none animate-sheet-up bg-[#0F131A]/95 text-[#F8FAFC] backdrop-blur-xl"
          >
            <p className="text-xs font-bold text-[#FB923C]">{title}</p>
            <p className="text-[11px] text-[#CBD5E1] leading-relaxed mt-1">
              {description}
            </p>
            <p className="text-[10px] text-[#94A3B8] mt-1.5 font-mono">
              Click icon for full guide
            </p>
          </div>
        )}
      </span>

      {/* Click / Tap Accessible Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${title} guide`}
          onClick={() => setModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-t-[24px] sm:rounded-3xl p-6 space-y-4 border shadow-2xl animate-sheet-up ${
              isDark
                ? "bg-[#141821] border-white/15 text-[#F8FAFC]"
                : "bg-white border-slate-900/15 text-[#0F172A]"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#EA580C]/15 text-[#EA580C] flex items-center justify-center shrink-0">
                  <Info className="w-5 h-5" strokeWidth={2} />
                </div>
                <div>
                  <p className="mono-label text-[#EA580C]">SECTION GUIDE</p>
                  <h3 className="text-lg font-bold leading-tight">{title}</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close section guide"
                className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                  isDark
                    ? "bg-[#1C2230] text-[#94A3B8] hover:text-white"
                    : "bg-[#EFECE6] text-[#0F172A]"
                }`}
              >
                <X className="w-4 h-4" strokeWidth={2} />
              </button>
            </div>

            <p
              className={`text-sm leading-relaxed ${
                isDark ? "text-[#CBD5E1]" : "text-[#64748B]"
              }`}
            >
              {description}
            </p>

            {steps.length > 0 && (
              <ul className="space-y-2 pt-1">
                {steps.map((step, idx) => (
                  <li
                    key={step}
                    className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2.5 border ${
                      isDark
                        ? "bg-[#0B0D11] border-white/10 text-[#CBD5E1]"
                        : "bg-[#F8F7F4] border-slate-900/10 text-[#0F172A]"
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed pt-0.5">{step}</span>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="w-full min-h-[44px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white text-sm font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
