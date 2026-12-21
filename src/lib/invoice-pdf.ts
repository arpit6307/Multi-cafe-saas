import QRCode from "qrcode";
import type { Bill, CafeConfig, Order, Payment } from "./types";

export interface InvoiceContext {
  order: Order;
  bill?: Bill | null;
  cafe: CafeConfig;
  payments?: Payment[];
}

export interface ComputedInvoiceData {
  invoiceNo: string;
  orderNumber: number;
  issuedAtFormatted: string;
  cafeName: string;
  cafeTagline: string;
  cafeLogoUrl: string | null;
  cafeAddress: string;
  cafePhone: string;
  cafeEmail: string;
  gstin: string;
  fssaiNote: string;
  tableLabel: string;
  serviceType: string;
  guestName: string;
  guestCount: number;
  items: Array<{
    sno: number;
    name: string;
    detail: string;
    hsn: string;
    qty: number;
    unitPrice: number;
    lineTotal: number;
    isDeal: boolean;
  }>;
  subtotal: number;
  discount: number;
  taxableValue: number;
  gstRatePct: number;
  cgstRatePct: number;
  sgstRatePct: number;
  cgstAmount: number;
  sgstAmount: number;
  totalTax: number;
  tipAmount: number;
  loyaltyDiscount: number;
  loyaltyPointsUsed: number;
  loyaltyPointsAwarded: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  isFullyPaid: boolean;
  statusLabel: string;
  amountInWords: string;
  paymentLines: Array<{
    label: string;
    method: string;
    ref: string;
    utr: string;
    amount: number;
    confirmedBy: string | null;
    status: string;
  }>;
  wifiName: string;
  wifiPass: string;
  verificationText: string;
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigitsToWords(num: number): string {
  if (num === 0) return "";
  if (num < 20) return ONES[num];
  const ten = Math.floor(num / 10);
  const rem = num % 10;
  return rem > 0 ? `${TENS[ten]} ${ONES[rem]}` : TENS[ten];
}

function integerToIndianWords(num: number): string {
  if (num <= 0) return "Zero";
  let n = Math.floor(num);
  const parts: string[] = [];

  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`);

  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);

  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);

  const hundred = Math.floor(n / 100);
  n %= 100;
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);

  if (n > 0) {
    if (parts.length > 0) parts.push("and");
    parts.push(twoDigitsToWords(n));
  }

  return parts.join(" ").trim();
}

export function formatRupeesInWords(amount: number): string {
  const safe = Math.max(0, Number(amount) || 0);
  const rupees = Math.floor(safe);
  const paise = Math.round((safe - rupees) * 100);
  const rupeePart = `Rupees ${integerToIndianWords(rupees)}`;
  if (paise > 0) {
    return `${rupeePart} and ${twoDigitsToWords(paise)} Paise Only`;
  }
  return `${rupeePart} Only`;
}

export function formatInr(amount: number): string {
  const safe = Number(amount) || 0;
  return `₹${safe.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(safe) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function computeInvoiceData({
  order,
  bill,
  cafe,
  payments = [],
}: InvoiceContext): ComputedInvoiceData {
  const activeLines = order.items.filter((i) => i.status !== "cancelled");
  const items = activeLines.map((line, idx) => {
    const optionBits = [
      line.options.size,
      line.options.milk,
      line.options.sugar,
      ...(line.options.addons || []),
    ].filter(Boolean);
    const detailParts = [
      optionBits.length > 0 ? optionBits.join(" · ") : "",
      line.note ? `Note: ${line.note}` : "",
    ].filter(Boolean);

    return {
      sno: idx + 1,
      name: line.name,
      detail: detailParts.join(" | "),
      hsn: "996331",
      qty: line.qty,
      unitPrice: line.unit_price,
      lineTotal: line.line_total,
      isDeal: Boolean(line.is_deal),
    };
  });

  const subtotal = bill?.subtotal ?? order.subtotal;
  const discount = bill?.discount ?? order.discount ?? 0;
  const totalTax = bill?.tax ?? order.tax ?? 0;
  const tipAmount = bill?.tip ?? 0;
  const loyaltyDiscount = bill?.loyalty_discount ?? 0;
  const loyaltyPointsUsed = bill?.loyalty_points_used ?? 0;
  const loyaltyPointsAwarded = bill?.loyalty_points_awarded ?? 0;
  const grandTotal =
    bill?.total ?? Math.max(1, order.total + tipAmount - loyaltyDiscount);

  const gstRatePct = Number(cafe.gst_rate_pct ?? 5);
  const halfRate = Number((gstRatePct / 2).toFixed(2));
  const cgstAmount = Number((totalTax / 2).toFixed(2));
  const sgstAmount = Number((totalTax - cgstAmount).toFixed(2));

  const confirmedPayments = payments.filter((p) => p.status === "confirmed");
  const paidFromOrder = order.status === "paid" ? grandTotal : 0;
  const paidAmount = bill?.paid_amount
    ? bill.paid_amount
    : confirmedPayments.length > 0
      ? confirmedPayments.reduce((s, p) => s + p.amount, 0)
      : paidFromOrder;
  const isFullyPaid =
    bill?.status === "paid" || order.status === "paid" || paidAmount >= grandTotal;
  const balanceDue = Math.max(0, Number((grandTotal - paidAmount).toFixed(2)));

  const statusLabel = isFullyPaid
    ? "PAID IN FULL"
    : paidAmount > 0
      ? "PARTIALLY PAID"
      : "PAYMENT PENDING";

  const invoiceNo =
    bill?.invoice_no ||
    `INV-${new Date(order.placed_at).getFullYear()}-${String(order.order_number).padStart(4, "0")}`;

  const issuedDate = order.paid_at || order.placed_at;
  const issuedAtFormatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(issuedDate));

  const paymentLines =
    confirmedPayments.length > 0
      ? confirmedPayments.map((p) => ({
          label: p.payer_label || order.guest_name,
          method: p.provider === "cash" ? "Cash Counter" : "Paytm / UPI QR",
          ref: p.upi_ref,
          utr: p.utr_last6 ? `UTR ••${p.utr_last6}` : "",
          amount: p.amount,
          confirmedBy: p.confirmed_by,
          status: "CONFIRMED",
        }))
      : bill?.payers?.length
        ? bill.payers.map((p) => ({
            label: p.label || order.guest_name,
            method: p.status === "paid" ? "Verified Payment" : "Pending",
            ref: invoiceNo,
            utr: "",
            amount: p.share_amount,
            confirmedBy: null,
            status: p.status.toUpperCase(),
          }))
        : [
            {
              label: order.guest_name,
              method: isFullyPaid ? "Verified Settlement" : "Pay at Counter / UPI",
              ref: invoiceNo,
              utr: "",
              amount: grandTotal,
              confirmedBy: null,
              status: isFullyPaid ? "PAID" : "PENDING",
            },
          ];

  const cafeLogoUrl =
    cafe.logo_url && cafe.logo_url !== "/icon.svg"
      ? cafe.logo_url.startsWith("/") && typeof window !== "undefined"
        ? `${window.location.origin}${cafe.logo_url}`
        : cafe.logo_url
      : null;

  const verificationText = [
    `INVOICE:${invoiceNo}`,
    `CAFE:${cafe.name}`,
    `GSTIN:${cafe.gstin || "NA"}`,
    `ORDER:#${order.order_number}`,
    `TOTAL:INR ${grandTotal}`,
    `STATUS:${statusLabel}`,
  ].join("|");

  return {
    invoiceNo,
    orderNumber: order.order_number,
    issuedAtFormatted: `${issuedAtFormatted} IST`,
    cafeName: cafe.name || "Smart Cafe",
    cafeTagline: cafe.tagline || "Specialty Coffee & Fresh Kitchen",
    cafeLogoUrl,
    cafeAddress: cafe.location || "Dine-in · Takeaway Counter · Bar & Kitchen",
    cafePhone: cafe.contact_phone || "",
    cafeEmail: cafe.contact_email || "",
    gstin: cafe.gstin || "Registered Restaurant",
    fssaiNote: "SAC 996331 · Restaurant & Cafe Services",
    tableLabel: order.table_label,
    serviceType: order.is_takeaway
      ? `Takeaway ${order.token_code ? `Token ${order.token_code}` : ""}`.trim()
      : `Dine-In · ${order.table_label}`,
    guestName: order.guest_name || "Valued Guest",
    guestCount: order.guest_count || 1,
    items,
    subtotal,
    discount,
    taxableValue: subtotal,
    gstRatePct,
    cgstRatePct: halfRate,
    sgstRatePct: halfRate,
    cgstAmount,
    sgstAmount,
    totalTax,
    tipAmount,
    loyaltyDiscount,
    loyaltyPointsUsed,
    loyaltyPointsAwarded,
    grandTotal,
    paidAmount,
    balanceDue,
    isFullyPaid,
    statusLabel,
    amountInWords: formatRupeesInWords(grandTotal),
    paymentLines,
    wifiName: cafe.wifi_name || "",
    wifiPass: cafe.wifi_pass || "",
    verificationText,
  };
}

export function buildPrintableInvoiceHtml(
  data: ComputedInvoiceData,
  qrDataUrl: string
): string {
  const itemRowsHtml = data.items
    .map(
      (item) => `
      <tr>
        <td class="col-sno">${item.sno}</td>
        <td class="col-item">
          <div class="item-name">
            ${escapeHtml(item.name)}
            ${item.isDeal ? `<span class="deal-pill">COMBO DEAL</span>` : ""}
          </div>
          ${item.detail ? `<div class="item-detail">${escapeHtml(item.detail)}</div>` : ""}
        </td>
        <td class="col-hsn">${escapeHtml(item.hsn)}</td>
        <td class="col-qty">${item.qty}</td>
        <td class="col-rate">${escapeHtml(formatInr(item.unitPrice))}</td>
        <td class="col-amt">${escapeHtml(formatInr(item.lineTotal))}</td>
      </tr>`
    )
    .join("");

  const paymentRowsHtml = data.paymentLines
    .map(
      (p) => `
      <div class="pay-row">
        <div>
          <strong>${escapeHtml(p.label)}</strong> · ${escapeHtml(p.method)}
          <div class="pay-sub">
            Ref: ${escapeHtml(p.ref)}${p.utr ? ` · ${escapeHtml(p.utr)}` : ""}${p.confirmedBy ? ` · Verified by ${escapeHtml(p.confirmedBy)}` : ""}
          </div>
        </div>
        <div class="pay-amt">${escapeHtml(formatInr(p.amount))}</div>
      </div>`
    )
    .join("");

  const logoBlock = data.cafeLogoUrl
    ? `<img src="${escapeHtml(data.cafeLogoUrl)}" alt="${escapeHtml(data.cafeName)}" class="brand-logo" />`
    : `<div class="brand-monogram">${escapeHtml(data.cafeName.slice(0, 1).toUpperCase())}</div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(data.cafeName)} — Tax Invoice ${escapeHtml(data.invoiceNo)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      margin: 0;
      padding: 0;
      background: #f3efe9;
      color: #1c1612;
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 12px;
      line-height: 1.45;
    }
    .sheet {
      max-width: 790px;
      margin: 14px auto;
      background: #ffffff;
      border: 1px solid #e4d8c8;
      border-radius: 14px;
      overflow: hidden;
      box-shadow: 0 18px 45px rgba(20, 16, 13, 0.1);
    }
    .top-stripe {
      height: 7px;
      background: linear-gradient(90deg, #14100d 0%, #f26b2c 55%, #e8a93b 100%);
    }
    .header {
      background: #14100d;
      color: #fcf8f2;
      padding: 22px 26px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
    }
    .brand-wrap {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .brand-logo {
      width: 58px;
      height: 58px;
      border-radius: 12px;
      object-fit: cover;
      border: 2px solid rgba(242, 107, 44, 0.55);
      background: #211a15;
    }
    .brand-monogram {
      width: 58px;
      height: 58px;
      border-radius: 12px;
      background: #f26b2c;
      color: #ffffff;
      font-size: 26px;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .cafe-title {
      margin: 0;
      font-size: 22px;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #ffffff;
    }
    .cafe-tag {
      margin: 2px 0 6px;
      font-size: 11px;
      color: #d7be9e;
    }
    .cafe-meta {
      font-size: 10.5px;
      color: #c9b59c;
      line-height: 1.5;
    }
    .doc-badge-box {
      text-align: right;
      min-width: 195px;
    }
    .tax-label {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #f26b2c;
      background: rgba(242, 107, 44, 0.15);
      border: 1px solid rgba(242, 107, 44, 0.45);
      padding: 4px 10px;
      border-radius: 999px;
      margin-bottom: 8px;
    }
    .inv-no {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 15px;
      font-weight: 700;
      color: #ffffff;
    }
    .inv-sub {
      font-size: 11px;
      color: #c9b59c;
      margin-top: 2px;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      padding: 16px 26px;
      background: #faf5ee;
      border-bottom: 1px solid #eadfcb;
    }
    .meta-card {
      background: #ffffff;
      border: 1px solid #eadfcb;
      border-radius: 10px;
      padding: 10px 12px;
    }
    .meta-k {
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.09em;
      color: #7c6756;
      margin-bottom: 4px;
    }
    .meta-v {
      font-size: 12.5px;
      font-weight: 700;
      color: #1c1612;
    }
    .meta-sub {
      font-size: 10.5px;
      color: #6e5b4b;
      margin-top: 2px;
    }
    .status-pill {
      display: inline-block;
      margin-top: 2px;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.06em;
    }
    .status-paid {
      background: #e3f1dc;
      color: #2c6623;
      border: 1px solid #a8d297;
    }
    .status-pending {
      background: #fdf0d5;
      color: #966509;
      border: 1px solid #ecc67b;
    }
    .body-pad {
      padding: 18px 26px 22px;
    }
    table.items {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 18px;
    }
    table.items thead th {
      background: #1c1612;
      color: #fcf8f2;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      padding: 9px 10px;
      text-align: left;
    }
    table.items thead th:first-child {
      border-top-left-radius: 8px;
    }
    table.items thead th:last-child {
      border-top-right-radius: 8px;
    }
    table.items th.col-hsn,
    table.items td.col-hsn,
    table.items th.col-qty,
    table.items td.col-qty {
      text-align: center;
    }
    table.items th.col-rate,
    table.items td.col-rate,
    table.items th.col-amt,
    table.items td.col-amt {
      text-align: right;
    }
    table.items tbody td {
      padding: 10px;
      border-bottom: 1px solid #efe7db;
      vertical-align: top;
    }
    table.items tbody tr:nth-child(even) {
      background: #fcfaf6;
    }
    .col-sno {
      width: 34px;
      color: #7c6756;
      font-weight: 600;
    }
    .col-hsn {
      width: 74px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 10.5px;
      color: #6e5b4b;
    }
    .col-qty {
      width: 48px;
      font-weight: 700;
    }
    .col-rate,
    .col-amt {
      width: 92px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .col-amt {
      font-weight: 700;
    }
    .item-name {
      font-weight: 700;
      color: #1c1612;
      font-size: 12.5px;
    }
    .deal-pill {
      display: inline-block;
      margin-left: 6px;
      padding: 1px 6px;
      border-radius: 999px;
      background: #fff0e6;
      color: #d14e13;
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 0.05em;
    }
    .item-detail {
      font-size: 10.5px;
      color: #6e5b4b;
      margin-top: 2px;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: 1.15fr 0.95fr;
      gap: 18px;
      align-items: start;
    }
    .left-panel {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .box {
      border: 1px solid #eadfcb;
      border-radius: 10px;
      padding: 12px 14px;
      background: #fcfaf6;
    }
    .box-title {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.09em;
      color: #7c6756;
      margin: 0 0 8px;
    }
    .pay-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
      padding: 5px 0;
      border-bottom: 1px dashed #e6d8c5;
      font-size: 11px;
    }
    .pay-row:last-child {
      border-bottom: none;
      padding-bottom: 0;
    }
    .pay-sub {
      font-size: 10px;
      color: #6e5b4b;
      margin-top: 1px;
    }
    .pay-amt {
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .qr-box {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .qr-img {
      width: 72px;
      height: 72px;
      border-radius: 8px;
      border: 1px solid #dfd1be;
      background: #ffffff;
      padding: 3px;
      flex-shrink: 0;
    }
    .totals-box {
      border: 1.5px solid #1c1612;
      border-radius: 12px;
      padding: 14px 16px;
      background: #fffdfb;
      position: relative;
    }
    .total-line {
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      padding: 4px 0;
      color: #5b493a;
    }
    .total-line.savings {
      color: #2c6623;
      font-weight: 600;
    }
    .total-line.grand {
      margin-top: 8px;
      padding-top: 10px;
      border-top: 1.5px dashed #d3c2ab;
      font-size: 17px;
      font-weight: 800;
      color: #14100d;
      align-items: baseline;
    }
    .total-line.grand span:last-child {
      color: #f26b2c;
      font-size: 20px;
    }
    .words-box {
      margin-top: 10px;
      padding: 8px 10px;
      border-radius: 8px;
      background: #faf5ee;
      font-size: 10.5px;
      color: #5b493a;
    }
    .words-box strong {
      display: block;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #7c6756;
      margin-bottom: 2px;
    }
    .stamp {
      display: inline-block;
      margin-top: 10px;
      padding: 4px 12px;
      border: 2px solid #2c6623;
      color: #2c6623;
      border-radius: 6px;
      font-size: 10px;
      font-weight: 900;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      transform: rotate(-3deg);
    }
    .footer {
      border-top: 1px solid #eadfcb;
      background: #faf5ee;
      padding: 14px 26px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      font-size: 10.5px;
      color: #6e5b4b;
    }
    .sig-box {
      text-align: right;
    }
    .sig-name {
      font-weight: 800;
      color: #1c1612;
      font-size: 11px;
    }
    @media print {
      body {
        background: #ffffff;
      }
      .sheet {
        margin: 0;
        border: none;
        border-radius: 0;
        box-shadow: none;
        max-width: 100%;
      }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="top-stripe"></div>
    <header class="header">
      <div class="brand-wrap">
        ${logoBlock}
        <div>
          <h1 class="cafe-title">${escapeHtml(data.cafeName)}</h1>
          <p class="cafe-tag">${escapeHtml(data.cafeTagline)}</p>
          <div class="cafe-meta">
            <div>${escapeHtml(data.cafeAddress)}</div>
            <div>
              ${data.cafePhone ? `Ph: ${escapeHtml(data.cafePhone)}` : ""}
              ${data.cafePhone && data.cafeEmail ? " · " : ""}
              ${data.cafeEmail ? `Email: ${escapeHtml(data.cafeEmail)}` : ""}
            </div>
            <div><strong>GSTIN:</strong> ${escapeHtml(data.gstin)} · ${escapeHtml(data.fssaiNote)}</div>
          </div>
        </div>
      </div>
      <div class="doc-badge-box">
        <div class="tax-label">GST Tax Invoice</div>
        <div class="inv-no">${escapeHtml(data.invoiceNo)}</div>
        <div class="inv-sub">Order #${data.orderNumber}</div>
        <div class="inv-sub">${escapeHtml(data.issuedAtFormatted)}</div>
      </div>
    </header>

    <section class="meta-grid">
      <div class="meta-card">
        <div class="meta-k">Billed To</div>
        <div class="meta-v">${escapeHtml(data.guestName)}</div>
        <div class="meta-sub">${data.guestCount} Guest${data.guestCount > 1 ? "s" : ""}</div>
      </div>
      <div class="meta-card">
        <div class="meta-k">Service &amp; Table</div>
        <div class="meta-v">${escapeHtml(data.serviceType)}</div>
        <div class="meta-sub">Smart QR Table Ordering</div>
      </div>
      <div class="meta-card">
        <div class="meta-k">Payment Status</div>
        <div>
          <span class="status-pill ${data.isFullyPaid ? "status-paid" : "status-pending"}">
            ${escapeHtml(data.statusLabel)}
          </span>
        </div>
        <div class="meta-sub">
          Paid: ${escapeHtml(formatInr(data.paidAmount))} · Due: ${escapeHtml(formatInr(data.balanceDue))}
        </div>
      </div>
    </section>

    <div class="body-pad">
      <table class="items">
        <thead>
          <tr>
            <th>#</th>
            <th>Item Description</th>
            <th class="col-hsn">SAC</th>
            <th class="col-qty">Qty</th>
            <th class="col-rate">Rate</th>
            <th class="col-amt">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${itemRowsHtml}
        </tbody>
      </table>

      <div class="summary-grid">
        <div class="left-panel">
          <div class="box">
            <h3 class="box-title">Payment &amp; Settlement Breakdown</h3>
            ${paymentRowsHtml}
          </div>

          <div class="box qr-box">
            <img src="${qrDataUrl}" alt="Invoice Verification QR" class="qr-img" />
            <div>
              <h3 class="box-title" style="margin-bottom:4px;">Verified Digital GST Invoice</h3>
              <div class="pay-sub" style="line-height:1.45;">
                Scan this QR code to verify invoice <strong>${escapeHtml(data.invoiceNo)}</strong>
                for Order #${data.orderNumber} (${escapeHtml(formatInr(data.grandTotal))}).
              </div>
              ${
                data.wifiName
                  ? `<div class="pay-sub" style="margin-top:5px;">
                      <strong>Guest Wi-Fi:</strong> ${escapeHtml(data.wifiName)}${
                        data.wifiPass ? ` · Pass: ${escapeHtml(data.wifiPass)}` : ""
                      }
                    </div>`
                  : ""
              }
            </div>
          </div>
        </div>

        <div class="totals-box">
          <div class="total-line">
            <span>Taxable Subtotal</span>
            <span>${escapeHtml(formatInr(data.taxableValue))}</span>
          </div>
          ${
            data.discount > 0
              ? `<div class="total-line savings">
                  <span>Combo / Happy Hour Savings</span>
                  <span>−${escapeHtml(formatInr(data.discount))}</span>
                </div>`
              : ""
          }
          <div class="total-line">
            <span>CGST (${data.cgstRatePct}%)</span>
            <span>${escapeHtml(formatInr(data.cgstAmount))}</span>
          </div>
          <div class="total-line">
            <span>SGST (${data.sgstRatePct}%)</span>
            <span>${escapeHtml(formatInr(data.sgstAmount))}</span>
          </div>
          ${
            data.tipAmount > 0
              ? `<div class="total-line">
                  <span>Staff Gratuity / Tip</span>
                  <span>${escapeHtml(formatInr(data.tipAmount))}</span>
                </div>`
              : ""
          }
          ${
            data.loyaltyDiscount > 0
              ? `<div class="total-line savings">
                  <span>Loyalty Points Redeemed (${data.loyaltyPointsUsed} pts)</span>
                  <span>−${escapeHtml(formatInr(data.loyaltyDiscount))}</span>
                </div>`
              : ""
          }
          <div class="total-line grand">
            <span>Grand Total</span>
            <span>${escapeHtml(formatInr(data.grandTotal))}</span>
          </div>

          <div class="words-box">
            <strong>Amount in Words</strong>
            ${escapeHtml(data.amountInWords)}
          </div>

          ${
            data.isFullyPaid
              ? `<div class="stamp">✓ VERIFIED PAID · ${escapeHtml(data.invoiceNo)}</div>`
              : ""
          }
          ${
            data.loyaltyPointsAwarded > 0
              ? `<div class="words-box" style="margin-top:8px;background:#e3f1dc;color:#2c6623;">
                  <strong>Loyalty Points Earned</strong>
                  +${data.loyaltyPointsAwarded} Points credited on this order (₹${(
                    data.loyaltyPointsAwarded * 0.5
                  ).toFixed(2)} value)
                </div>`
              : ""
          }
        </div>
      </div>
    </div>

    <footer class="footer">
      <div>
        <strong style="color:#1c1612;">Thank you for visiting ${escapeHtml(data.cafeName)}!</strong>
        <div>Computer-generated GST Tax Invoice · No physical signature required.</div>
      </div>
      <div class="sig-box">
        <div class="sig-name">For ${escapeHtml(data.cafeName)}</div>
        <div>Authorized Digital Signatory</div>
      </div>
    </footer>
  </div>
</body>
</html>`;
}

export async function generateInvoiceQrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    width: 220,
    margin: 1,
    color: {
      dark: "#14100D",
      light: "#FFFFFF",
    },
    errorCorrectionLevel: "M",
  });
}

/**
 * Opens an isolated print-ready A4 PDF invoice inside a hidden iframe so popup
 * blockers never block it and only the formatted GST invoice prints / exports to PDF.
 */
export async function openPrintablePdfInvoice(ctx: InvoiceContext): Promise<void> {
  const data = computeInvoiceData(ctx);
  const qrDataUrl = await generateInvoiceQrDataUrl(data.verificationText);
  const html = buildPrintableInvoiceHtml(data, qrDataUrl);

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!frameDoc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    window.print();
    return;
  }

  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 2500);
    }
  };

  // Allow any external cafe logo image to finish loading (with safe 900ms cap)
  const imgs = Array.from(frameDoc.images || []);
  if (imgs.length === 0) {
    window.setTimeout(triggerPrint, 120);
    return;
  }

  let printed = false;
  const printOnce = () => {
    if (printed) return;
    printed = true;
    triggerPrint();
  };

  const fallbackTimer = window.setTimeout(printOnce, 900);
  Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          img.onload = () => resolve();
          img.onerror = () => resolve();
        })
    )
  ).then(() => {
    window.clearTimeout(fallbackTimer);
    window.setTimeout(printOnce, 80);
  });
}

export function buildWhatsappInvoiceMessage(ctx: InvoiceContext): string {
  const data = computeInvoiceData(ctx);
  const itemLines = data.items
    .map(
      (item) =>
        `• ${item.name} ×${item.qty} — ${formatInr(item.lineTotal)}${
          item.detail ? ` (${item.detail})` : ""
        }`
    )
    .join("\n");

  return [
    `☕ *${data.cafeName}* — *GST Tax Invoice*`,
    `Invoice: *${data.invoiceNo}* | Order *#${data.orderNumber}*`,
    `Table: ${data.serviceType} | Date: ${data.issuedAtFormatted}`,
    `GSTIN: ${data.gstin}`,
    ``,
    `*Order Items:*`,
    itemLines,
    ``,
    `Subtotal: ${formatInr(data.subtotal)}`,
    ...(data.discount > 0 ? [`Savings: -${formatInr(data.discount)}`] : []),
    `CGST (${data.cgstRatePct}%): ${formatInr(data.cgstAmount)}`,
    `SGST (${data.sgstRatePct}%): ${formatInr(data.sgstAmount)}`,
    ...(data.tipAmount > 0 ? [`Tip: ${formatInr(data.tipAmount)}`] : []),
    ...(data.loyaltyDiscount > 0
      ? [`Loyalty Discount (${data.loyaltyPointsUsed} pts): -${formatInr(data.loyaltyDiscount)}`]
      : []),
    `*Grand Total: ${formatInr(data.grandTotal)}* (${data.statusLabel})`,
    ...(data.loyaltyPointsAwarded > 0
      ? [`🎁 Earned +${data.loyaltyPointsAwarded} Loyalty Points on this order!`]
      : []),
    ``,
    `Thank you for dining with ${data.cafeName}!`,
  ].join("\n");
}
