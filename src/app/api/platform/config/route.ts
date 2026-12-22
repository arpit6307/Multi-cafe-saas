import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { fromFirestoreDocument, type FirestoreRestDocument } from "@/lib/firestore-rest";
import {
  DEFAULT_PLATFORM_BILLING,
  getPlatformBillingConfig,
  isPlatformAdmin,
} from "@/lib/platform-billing";
import type { PlatformBillingConfig, PlatformPlan } from "@/lib/types";

const PROJECT_ID =
  (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "")
    .replace(/\\n|\\r/g, "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim() || "cafe-ordering-system-7bf6e";

async function getPublicBillingDoc(): Promise<PlatformBillingConfig> {
  try {
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/platform_config/billing`,
      { cache: "no-store" }
    );
    if (!res.ok) return DEFAULT_PLATFORM_BILLING;
    const raw = (await res.json()) as FirestoreRestDocument;
    const parsed = fromFirestoreDocument<PlatformBillingConfig>(raw);
    return {
      ...DEFAULT_PLATFORM_BILLING,
      ...parsed,
      plans:
        Array.isArray(parsed.plans) && parsed.plans.length > 0
          ? parsed.plans
          : DEFAULT_PLATFORM_BILLING.plans,
    };
  } catch {
    return DEFAULT_PLATFORM_BILLING;
  }
}

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get("authorization") || "";
    if (authHeader.startsWith("Bearer ")) {
      const { db } = await withVerifiedAuth(request);
      const config = await getPlatformBillingConfig(db);
      return NextResponse.json({ config });
    }
    const config = await getPublicBillingDoc();
    return NextResponse.json({ config });
  } catch {
    const config = await getPublicBillingDoc();
    return NextResponse.json({ config });
  }
}

export async function PATCH(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    if (!isPlatformAdmin(caller.email, caller.uid)) {
      return NextResponse.json(
        { error: "Only the Platform Founder can update billing settings." },
        { status: 403 }
      );
    }

    const body = (await request.json()) as Partial<PlatformBillingConfig>;
    const existing = await getPlatformBillingConfig(db);

    const sanitizedPlans: PlatformPlan[] = Array.isArray(body.plans)
      ? body.plans.map((p, idx) => {
          const fallback = existing.plans[idx] ?? existing.plans[0];
          return {
            id: p.id || fallback.id,
            name: (p.name || fallback.name).trim().slice(0, 60),
            price_inr: Math.max(1, Math.round(Number(p.price_inr) || fallback.price_inr)),
            duration_days: Math.max(
              1,
              Math.round(Number(p.duration_days) || fallback.duration_days)
            ),
            max_tables: Math.max(
              1,
              Math.round(Number(p.max_tables) || fallback.max_tables)
            ),
            max_staff: Math.max(
              1,
              Math.round(Number(p.max_staff) || fallback.max_staff)
            ),
            tagline: (p.tagline ?? fallback.tagline).trim().slice(0, 120),
            features: Array.isArray(p.features)
              ? p.features.map((f) => String(f).trim()).filter(Boolean).slice(0, 6)
              : fallback.features,
            popular: Boolean(p.popular),
          };
        })
      : existing.plans;

    const updated: PlatformBillingConfig = {
      id: "billing",
      platform_name: (body.platform_name ?? existing.platform_name).trim().slice(0, 80) || "Smart Cafe SaaS",
      platform_upi_vpa: (body.platform_upi_vpa ?? existing.platform_upi_vpa).trim().slice(0, 80),
      platform_upi_name:
        (body.platform_upi_name ?? existing.platform_upi_name).trim().slice(0, 80) ||
        "Arpit Singh Yadav",
      support_whatsapp: (body.support_whatsapp ?? existing.support_whatsapp)
        .trim()
        .slice(0, 24),
      plans: sanitizedPlans,
      updated_at: new Date().toISOString(),
    };

    await db.setDoc("platform_config", "billing", { ...updated });
    return NextResponse.json({ config: updated });
  } catch (err) {
    return apiError(err);
  }
}
