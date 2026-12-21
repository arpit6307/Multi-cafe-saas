import { NextResponse } from "next/server";
import { apiError, randomToken, withVerifiedAuth } from "@/lib/api-helpers";
import { reconcileTableIfStale } from "@/lib/cafe-security";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { findPlatformPlan, getPlatformBillingConfig } from "@/lib/platform-billing";
import { syncPublicTableSnapshot } from "@/lib/public-table-sync";
import { matchesCafe, requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type { CafeConfig, CafeTable } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner", "waiter"]);
    const rawTables = await db.queryEqual<CafeTable>("tables", "cafe_id", staff.cafe_id, 300);
    const tables = await Promise.all(
      rawTables.map((t) => reconcileTableIfStale(db, t))
    );
    tables.sort((a, b) => (a.number ?? 99) - (b.number ?? 99));
    return NextResponse.json({ tables });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      number?: number;
      label?: string;
      seats?: number;
      is_takeaway?: boolean;
    };

    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner"]);

    const [tables, cafe, billingConfig] = await Promise.all([
      db.queryEqual<CafeTable>("tables", "cafe_id", staff.cafe_id, 300),
      db.getDoc<CafeConfig>("cafes", staff.cafe_id),
      getPlatformBillingConfig(db),
    ]);

    if (cafe?.subscription_plan) {
      const plan = findPlatformPlan(billingConfig, cafe.subscription_plan);
      if (plan && tables.length >= plan.max_tables) {
        return NextResponse.json(
          {
            error: `Your ${plan.name} supports up to ${plan.max_tables} tables. Upgrade to add more.`,
          },
          { status: 403 }
        );
      }
    }

    const maxNum = tables.reduce((m, t) => Math.max(m, t.number || 0), 0);
    const number = typeof body.number === "number" ? body.number : maxNum + 1;
    const isTakeaway = Boolean(body.is_takeaway);
    const prefix = staff.cafe_id === DEFAULT_CAFE_ID ? "" : `${staff.cafe_id}_`;
    const id = isTakeaway
      ? `${prefix}counter_${Date.now().toString(36)}`
      : `${prefix}t${number}`;
    const label = (body.label || (isTakeaway ? "TAKEAWAY" : `TABLE ${number}`)).toUpperCase();
    const token = randomToken(isTakeaway ? "takeaway" : `t${number}`);
    const nowIso = new Date().toISOString();

    const newTable: CafeTable = {
      id,
      cafe_id: staff.cafe_id,
      number,
      label,
      seats: Math.max(0, Number(body.seats) || 4),
      qr_token: token,
      is_active: true,
      is_takeaway: isTakeaway,
      status: "idle",
      active_order_id: null,
      updated_at: nowIso,
    };

    await db.setDoc("tables", id, { ...newTable });
    if (cafe) {
      await syncPublicTableSnapshot(db, newTable, cafe).catch(() => {});
    }
    await writeAuditLog(db, staff, "table_create", "tables", id, { label });

    return NextResponse.json({ table: newTable }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      id: string;
      rotate_token?: boolean;
      reset_idle?: boolean;
      is_active?: boolean;
      seats?: number;
      label?: string;
    };
    if (!body.id) {
      return NextResponse.json({ error: "Table id is required" }, { status: 400 });
    }

    const { caller, db } = await withVerifiedAuth(request);
    const allowedRoles: Array<"owner" | "waiter"> = body.reset_idle
      ? ["owner", "waiter"]
      : ["owner"];
    const staff = await requireStaffMember(db, caller, allowedRoles);

    const existing = await db.getDoc<CafeTable>("tables", body.id);
    if (!existing) {
      return NextResponse.json({ error: "Table not found" }, { status: 404 });
    }
    if (!matchesCafe(existing, staff.cafe_id)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    const nowIso = new Date().toISOString();
    const updates: Record<string, unknown> = { updated_at: nowIso };

    if (body.reset_idle) {
      updates.status = "idle";
      updates.active_order_id = null;
      updates.active_guest_uid = null;
      updates.available_after = null;
    }
    if (body.rotate_token && staff.role === "owner") {
      updates.qr_token = randomToken(
        existing.is_takeaway ? "takeaway" : `t${existing.number}`
      );
    }
    if (typeof body.is_active === "boolean") {
      updates.is_active = body.is_active;
    }
    if (typeof body.seats === "number") {
      updates.seats = Math.max(0, body.seats);
    }
    if (body.label) {
      updates.label = body.label.trim().toUpperCase();
    }

    const updatedTable: CafeTable = { ...existing, ...updates };
    await db.updateFields("tables", existing.id, updates);
    const cafe = await db.getDoc<CafeConfig>("cafes", staff.cafe_id);
    if (cafe) {
      if (body.rotate_token && existing.qr_token !== updatedTable.qr_token) {
        await db.deleteDoc("public_tables", existing.qr_token).catch(() => {});
      }
      await syncPublicTableSnapshot(db, updatedTable, cafe).catch(() => {});
    }
    await writeAuditLog(
      db,
      staff,
      body.rotate_token ? "table_qr_rotate" : "table_update",
      "tables",
      existing.id,
      updates
    );

    return NextResponse.json({ table: updatedTable });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json({ error: "Table id query param required" }, { status: 400 });
    }

    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner"]);

    const existing = await db.getDoc<CafeTable>("tables", id);
    if (!existing) {
      return NextResponse.json({ error: "Table not found" }, { status: 404 });
    }
    if (!matchesCafe(existing, staff.cafe_id)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    await db.deleteDoc("tables", id);
    await db.deleteDoc("public_tables", existing.qr_token).catch(() => {});
    await writeAuditLog(db, staff, "table_delete", "tables", id, {
      label: existing.label,
    });

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    return apiError(err);
  }
}
