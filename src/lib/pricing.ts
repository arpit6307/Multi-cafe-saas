import type { CafeConfig, MenuItem } from "./types";

export function roundRupees(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundWholeRupees(value: number): number {
  return Math.round(value);
}

/**
 * Checks whether Happy Hour is currently active in Asia/Kolkata (IST) or supplied time.
 */
export function isHappyHourActive(
  cafe: Pick<
    CafeConfig,
    "happy_hour_enabled" | "happy_hour_start" | "happy_hour_end"
  >,
  now: Date = new Date()
): boolean {
  if (!cafe.happy_hour_enabled) return false;

  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const currentHHMM = formatter.format(now); // e.g. "15:45"

  const start = cafe.happy_hour_start || "15:00";
  const end = cafe.happy_hour_end || "18:00";

  if (start <= end) {
    return currentHHMM >= start && currentHHMM <= end;
  }
  // Overnight wrap just in case
  return currentHHMM >= start || currentHHMM <= end;
}

export function computeItemUnitPrice(
  item: MenuItem,
  selectedOptionIds: string[],
  cafe: Pick<
    CafeConfig,
    | "happy_hour_enabled"
    | "happy_hour_discount_pct"
    | "happy_hour_start"
    | "happy_hour_end"
  >,
  now: Date = new Date()
): { basePrice: number; discountPerUnit: number; optionsExtra: number; unitPrice: number } {
  const validOptionIds = new Set(selectedOptionIds);
  const optionsExtra = item.options
    .filter((opt) => validOptionIds.has(opt.id))
    .reduce((sum, opt) => sum + Math.max(0, opt.extra_price), 0);

  const happyHour = Boolean(item.happy_hour_eligible) && isHappyHourActive(cafe, now);
  const discountPerUnit = happyHour
    ? roundWholeRupees((item.price * Math.max(0, cafe.happy_hour_discount_pct)) / 100)
    : 0;

  const unitPrice = Math.max(0, item.price - discountPerUnit + optionsExtra);
  return {
    basePrice: item.price,
    discountPerUnit,
    optionsExtra,
    unitPrice,
  };
}

export function computeOrderTotals(
  lineTotals: Array<{ line_total: number; discount_total?: number }>,
  gstRatePct: number
): { subtotal: number; discount: number; tax: number; total: number } {
  const subtotal = roundWholeRupees(
    lineTotals.reduce((sum, item) => sum + item.line_total, 0)
  );
  const discount = roundWholeRupees(
    lineTotals.reduce((sum, item) => sum + (item.discount_total ?? 0), 0)
  );
  const tax = roundWholeRupees((subtotal * Math.max(0, gstRatePct)) / 100);
  const total = subtotal + tax;
  return { subtotal, discount, tax, total };
}

export function computeTipAndGrandTotal(
  billTotalBeforeTip: number,
  tipPct: number
): { tipAmount: number; grandTotal: number } {
  const safeTipPct = Math.max(0, Math.min(50, tipPct));
  const tipAmount = roundWholeRupees((billTotalBeforeTip * safeTipPct) / 100);
  return {
    tipAmount,
    grandTotal: billTotalBeforeTip + tipAmount,
  };
}

/**
 * Splits a bill cleanly across 1, 2, or 3 people without losing or adding any rupee/paisa.
 * Remainder is added to the first payer so sum(shares) === totalAmount always.
 */
export function computeSplitShares(
  billTotalBeforeTip: number,
  tipPct: number,
  splitWays: 1 | 2 | 3,
  payerLabels?: string[]
): Array<{
  index: number;
  label: string;
  share_amount: number;
  tip_share: number;
}> {
  const { tipAmount, grandTotal } = computeTipAndGrandTotal(billTotalBeforeTip, tipPct);
  const defaultNames = ["Guest 1", "Guest 2", "Guest 3"];

  const baseShare = Math.floor(grandTotal / splitWays);
  const remainder = grandTotal - baseShare * splitWays;

  const baseTip = Math.floor(tipAmount / splitWays);
  const tipRemainder = tipAmount - baseTip * splitWays;

  return Array.from({ length: splitWays }, (_, idx) => {
    const customLabel = payerLabels?.[idx]?.trim();
    const label =
      splitWays === 1
        ? customLabel || "Full Bill"
        : customLabel || defaultNames[idx] || `Guest ${idx + 1}`;
    return {
      index: idx,
      label,
      share_amount: baseShare + (idx === 0 ? remainder : 0),
      tip_share: baseTip + (idx === 0 ? tipRemainder : 0),
    };
  });
}

export function generateUpiRef(orderNumber: number, payerIndex: number): string {
  const suffix = String.fromCharCode(65 + (payerIndex % 26)); // A, B, C...
  return `ORD${orderNumber}-${suffix}`;
}

export const LOYALTY_POINT_VALUE_INR = 0.5; // 50 paise per point
export const LOYALTY_MIN_REDEEM_INR = 50; // Minimum ₹50 wallet balance required to redeem
export const LOYALTY_MIN_REDEEM_POINTS = 100; // 100 points × ₹0.50 = ₹50

export function pointsToRupees(points: number): number {
  const safe = Math.max(0, Math.floor(Number(points) || 0));
  return roundRupees(safe * LOYALTY_POINT_VALUE_INR);
}

/**
 * Computes maximum whole-rupee loyalty discount a customer can apply on a bill.
 * Customer must hold at least ₹50 worth of points (100 pts) and at least ₹1 remains payable.
 */
export function computeMaxRedeemableInr(
  availablePoints: number,
  billTotalInr: number
): number {
  const safePts = Math.max(0, Math.floor(Number(availablePoints) || 0));
  if (safePts < LOYALTY_MIN_REDEEM_POINTS) return 0;
  const walletWholeRupees = Math.floor(safePts * LOYALTY_POINT_VALUE_INR);
  const maxAllowedByBill = Math.max(0, Math.floor(billTotalInr) - 1);
  return Math.min(walletWholeRupees, maxAllowedByBill);
}

/**
 * Generates a random loyalty reward between 1 and 100 points per completed order payment.
 */
export function generateRandomOrderLoyaltyPoints(): number {
  return Math.floor(Math.random() * 100) + 1;
}

export type TicketUrgency = "green" | "amber" | "red";

export function computeTicketUrgency(
  placedAtIso: string,
  nowMs: number = Date.now()
): { urgency: TicketUrgency; elapsedSeconds: number; formatted: string } {
  const placedMs = new Date(placedAtIso).getTime();
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - placedMs) / 1000));
  const mins = Math.floor(elapsedSeconds / 60);
  const secs = elapsedSeconds % 60;
  const formatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  let urgency: TicketUrgency = "green";
  if (mins >= 10) {
    urgency = "red";
  } else if (mins >= 5) {
    urgency = "amber";
  }

  return { urgency, elapsedSeconds, formatted };
}
