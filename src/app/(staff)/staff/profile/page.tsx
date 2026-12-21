"use client";

import React from "react";
import { StaffAuthGate } from "@/components/StaffAuthGate";
import { StaffProfileShell } from "@/components/profiles/StaffProfileShell";

export default function StaffProfilePage() {
  return (
    <StaffAuthGate portalTitle="Staff Profile" allowedRoles={["owner", "waiter"]}>
      {(staff, signOutFn) => (
        <StaffProfileShell
          staff={staff}
          onSignOut={signOutFn}
          portalHref="/staff"
          portalLabel="Staff Tablet"
          roleTitle="Staff Profile"
          variant="staff"
        />
      )}
    </StaffAuthGate>
  );
}
