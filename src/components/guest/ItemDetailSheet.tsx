"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, Check, Plus, Sparkles, X } from "lucide-react";
import type { CafeConfig, LanguageMode, MenuItem } from "@/lib/types";
import { computeItemUnitPrice } from "@/lib/pricing";
import type { GuestCopy } from "@/lib/i18n";
import { CafeIllustration } from "@/components/ui/CafeIllustration";
import { VegIndicator } from "@/components/ui/VegIndicator";

export interface CartDraftItem {
  cartKey: string;
  item: MenuItem;
  qty: number;
  selectedOptionIds: string[];
  includeDeal: boolean;
  note: string;
  unitPrice: number;
  dealPrice: number;
}

interface ItemDetailSheetProps {
  item: MenuItem;
  cafe: CafeConfig;
  lang: LanguageMode;
  copy: GuestCopy;
  onClose: () => void;
  onAdd: (draft: CartDraftItem) => void;
}

export function ItemDetailSheet({
  item,
  cafe,
  lang,
  copy,
  onClose,
  onAdd,
}: ItemDetailSheetProps) {
  const defaultOptionIds = useMemo(
    () => item.options.filter((o) => o.is_default).map((o) => o.id),
    [item]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(defaultOptionIds);
  const [includeDeal, setIncludeDeal] = useState(false);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");

  const milkOpts = item.options.filter((o) => o.type === "milk");
  const sizeOpts = item.options.filter((o) => o.type === "size");
  const sugarOpts = item.options.filter((o) => o.type === "sugar");
  const addonOpts = item.options.filter((o) => o.type === "addon");

  function selectSingleGroup(
    groupType: "milk" | "size" | "sugar",
    optionId: string
  ) {
    const groupIds = new Set(
      item.options.filter((o) => o.type === groupType).map((o) => o.id)
    );
    setSelectedIds((prev) => [
      ...prev.filter((id) => !groupIds.has(id)),
      optionId,
    ]);
  }

  function toggleAddon(optionId: string) {
    setSelectedIds((prev) =>
      prev.includes(optionId)
        ? prev.filter((id) => id !== optionId)
        : [...prev, optionId]
    );
  }

  const pricing = computeItemUnitPrice(item, selectedIds, cafe);
  const dealExtra = includeDeal && item.upsell_deal ? item.upsell_deal.deal_price : 0;
  const totalAmount = (pricing.unitPrice + dealExtra) * qty;

  const displayName = lang === "hi" ? item.name_hi : item.name;
  const displayDesc = lang === "hi" ? item.desc_hi : item.desc;

  function handleConfirm() {
    const sortedKey = `${item.id}::${[...selectedIds].sort().join(",")}::${includeDeal}::${note.trim()}`;
    onAdd({
      cartKey: sortedKey,
      item,
      qty,
      selectedOptionIds: selectedIds,
      includeDeal,
      note: note.trim(),
      unitPrice: pricing.unitPrice,
      dealPrice: dealExtra,
    });
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={displayName}
    >
      <div className="w-full max-w-[460px] max-h-[90dvh] overflow-y-auto custom-scrollbar-crema rounded-t-[24px] sm:rounded-[28px] bg-white text-[#0F172A] border border-slate-900/10 animate-sheet-up shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 pt-4 pb-2 bg-white/95 backdrop-blur-sm">
          <div className="w-10 h-1 rounded-full bg-[#EFECE6] mx-auto absolute left-1/2 -translate-x-1/2 top-2.5" />
          <VegIndicator isVeg={item.is_veg} size="md" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close item details"
            className="w-11 h-11 rounded-full bg-[#EFECE6] hover:bg-[#E5E0D7] flex items-center justify-center text-[#0F172A] cursor-pointer"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        <div className="px-5 pb-28 space-y-5">
          <div className="flex flex-col items-center text-center gap-2">
            <CafeIllustration
              type={item.illustration_type}
              photoUrl={item.photo_url}
              alt={displayName}
              size="lg"
            />
            <h2 className="text-2xl font-bold mt-1 tracking-tight">{displayName}</h2>
            <p className="text-sm text-[#64748B]">{displayDesc}</p>
            <p className="text-lg font-bold text-[#EA580C] tabular-nums">
              ₹{pricing.unitPrice}
              {pricing.discountPerUnit > 0 && (
                <span className="ml-2 text-xs line-through text-[#64748B]">
                  ₹{item.price + pricing.optionsExtra}
                </span>
              )}
            </p>
          </div>

          {item.allergens.length > 0 && (
            <div className="rounded-xl bg-[#F8F7F4] border border-slate-900/10 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <span className="mono-label text-[#64748B] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
                {copy.allergens}
              </span>
              <span className="text-xs font-medium text-[#0F172A]">
                {item.allergens.join(" · ")}
              </span>
            </div>
          )}

          {milkOpts.length > 0 && (
            <div>
              <p className="mono-label text-[#64748B] mb-2">{copy.milk}</p>
              <div className="flex flex-wrap gap-2">
                {milkOpts.map((opt) => {
                  const active = selectedIds.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => selectSingleGroup("milk", opt.id)}
                      className={`min-h-[44px] px-4 rounded-full text-sm font-medium border transition cursor-pointer ${
                        active
                          ? "bg-[#0F172A] text-white border-[#0F172A]"
                          : "bg-[#F8F7F4] text-[#0F172A] border-slate-900/10 hover:bg-[#EFECE6]"
                      }`}
                    >
                      {lang === "hi" ? opt.label_hi : opt.label}
                      {opt.extra_price > 0 ? ` +₹${opt.extra_price}` : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {sizeOpts.length > 0 && (
            <div>
              <p className="mono-label text-[#64748B] mb-2">{copy.size}</p>
              <div className="flex flex-wrap gap-2">
                {sizeOpts.map((opt) => {
                  const active = selectedIds.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => selectSingleGroup("size", opt.id)}
                      className={`min-h-[44px] px-4 rounded-full text-sm font-medium border transition cursor-pointer ${
                        active
                          ? "bg-[#0F172A] text-white border-[#0F172A]"
                          : "bg-[#F8F7F4] text-[#0F172A] border-slate-900/10 hover:bg-[#EFECE6]"
                      }`}
                    >
                      {lang === "hi" ? opt.label_hi : opt.label}
                      {opt.extra_price > 0 ? ` +₹${opt.extra_price}` : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {sugarOpts.length > 0 && (
            <div>
              <p className="mono-label text-[#64748B] mb-2">{copy.sugar}</p>
              <div className="flex flex-wrap gap-2">
                {sugarOpts.map((opt) => {
                  const active = selectedIds.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => selectSingleGroup("sugar", opt.id)}
                      className={`min-h-[44px] px-4 rounded-full text-sm font-medium border transition cursor-pointer ${
                        active
                          ? "bg-[#0F172A] text-white border-[#0F172A]"
                          : "bg-[#F8F7F4] text-[#0F172A] border-slate-900/10 hover:bg-[#EFECE6]"
                      }`}
                    >
                      {lang === "hi" ? opt.label_hi : opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {addonOpts.length > 0 && (
            <div>
              <p className="mono-label text-[#64748B] mb-2">{copy.addons}</p>
              <div className="flex flex-wrap gap-2">
                {addonOpts.map((opt) => {
                  const active = selectedIds.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleAddon(opt.id)}
                      className={`min-h-[44px] px-4 rounded-full text-sm font-medium border flex items-center gap-1.5 transition cursor-pointer ${
                        active
                          ? "bg-[#EA580C]/10 text-[#0F172A] border-[#EA580C]"
                          : "bg-[#F8F7F4] text-[#0F172A] border-slate-900/10"
                      }`}
                    >
                      {active ? (
                        <Check className="w-4 h-4 text-[#EA580C]" strokeWidth={2} />
                      ) : (
                        <Plus className="w-4 h-4 text-[#64748B]" strokeWidth={1.75} />
                      )}
                      {lang === "hi" ? opt.label_hi : opt.label} +₹{opt.extra_price}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {item.upsell_deal && (
            <button
              type="button"
              onClick={() => setIncludeDeal((v) => !v)}
              className={`w-full min-h-[52px] rounded-2xl px-4 py-3 border flex items-center justify-between transition cursor-pointer ${
                includeDeal
                  ? "bg-[#EA580C]/10 border-[#EA580C] text-[#0F172A]"
                  : "bg-[#F8F7F4] border-slate-900/10 text-[#0F172A]"
              }`}
            >
              <span className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#EA580C]" strokeWidth={1.75} />
                <span className="mono-label text-[#EA580C]">{copy.dealBanner}</span>
                <span className="text-sm font-semibold">
                  {lang === "hi" ? item.upsell_deal.label_hi : item.upsell_deal.label}
                </span>
              </span>
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center border ${
                  includeDeal
                    ? "bg-[#EA580C] border-[#EA580C] text-white"
                    : "border-slate-900/20 bg-white"
                }`}
              >
                {includeDeal ? (
                  <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                ) : (
                  <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                )}
              </span>
            </button>
          )}

          <div>
            <label className="mono-label text-[#64748B] block mb-1.5">
              {copy.specialNote}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={copy.specialNotePlaceholder}
              maxLength={100}
              className="w-full min-h-[44px] rounded-xl bg-[#F8F7F4] border border-slate-900/15 px-3.5 text-sm text-[#0F172A] placeholder:text-[#64748B]/70 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
            />
          </div>
        </div>

        <div className="sticky bottom-0 z-10 px-5 py-4 bg-white border-t border-slate-900/10 flex items-center gap-3">
          <div className="flex items-center rounded-full bg-[#EFECE6] p-1">
            <button
              type="button"
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-lg cursor-pointer"
            >
              −
            </button>
            <span className="w-8 text-center font-semibold tabular-nums">{qty}</span>
            <button
              type="button"
              onClick={() => setQty((q) => Math.min(10, q + 1))}
              aria-label="Increase quantity"
              className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-lg cursor-pointer"
            >
              +
            </button>
          </div>
          <button
            type="button"
            onClick={handleConfirm}
            className="flex-1 min-h-[48px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white font-semibold text-base tabular-nums transition cursor-pointer shadow-md shadow-[#EA580C]/20"
          >
            {copy.addToOrder} · ₹{totalAmount}
          </button>
        </div>
      </div>
    </div>
  );
}
