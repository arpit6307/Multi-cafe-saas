"use client";

import React from "react";

export function VegIndicator({
  isVeg,
  size = "sm",
}: {
  isVeg: boolean;
  size?: "sm" | "md";
}) {
  const color = isVeg ? "#7BA05B" : "#E5484D";
  const box = size === "sm" ? "w-4 h-4" : "w-5 h-5";
  const dot = size === "sm" ? "w-2 h-2" : "w-2.5 h-2.5";

  return (
    <span
      className={`inline-flex items-center justify-center ${box} rounded-[4px] border shrink-0`}
      style={{ borderColor: color }}
      aria-label={isVeg ? "Vegetarian" : "Non-vegetarian"}
      title={isVeg ? "Veg" : "Non-veg"}
    >
      <span
        className={`${dot} rounded-full`}
        style={{ backgroundColor: color }}
      />
    </span>
  );
}
