import { describe, expect, it } from "vitest";
import {
  fromFirestoreDocument,
  toFirestoreFields,
  toFirestoreValue,
} from "../firestore-rest";

describe("Firestore REST serialization helpers", () => {
  it("round-trips nested cafe order objects accurately", () => {
    const sample = {
      order_number: 214,
      total: 974,
      discount: 0,
      is_takeaway: false,
      token_code: null,
      allergens: ["Dairy", "Caffeine"],
      options: {
        milk: "Oat Milk",
        extra_price: 40,
      },
    };

    const fields = toFirestoreFields(sample);
    expect(fields.order_number).toEqual({ integerValue: "214" });
    expect(fields.token_code).toEqual({ nullValue: null });
    expect(toFirestoreValue(12.5)).toEqual({ doubleValue: 12.5 });

    const decoded = fromFirestoreDocument<typeof sample>({
      name: "projects/cafe-ordering-system-7bf6e/databases/(default)/documents/orders/ord_214",
      fields,
    });

    expect(decoded.id).toBe("ord_214");
    expect(decoded.order_number).toBe(214);
    expect(decoded.total).toBe(974);
    expect(decoded.token_code).toBeNull();
    expect(decoded.allergens).toEqual(["Dairy", "Caffeine"]);
    expect(decoded.options).toEqual({ milk: "Oat Milk", extra_price: 40 });
  });
});
