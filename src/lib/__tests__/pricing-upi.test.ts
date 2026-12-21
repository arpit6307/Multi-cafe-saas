import { describe, expect, it } from "vitest";
import {
  computeItemUnitPrice,
  computeMaxRedeemableInr,
  computeOrderTotals,
  computeSplitShares,
  computeTicketUrgency,
  computeTipAndGrandTotal,
  generateRandomOrderLoyaltyPoints,
  generateUpiRef,
  isHappyHourActive,
  pointsToRupees,
} from "../pricing";
import { hashStaffPin, verifyStaffPin } from "../pin";
import type { CafeConfig, MenuItem } from "../types";
import { buildPaytmUpiUrl } from "../upi";

const TEST_CAFE_CONFIG: CafeConfig = {
  id: "test-cafe",
  name: "Test Cafe",
  tagline: "",
  logo_url: "",
  gstin: "",
  gst_rate_pct: 5,
  wifi_name: "",
  wifi_pass: "",
  instagram_handle: "",
  upi_vpa: "merchant@upi",
  upi_name: "Test Cafe",
  happy_hour_enabled: true,
  happy_hour_discount_pct: 15,
  happy_hour_start: "15:00",
  happy_hour_end: "18:00",
  updated_at: "2026-12-13T10:00:00.000Z",
};

const TEST_CAPPUCCINO: MenuItem = {
  id: "cappuccino",
  category_id: "coffee",
  station: "coffee",
  name: "Cappuccino",
  name_hi: "कैपुचीनो",
  desc: "Double shot, silky milk",
  desc_hi: "डबल शॉट",
  price: 180,
  cost_price: 52,
  happy_hour_eligible: true,
  photo_url: "",
  illustration_type: "cappuccino",
  is_veg: true,
  allergens: ["Dairy"],
  is_available: true,
  prep_minutes: 6,
  upsell_deal: null,
  options: [
    {
      id: "milk-oat",
      type: "milk",
      label: "Oat Milk",
      label_hi: "ओट मिल्क",
      extra_price: 40,
    },
    {
      id: "size-l",
      type: "size",
      label: "Large",
      label_hi: "बड़ा",
      extra_price: 40,
    },
  ],
};

describe("Cafe pricing, GST, split & tip calculations", () => {
  it("computes PDF Page 5 Table 5 sample bill accurately (₹928 + 5% GST = ₹974)", () => {
    const totals = computeOrderTotals(
      [
        { line_total: 360 }, // Cappuccino x2
        { line_total: 220 }, // Cold Coffee
        { line_total: 199 }, // Paneer Sandwich
        { line_total: 149 }, // Choco Brownie
      ],
      5
    );
    expect(totals.subtotal).toBe(928);
    expect(totals.tax).toBe(46);
    expect(totals.total).toBe(974);
  });

  it("splits ₹974 evenly 2 ways into ₹487 + ₹487", () => {
    const shares = computeSplitShares(974, 0, 2, ["Aman", "Riya"]);
    expect(shares).toHaveLength(2);
    expect(shares[0]).toMatchObject({ label: "Aman", share_amount: 487 });
    expect(shares[1]).toMatchObject({ label: "Riya", share_amount: 487 });
  });

  it("handles odd rupee splits (3 ways) with zero rounding loss", () => {
    const shares = computeSplitShares(974, 10, 3);
    const { grandTotal } = computeTipAndGrandTotal(974, 10);
    expect(grandTotal).toBe(974 + 97); // 1071
    const sum = shares.reduce((acc, s) => acc + s.share_amount, 0);
    expect(sum).toBe(grandTotal);

    const oddShares = computeSplitShares(100, 0, 3);
    expect(oddShares.map((s) => s.share_amount)).toEqual([34, 33, 33]);
    expect(oddShares.reduce((a, b) => a + b.share_amount, 0)).toBe(100);
  });

  it("computes option extras and Happy Hour discount cleanly", () => {
    const cappuccino = TEST_CAPPUCCINO;
    // 16:00 IST (10:30 UTC) falls inside 15:00 - 18:00 IST Happy Hour
    const happyDate = new Date("2026-12-13T10:30:00.000Z");
    const normalDate = new Date("2026-12-13T05:30:00.000Z");

    expect(isHappyHourActive(TEST_CAFE_CONFIG, happyDate)).toBe(true);
    expect(isHappyHourActive(TEST_CAFE_CONFIG, normalDate)).toBe(false);

    const normalOat = computeItemUnitPrice(
      cappuccino,
      ["milk-oat", "size-l"],
      TEST_CAFE_CONFIG,
      normalDate
    );
    expect(normalOat.optionsExtra).toBe(80);
    expect(normalOat.discountPerUnit).toBe(0);
    expect(normalOat.unitPrice).toBe(260);

    const happyOat = computeItemUnitPrice(
      cappuccino,
      ["milk-oat"],
      TEST_CAFE_CONFIG,
      happyDate
    );
    expect(happyOat.discountPerUnit).toBe(27); // 15% of 180
    expect(happyOat.unitPrice).toBe(180 - 27 + 40);
  });
});

describe("Paytm UPI link builder & Kitchen ticket urgency", () => {
  it("builds amount-locked UPI deep link matching PDF Page 8 spec", () => {
    const ref = generateUpiRef(214, 0);
    expect(ref).toBe("ORD214-A");

    const url = buildPaytmUpiUrl({
      pa: "brewco@paytm",
      pn: "Brew & Co.",
      am: 487,
      tn: "T5-ORD214",
      tr: ref,
    });

    expect(url.startsWith("upi://pay?")).toBe(true);
    const parsed = new URL(url);
    expect(parsed.searchParams.get("pa")).toBe("brewco@paytm");
    expect(parsed.searchParams.get("am")).toBe("487.00");
    expect(parsed.searchParams.get("cu")).toBe("INR");
    expect(parsed.searchParams.get("tn")).toBe("T5-ORD214");
    expect(parsed.searchParams.get("tr")).toBe("ORD214-A");
  });

  it("classifies KDS ticket timers into green (<5m), amber (5-10m), red (>=10m)", () => {
    const base = Date.UTC(2026, 11, 13, 12, 0, 0);
    expect(
      computeTicketUrgency(new Date(base - 2 * 60_000).toISOString(), base).urgency
    ).toBe("green");
    expect(
      computeTicketUrgency(new Date(base - 7 * 60_000).toISOString(), base).urgency
    ).toBe("amber");
    expect(
      computeTicketUrgency(new Date(base - 11 * 60_000).toISOString(), base).urgency
    ).toBe("red");
  });

  it("hashes and verifies Staff confirmation PINs deterministically", async () => {
    const hash = await hashStaffPin("1234");
    expect(await verifyStaffPin("1234", hash)).toBe(true);
    expect(await verifyStaffPin("9999", hash)).toBe(false);
  });

  it("values loyalty points at 50 paise each, requires ₹50 (100 pts) to redeem, and generates 1–100 order pts", () => {
    expect(pointsToRupees(100)).toBe(50);
    expect(pointsToRupees(101)).toBe(50.5);
    expect(computeMaxRedeemableInr(99, 500)).toBe(0); // under ₹50 threshold
    expect(computeMaxRedeemableInr(100, 500)).toBe(50);
    expect(computeMaxRedeemableInr(1000, 120)).toBe(119); // keeps >= ₹1 payable
    for (let i = 0; i < 40; i++) {
      const pts = generateRandomOrderLoyaltyPoints();
      expect(pts).toBeGreaterThanOrEqual(1);
      expect(pts).toBeLessThanOrEqual(100);
    }
  });
});
