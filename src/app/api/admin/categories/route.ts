import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { matchesCafe, requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type { KitchenStation, MenuCategory } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner", "waiter", "kitchen"]);
    const allCategories = await db.listCollection<MenuCategory>("menu_categories", 200);
    const categories = allCategories.filter((c) => matchesCafe(c, staff.cafe_id));
    categories.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    return NextResponse.json({ categories });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      name_hi?: string;
      station?: KitchenStation;
      sort_order?: number;
    };
    if (!body.name?.trim()) {
      return NextResponse.json({ error: "Category name is required" }, { status: 400 });
    }

    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner"]);

    const slug = body.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const baseSlug = slug || `cat-${Date.now().toString(36).slice(-4)}`;
    const id =
      staff.cafe_id === DEFAULT_CAFE_ID
        ? baseSlug
        : `${staff.cafe_id}_${baseSlug}`;
    const station: KitchenStation = ["coffee", "cold", "kitchen", "bakery"].includes(
      body.station || ""
    )
      ? (body.station as KitchenStation)
      : "coffee";

    const allCategories = await db.listCollection<MenuCategory>("menu_categories", 200);
    const existing = allCategories.filter((c) => matchesCafe(c, staff.cafe_id));
    const category: MenuCategory = {
      id,
      cafe_id: staff.cafe_id,
      name: body.name.trim().slice(0, 60),
      name_hi: (body.name_hi?.trim() || body.name.trim()).slice(0, 80),
      station,
      sort_order: Number(body.sort_order) || existing.length + 1,
    };

    await db.setDoc("menu_categories", id, { ...category });
    await writeAuditLog(db, staff, "menu_category_create", "menu_categories", id, {
      name: category.name,
      station: category.station,
    });

    return NextResponse.json({ category }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json({ error: "Category id query param required" }, { status: 400 });
    }

    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner"]);

    const existing = await db.getDoc<MenuCategory>("menu_categories", id);
    if (existing && !matchesCafe(existing, staff.cafe_id)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    await db.deleteDoc("menu_categories", id);
    await writeAuditLog(db, staff, "menu_category_delete", "menu_categories", id, {});

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    return apiError(err);
  }
}
