import type { FirestoreServerClient } from "./firebase-server";
import type {
  CafeConfig,
  PlatformBillingConfig,
  PlatformPlan,
  SubscriptionPlanId,
} from "./types";

export const PLATFORM_ADMIN_EMAILS = new Set<string>([
  "arpitsinghyadav56@gmail.com",
  ...(process.env.NEXT_PUBLIC_PLATFORM_ADMIN_EMAIL
    ? [process.env.NEXT_PUBLIC_PLATFORM_ADMIN_EMAIL.trim().toLowerCase()]
    : []),
]);

export const PLATFORM_ADMIN_UIDS = new Set<string>([
  "CuZ42KZZtjZ99WohUdYRVmVPIS83",
]);

export function isPlatformAdmin(
  email?: string | null,
  uid?: string | null
): boolean {
  if (uid && PLATFORM_ADMIN_UIDS.has(uid)) return true;
  if (email && PLATFORM_ADMIN_EMAILS.has(email.trim().toLowerCase())) {
    return true;
  }
  return false;
}

export const DEFAULT_PLATFORM_PLANS: PlatformPlan[] = [
  {
    id: "starter",
    name: "Starter Plan",
    price_inr: 999,
    duration_days: 30,
    max_tables: 10,
    max_staff: 5,
    tagline: "Perfect for boutique cafes & food counters",
    features: [
      "Up to 10 QR Tables & Takeaway counters",
      "Up to 5 Staff & Kitchen accounts",
      "Live Kitchen Display & Waiter Alerts",
      "Direct Merchant UPI & GST Bills",
    ],
  },
  {
    id: "pro",
    name: "Pro Cafe Plan",
    price_inr: 1999,
    duration_days: 30,
    max_tables: 200,
    max_staff: 50,
    popular: true,
    tagline: "Full automation, unlimited growth & WhatsApp CRM",
    features: [
      "Unlimited QR Tables & Staff accounts",
      "Customer Directory, Regularity & Visit Analytics",
      "1-Click WhatsApp Offer Campaigns",
      "Paytm CSV Settlement Reconciliation",
    ],
  },
  {
    id: "annual",
    name: "Annual License",
    price_inr: 14999,
    duration_days: 365,
    max_tables: 500,
    max_staff: 100,
    tagline: "Save 37% with full-year priority cafe license",
    features: [
      "Full Pro features for 365 days",
      "Unlimited QR Tables, Menu Items & Staff",
      "Custom Cafe Branding on Bills & QRs",
      "Priority Founder Support & Upgrades",
    ],
  },
];

export const DEFAULT_PLATFORM_BILLING: PlatformBillingConfig = {
  id: "billing",
  platform_name: "Smart Cafe SaaS",
  platform_upi_vpa: "",
  platform_upi_name: "Arpit Singh Yadav",
  support_whatsapp: "",
  plans: DEFAULT_PLATFORM_PLANS,
  updated_at: "2026-12-14T00:00:00.000Z",
};

export async function getPlatformBillingConfig(
  db: FirestoreServerClient
): Promise<PlatformBillingConfig> {
  const existing = await db
    .getDoc<PlatformBillingConfig>("platform_config", "billing")
    .catch(() => null);
  if (!existing) return DEFAULT_PLATFORM_BILLING;
  return {
    ...DEFAULT_PLATFORM_BILLING,
    ...existing,
    plans:
      Array.isArray(existing.plans) && existing.plans.length > 0
        ? existing.plans
        : DEFAULT_PLATFORM_PLANS,
  };
}

export function findPlatformPlan(
  config: PlatformBillingConfig,
  planId: SubscriptionPlanId | string
): PlatformPlan | null {
  return config.plans.find((p) => p.id === planId) ?? null;
}

export function slugifyCafeId(cafeName: string): string {
  const slug = cafeName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 20);
  const rand = Math.random().toString(36).slice(2, 6);
  return `cafe-${slug || "shop"}-${rand}`;
}

export function isCafeSubscriptionActive(cafe: CafeConfig | null): boolean {
  if (!cafe) return false;
  if (
    cafe.subscription_status === "expired" ||
    cafe.subscription_status === "suspended"
  ) {
    return false;
  }
  if (cafe.subscription_expires_at) {
    const expMs = new Date(cafe.subscription_expires_at).getTime();
    if (!Number.isNaN(expMs) && expMs < Date.now()) {
      return false;
    }
  }
  return true;
}

export function buildPlatformUpiUri(params: {
  vpa: string;
  payeeName: string;
  amount: number;
  note: string;
}): string {
  const query = new URLSearchParams({
    pa: params.vpa.trim(),
    pn: params.payeeName.trim() || "Smart Cafe SaaS",
    am: String(Math.max(1, Math.round(params.amount))),
    cu: "INR",
    tn: params.note.slice(0, 80),
  });
  return `upi://pay?${query.toString()}`;
}
