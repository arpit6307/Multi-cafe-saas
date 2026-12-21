import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import {
  getPlatformBillingConfig,
  isCafeSubscriptionActive,
  isPlatformAdmin,
} from "@/lib/platform-billing";
import type {
  CafeConfig,
  CustomerProfile,
  StaffInvite,
  StaffUser,
  SubscriptionRequest,
} from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    if (!isPlatformAdmin(caller.email, caller.uid)) {
      return NextResponse.json(
        { error: "Platform Founder access required." },
        { status: 403 }
      );
    }

    const [config, requests, cafes, customers, staffUsers, staffInvites] =
      await Promise.all([
        getPlatformBillingConfig(db),
        db.listCollection<SubscriptionRequest>("subscription_requests", 200).catch(() => []),
        db.listCollection<CafeConfig>("cafes", 200).catch(() => []),
        db.listCollection<CustomerProfile>("customers", 200).catch(() => []),
        db.listCollection<StaffUser>("staff_users", 200).catch(() => []),
        db.listCollection<StaffInvite>("staff_invites", 200).catch(() => []),
      ]);

    requests.sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
    cafes.sort((a, b) =>
      (b.created_at || b.updated_at || "").localeCompare(
        a.created_at || a.updated_at || ""
      )
    );

    const staffEmails = new Set(
      staffUsers.map((s) => (s.email || "").trim().toLowerCase()).filter(Boolean)
    );
    const eligibleUsers = customers
      .filter((c) => c.email && !staffEmails.has(c.email.trim().toLowerCase()))
      .map((c) => ({
        uid: c.uid || c.id,
        name: c.name || c.email.split("@")[0] || "User",
        email: c.email,
        phone: c.phone || "",
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const pendingOwnerInvites = staffInvites
      .filter((inv) => inv.role === "owner")
      .map((inv) => ({
        id: inv.id,
        email: inv.email,
        name: inv.name,
        cafe_id: inv.cafe_id || "",
        created_at: inv.created_at,
      }));

    const cafeOwners = staffUsers
      .filter((s) => s.role === "owner")
      .map((s) => ({
        uid: s.uid,
        name: s.name,
        email: s.email,
        cafe_id: s.cafe_id || "",
      }));

    const approvedReqs = requests.filter((r) => r.status === "approved");
    const pendingReqs = requests.filter((r) => r.status === "pending");
    const totalRevenueInr = approvedReqs.reduce(
      (sum, r) => sum + (Number(r.amount) || 0),
      0
    );
    const activeCafesCount = cafes.filter((c) => isCafeSubscriptionActive(c)).length;

    return NextResponse.json({
      config,
      requests: requests.map((r) => ({ ...r, pin_hash: undefined })),
      cafes,
      eligibleUsers,
      pendingOwnerInvites,
      cafeOwners,
      summary: {
        totalRevenueInr,
        approvedSubscriptions: approvedReqs.length,
        pendingRequests: pendingReqs.length,
        totalCafes: cafes.length,
        activeCafes: activeCafesCount,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
