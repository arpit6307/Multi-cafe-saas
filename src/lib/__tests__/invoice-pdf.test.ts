import { describe, expect, it } from "vitest";
import {
  buildPrintableInvoiceHtml,
  buildWhatsappInvoiceMessage,
  computeInvoiceData,
  formatRupeesInWords,
} from "../invoice-pdf";
import type { Bill, CafeConfig, Order, Payment } from "../types";

const sampleCafe: CafeConfig = {
  id: "brew-and-co",
  name: "Honey Cafe",
  tagline: "Specialty Coffee & Fresh Kitchen",
  logo_url: "/icon.svg",
  gstin: "09AABCU9603R1ZM",
  gst_rate_pct: 5,
  upi_vpa: "honey@ybl",
  upi_name: "Honey Cafe",
  wifi_name: "HoneyWiFi",
  wifi_pass: "coffee123",
  instagram_handle: "@honeycafe",
  location: "Lucknow",
  contact_email: "honey@cafe.in",
  contact_phone: "+91 9876543210",
  happy_hour_enabled: false,
  happy_hour_discount_pct: 0,
  happy_hour_start: "16:00",
  happy_hour_end: "18:00",
  updated_at: "2026-12-17T12:00:00.000Z",
};

const sampleOrder: Order = {
  id: "ord_1_test",
  cafe_id: "brew-and-co",
  cafe_name: "Honey Cafe",
  order_number: 1,
  table_id: "t1",
  table_label: "TABLE 1",
  qr_token: "t1-token",
  is_takeaway: false,
  token_code: null,
  guest_uid: "g1",
  guest_name: "Akshit Yadav",
  guest_count: 4,
  status: "paid",
  note: "",
  idem_key: "idem1",
  subtotal: 360,
  discount: 0,
  tax: 18,
  total: 378,
  prep_eta_minutes: 5,
  items: [
    {
      id: "oi_1",
      item_id: "cappuccino",
      name: "Cappuccino",
      name_hi: "कैपुचीनो",
      qty: 2,
      options: { size: "Large", extra_price: 20 },
      unit_price: 180,
      line_total: 360,
      station: "coffee",
      status: "served",
    },
  ],
  placed_at: "2026-12-17T12:07:35.148Z",
  confirmed_at: "2026-12-17T12:07:35.148Z",
  preparing_at: null,
  ready_at: null,
  served_at: "2026-12-17T12:09:17.642Z",
  paid_at: "2026-12-17T12:14:00.000Z",
  updated_at: "2026-12-17T12:14:00.000Z",
};

const sampleBill: Bill = {
  id: "bill_1_test",
  cafe_id: "brew-and-co",
  order_id: "ord_1_test",
  table_id: "t1",
  table_label: "TABLE 1",
  guest_uid: "g1",
  invoice_no: "BC-2026-0001",
  subtotal: 360,
  discount: 0,
  tax: 18,
  tip: 0,
  total: 378,
  paid_amount: 378,
  split_ways: 1,
  payers: [
    {
      index: 0,
      label: "Akshit Yadav",
      share_amount: 378,
      tip_share: 0,
      status: "paid",
      payment_id: "pay_1",
    },
  ],
  status: "paid",
  created_at: "2026-12-17T12:07:35.148Z",
  updated_at: "2026-12-17T12:14:00.000Z",
};

const samplePayment: Payment = {
  id: "pay_1",
  cafe_id: "brew-and-co",
  bill_id: "bill_1_test",
  order_id: "ord_1_test",
  order_number: 1,
  table_id: "t1",
  table_label: "TABLE 1",
  guest_uid: "g1",
  payer_index: 0,
  payer_label: "Akshit Yadav",
  amount: 378,
  tip_amount: 0,
  provider: "upi_qr",
  upi_ref: "ORD1-A",
  upi_note: "T1-ORD1",
  upi_url: "upi://pay?pa=honey@ybl&am=378.00",
  status: "confirmed",
  utr_last6: "884210",
  idem_key: "ik1",
  confirmed_by: "Arpit Singh Yadav",
  confirmed_at: "2026-12-17T12:14:00.000Z",
  expires_at: "2026-12-17T12:27:00.000Z",
  created_at: "2026-12-17T12:12:00.000Z",
};

describe("invoice-pdf helpers", () => {
  it("converts INR amounts to Indian English words", () => {
    expect(formatRupeesInWords(378)).toBe("Rupees Three Hundred and Seventy Eight Only");
    expect(formatRupeesInWords(1250)).toBe(
      "Rupees One Thousand Two Hundred and Fifty Only"
    );
  });

  it("computes CGST/SGST split, settlement info, and verified stamp state", () => {
    const data = computeInvoiceData({
      order: sampleOrder,
      bill: sampleBill,
      cafe: sampleCafe,
      payments: [samplePayment],
    });
    expect(data.invoiceNo).toBe("BC-2026-0001");
    expect(data.cgstRatePct).toBe(2.5);
    expect(data.sgstRatePct).toBe(2.5);
    expect(data.cgstAmount).toBe(9);
    expect(data.sgstAmount).toBe(9);
    expect(data.isFullyPaid).toBe(true);
    expect(data.paymentLines[0]?.confirmedBy).toBe("Arpit Singh Yadav");
    expect(data.paymentLines[0]?.utr).toBe("UTR ••884210");
  });

  it("renders self-contained printable A4 HTML and WhatsApp bill summary", () => {
    const data = computeInvoiceData({
      order: sampleOrder,
      bill: sampleBill,
      cafe: sampleCafe,
      payments: [samplePayment],
    });
    const html = buildPrintableInvoiceHtml(data, "data:image/png;base64,test");
    expect(html).toContain("GST Tax Invoice");
    expect(html).toContain("BC-2026-0001");
    expect(html).toContain("Cappuccino");
    expect(html).toContain("CGST (2.5%)");
    expect(html).toContain("VERIFIED PAID");

    const wa = buildWhatsappInvoiceMessage({
      order: sampleOrder,
      bill: sampleBill,
      cafe: sampleCafe,
      payments: [samplePayment],
    });
    expect(wa).toContain("*Honey Cafe*");
    expect(wa).toContain("Cappuccino ×2");
    expect(wa).toContain("*Grand Total: ₹378*");
  });
});
