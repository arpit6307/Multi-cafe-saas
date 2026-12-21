import { describe, expect, it } from "vitest";
import {
  getDefaultRouteForRole,
  getProfileRouteForRole,
  isPathAllowedForRole,
  resolvePostLoginRoute,
  staffRoleToAppRole,
} from "../roles";

describe("Unified login role routing & authorization", () => {
  it("maps staff roles to unified AppRole cleanly", () => {
    expect(staffRoleToAppRole("owner")).toBe("owner");
    expect(staffRoleToAppRole("waiter")).toBe("staff");
    expect(staffRoleToAppRole("kitchen")).toBe("kitchen");
  });

  it("returns dedicated home and profile routes for all 4 roles", () => {
    expect(getDefaultRouteForRole("owner")).toBe("/owner");
    expect(getDefaultRouteForRole("staff")).toBe("/staff");
    expect(getDefaultRouteForRole("kitchen")).toBe("/kitchen");
    expect(getDefaultRouteForRole("customer")).toBe("/customer");

    expect(getProfileRouteForRole("owner")).toBe("/owner/profile");
    expect(getProfileRouteForRole("staff")).toBe("/staff/profile");
    expect(getProfileRouteForRole("kitchen")).toBe("/kitchen/profile");
    expect(getProfileRouteForRole("customer")).toBe("/customer/profile");
  });

  it("enforces role boundaries on ?next= redirects and rejects unsafe URLs", () => {
    expect(resolvePostLoginRoute("customer", "/t/abc-123")).toBe("/t/abc-123");
    expect(resolvePostLoginRoute("customer", "/customer/profile")).toBe("/customer/profile");
    expect(resolvePostLoginRoute("customer", "/owner")).toBe("/customer");
    expect(resolvePostLoginRoute("kitchen", "/owner")).toBe("/kitchen");
    expect(resolvePostLoginRoute("kitchen", "/kitchen/profile")).toBe("/kitchen/profile");
    expect(resolvePostLoginRoute("staff", "/staff/profile")).toBe("/staff/profile");
    expect(resolvePostLoginRoute("owner", "/owner/profile")).toBe("/owner/profile");
    expect(isPathAllowedForRole("//evil.com", "owner")).toBe(false);
    expect(isPathAllowedForRole("https://evil.com", "owner")).toBe(false);
  });
});
