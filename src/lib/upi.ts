import QRCode from "qrcode";

export interface UpiLinkParams {
  pa: string; // Merchant VPA e.g. brewco@paytm
  pn: string; // Merchant display name e.g. Brew & Co.
  am: number; // Amount in INR
  tn: string; // Note e.g. T5-ORD214
  tr: string; // Unique transaction reference e.g. ORD214-A
}

/**
 * Generates an amount-locked Paytm/NPCI UPI deep link matching PDF Page 8.
 */
export function buildPaytmUpiUrl({ pa, pn, am, tn, tr }: UpiLinkParams): string {
  const formattedAmount = am.toFixed(2);
  const params = new URLSearchParams({
    pa: pa.trim(),
    pn: pn.trim(),
    am: formattedAmount,
    cu: "INR",
    tn: tn.trim(),
    tr: tr.trim(),
  });
  return `upi://pay?${params.toString()}`;
}

export async function generateQrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    width: 320,
    margin: 2,
    color: {
      dark: "#14100D",
      light: "#FFFFFF",
    },
    errorCorrectionLevel: "M",
  });
}

export async function generateQrSvg(text: string): Promise<string> {
  return QRCode.toString(text, {
    type: "svg",
    margin: 1,
    color: {
      dark: "#14100D",
      light: "#FFFFFF",
    },
    errorCorrectionLevel: "M",
  });
}
