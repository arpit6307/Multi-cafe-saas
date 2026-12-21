import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { matchesCafe, requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type { MenuCategory, MenuItem } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner", "waiter", "kitchen"]);
    const [allItems, allCategories] = await Promise.all([
      db.listCollection<MenuItem>("menu_items", 500),
      db.listCollection<MenuCategory>("menu_categories", 200),
    ]);
    const items = allItems.filter((m) => matchesCafe(m, staff.cafe_id));
    const categories = allCategories.filter((c) => matchesCafe(c, staff.cafe_id));
    items.sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
    categories.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    return NextResponse.json({ items, categories });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<MenuItem>;
    if (!body.name || !body.category_id || typeof body.price !== "number") {
      return NextResponse.json(
        { error: "name, category_id, and numeric price are required" },
        { status: 400 }
      );
    }

    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner"]);

    const slug = body.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const id = `${staff.cafe_id}_${slug || "item"}-${Date.now().toString(36).slice(-4)}`;

    const newItem: MenuItem = {
      id,
      cafe_id: staff.cafe_id,
      category_id: body.category_id,
      station: body.station || "coffee",
      name: body.name.trim(),
      name_hi: (body.name_hi || body.name).trim(),
      desc: (body.desc || "Freshly prepared").trim(),
      desc_hi: (body.desc_hi || body.desc || "ताज़ा तैयार").trim(),
      price: Math.max(1, Math.round(body.price)),
      cost_price: Math.max(0, Math.round(Number(body.cost_price) || body.price * 0.35)),
      happy_hour_eligible: Boolean(body.happy_hour_eligible),
      photo_url: body.photo_url || "",
      illustration_type: body.illustration_type || "cappuccino",
      is_veg: body.is_veg ?? true,
      allergens: Array.isArray(body.allergens) ? body.allergens : [],
      is_available: body.is_available ?? true,
      prep_minutes: Math.max(1, Number(body.prep_minutes) || 5),
      upsell_deal: body.upsell_deal ?? null,
      options: Array.isArray(body.options) ? body.options : [],
      sort_order: Number(body.sort_order) || 50,
    };

    await db.setDoc("menu_items", id, { ...newItem });
    await writeAuditLog(db, staff, "menu_item_create", "menu_items", id, {
      name: newItem.name,
      price: newItem.price,
    });

    return NextResponse.json({ item: newItem }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as Partial<MenuItem> & { id: string };
    if (!body.id) {
      return NextResponse.json({ error: "Menu item id is required" }, { status: 400 });
    }

    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner"]);

    const existing = await db.getDoc<MenuItem>("menu_items", body.id);
    if (!existing) {
      return NextResponse.json({ error: "Menu item not found" }, { status: 404 });
    }
    if (!matchesCafe(existing, staff.cafe_id)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    const updated: MenuItem = {
      ...existing,
      ...body,
      id: existing.id,
      cafe_id: existing.cafe_id || staff.cafe_id,
      price:
        typeof body.price === "number"
          ? Math.max(1, Math.round(body.price))
          : existing.price,
      cost_price:
        typeof body.cost_price === "number"
          ? Math.max(0, Math.round(body.cost_price))
          : existing.cost_price,
    };

    await db.setDoc("menu_items", existing.id, { ...updated });
    await writeAuditLog(db, staff, "menu_item_update", "menu_items", existing.id, {
      name: updated.name,
      price: updated.price,
      is_available: updated.is_available,
    });

    return NextResponse.json({ item: updated });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    const hard = searchParams.get("hard") === "true";
    if (!id) {
      return NextResponse.json({ error: "id query param required" }, { status: 400 });
    }

    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner"]);

    const existing = await db.getDoc<MenuItem>("menu_items", id);
    if (!existing) {
      return NextResponse.json({ error: "Menu item not found" }, { status: 404 });
    }
    if (!matchesCafe(existing, staff.cafe_id)) {
      return NextResponse.json({ error: "Forbidden for this cafe" }, { status: 403 });
    }

    if (hard) {
      await db.deleteDoc("menu_items", id);
      await writeAuditLog(db, staff, "menu_item_delete", "menu_items", id, {});
      return NextResponse.json({ ok: true, id, deleted: true });
    }

    await db.updateFields("menu_items", id, { is_available: false });
    await writeAuditLog(db, staff, "menu_item_soft_delete", "menu_items", id, {});

    return NextResponse.json({ ok: true, id, is_available: false });
  } catch (err) {
    return apiError(err);
  }
}
