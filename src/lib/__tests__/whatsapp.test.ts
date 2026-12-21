import { describe, expect, it } from "vitest";
import { buildWhatsAppOfferUrl, normalizeWhatsAppDigits } from "../whatsapp";

describe("WhatsApp customer offer URL builder", () => {
  it("prepends India country code 91 for 10-digit numbers", () => {
    expect(normalizeWhatsAppDigits("9876543210")).toBe("919876543210");
    expect(normalizeWhatsAppDigits("+91 98765-43210")).toBe("919876543210");
    expect(normalizeWhatsAppDigits("")).toBe("");
  });

  it("builds a pre-filled wa.me link with encoded message", () => {
    const url = buildWhatsAppOfferUrl("9876543210", "Hi! Enjoy 15% OFF with code VIP15.");
    expect(url).toBe(
      "https://wa.me/919876543210?text=Hi!%20Enjoy%2015%25%20OFF%20with%20code%20VIP15."
    );
  });

  it("falls back to wa.me/?text=... when phone is empty", () => {
    const url = buildWhatsAppOfferUrl("", "15% OFF today");
    expect(url).toBe("https://wa.me/?text=15%25%20OFF%20today");
  });
});
