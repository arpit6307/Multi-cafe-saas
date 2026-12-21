import type { StaffRole } from "./types";

export type AppRole = "owner" | "staff" | "kitchen" | "customer";

export function staffRoleToAppRole(role: StaffRole): Exclude<AppRole, "customer"> {
  if (role === "owner") return "owner";
  if (role === "kitchen") return "kitchen";
  return "staff";
}

export function getDefaultRouteForRole(role: AppRole): string {
  switch (role) {
    case "owner":
      return "/owner";
    case "staff":
      return "/staff";
    case "kitchen":
      return "/kitchen";
    case "customer":
    default:
      return "/customer";
  }
}

export function getProfileRouteForRole(role: AppRole): string {
  switch (role) {
    case "owner":
      return "/owner/profile";
    case "staff":
      return "/staff/profile";
    case "kitchen":
      return "/kitchen/profile";
    case "customer":
    default:
      return "/customer/profile";
  }
}

export function isPathAllowedForRole(path: string, role: AppRole): boolean {
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  if (path.startsWith("/t/")) return true;
  if (path === "/" || path === "/login") return false;

  if (role === "owner") {
    return (
      path.startsWith("/owner") ||
      path.startsWith("/staff") ||
      path.startsWith("/kitchen") ||
      path.startsWith("/customer")
    );
  }
  if (role === "staff") {
    return (
      path.startsWith("/staff") ||
      path.startsWith("/kitchen")
    );
  }
  if (role === "kitchen") {
    return path.startsWith("/kitchen");
  }
  return path.startsWith("/customer");
}

export function resolvePostLoginRoute(role: AppRole, nextPath?: string | null): string {
  if (nextPath && isPathAllowedForRole(nextPath, role)) {
    return nextPath;
  }
  return getDefaultRouteForRole(role);
}
