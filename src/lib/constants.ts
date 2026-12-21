import type { MenuCategory } from "./types";

export const DEFAULT_CAFE_ID = "brew-and-co";

export const INITIAL_MENU_CATEGORIES: MenuCategory[] = [
  {
    id: "coffee",
    name: "Coffee",
    name_hi: "कॉफ़ी",
    station: "coffee",
    sort_order: 1,
  },
  {
    id: "cold",
    name: "Cold",
    name_hi: "कोल्ड ड्रिंक्स",
    station: "cold",
    sort_order: 2,
  },
  {
    id: "bites",
    name: "Bites",
    name_hi: "स्नैक्स",
    station: "kitchen",
    sort_order: 3,
  },
  {
    id: "bakery",
    name: "Bakery",
    name_hi: "बेकरी",
    station: "bakery",
    sort_order: 4,
  },
];
