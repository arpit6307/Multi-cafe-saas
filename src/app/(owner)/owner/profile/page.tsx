"use client";

import React from "react";
import { StaffAuthGate } from "@/components/StaffAuthGate";
import { StaffProfileShell } from "@/components/profiles/StaffProfileShell";

export default function OwnerProfilePage() {
  return (
    <StaffAuthGate portalTitle="Owner Profile" allowedRoles={["owner"]}>
      {(staff, signOutFn) => (
        <StaffProfileShell
          staff={staff}
          onSignOut={signOutFn}
          portalHref="/owner"
          portalLabel="Owner Dashboard"
          roleTitle="Owner Profile"
          variant="owner"
        />
      )}
    </StaffAuthGate>
  );
}
