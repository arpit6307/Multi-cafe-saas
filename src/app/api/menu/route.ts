import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { DEFAULT_CAFE_ID } from "@/lib/constants";
import { reconcileTableIfStale } from "@/lib/cafe-security";
import { isHappyHourActive } from "@/lib/pricing";
import { matchesCafe } from "@/lib/staff-auth";
import type { CafeConfig, CafeTable, MenuCategory, MenuItem } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("t")?.trim();
    if (!token) {
      return NextResponse.json({ error: "Missing table token (?t=)" }, { status: 400 });
    }

    const { db } = await withVerifiedAuth(request);

    const matchedTables = await db.queryEqual<CafeTable>("tables", "qr_token", token, 1);
    if (!matchedTables[0] || !matchedTables[0].is_active) {
      return NextResponse.json(
        { error: "Table QR token is invalid or inactive. Please scan table QR again." },
        { status: 404 }
      );
    }

    const table = await reconcileTableIfStale(db, matchedTables[0]);

    const cafeId = table.cafe_id || DEFAULT_CAFE_ID;
    const [cafe, allCategories, allItems] = await Promise.all([
      db.getDoc<CafeConfig>("cafes", cafeId),
      db.listCollection<MenuCategory>("menu_categories", 200),
      db.listCollection<MenuItem>("menu_items", 500),
    ]);

    const categories = allCategories.filter((c) => matchesCafe(c, cafeId));
    const items = allItems.filter((m) => matchesCafe(m, cafeId));

    categories.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    items.sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));

    return NextResponse.json({
      cafe,
      table,
      categories,
      items,
      happyHourActive: cafe ? isHappyHourActive(cafe) : false,
    });
  } catch (err) {
    return apiError(err);
  }
}
