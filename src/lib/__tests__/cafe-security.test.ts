import { describe, expect, it } from "vitest";
import { computeTableAvailability, haversineMeters } from "../cafe-security";

describe("cafe-security helpers", () => {
  it("computes busy, 10s cooldown clearing, and available table states accurately", () => {
    const now = 1_700_000_000_000;

    // Busy for other customer when active_order_id exists
    const busyOther = computeTableAvailability(
      {
        is_takeaway: false,
        status: "eating",
        active_order_id: "ord_1",
        active_guest_uid: "u1",
        available_after: null,
      },
      "u2",
      now
    );
    expect(busyOther.state).toBe("busy_other");
    expect(busyOther.selectable).toBe(false);
    expect(busyOther.badge).toBe("BUSY");

    // Same dining customer can still select own busy table
    const busySelf = computeTableAvailability(
      {
        is_takeaway: false,
        status: "eating",
        active_order_id: "ord_1",
        active_guest_uid: "u1",
        available_after: null,
      },
      "u1",
      now
    );
    expect(busySelf.state).toBe("busy_self");
    expect(busySelf.selectable).toBe(true);

    // 7 seconds left in 10s post-bill cooldown
    const clearing = computeTableAvailability(
      {
        is_takeaway: false,
        status: "idle",
        active_order_id: null,
        active_guest_uid: null,
        available_after: new Date(now + 7000).toISOString(),
      },
      "u2",
      now
    );
    expect(clearing.state).toBe("clearing");
    expect(clearing.cooldownSec).toBe(7);
    expect(clearing.selectable).toBe(false);

    // Available right after 10s cooldown expires
    const available = computeTableAvailability(
      {
        is_takeaway: false,
        status: "idle",
        active_order_id: null,
        active_guest_uid: null,
        available_after: new Date(now - 500).toISOString(),
      },
      "u2",
      now
    );
    expect(available.state).toBe("available");
    expect(available.selectable).toBe(true);
  });

  it("calculates accurate Haversine distance in meters", () => {
    // ~0m for identical points
    expect(haversineMeters(26.8467, 80.9462, 26.8467, 80.9462)).toBe(0);
    // ~1.11km per 0.01 deg latitude
    const d = haversineMeters(26.8467, 80.9462, 26.8567, 80.9462);
    expect(d).toBeGreaterThan(1050);
    expect(d).toBeLessThan(1150);
  });
});
