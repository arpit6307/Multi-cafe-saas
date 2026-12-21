"use client";

import React from "react";
import { StaffAuthGate } from "@/components/StaffAuthGate";
import { StaffProfileShell } from "@/components/profiles/StaffProfileShell";

export default function KitchenProfilePage() {
  return (
    <StaffAuthGate
      portalTitle="Kitchen Profile"
      allowedRoles={["owner", "kitchen", "waiter"]}
    >
      {(staff, signOutFn) => (
        <StaffProfileShell
          staff={staff}
          onSignOut={signOutFn}
          portalHref="/kitchen"
          portalLabel="Kitchen Display"
          roleTitle="Kitchen Profile"
          variant="kitchen"
        />
      )}
    </StaffAuthGate>
  );
}
