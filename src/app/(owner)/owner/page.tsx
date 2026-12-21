"use client";

import React from "react";
import { StaffAuthGate } from "@/components/StaffAuthGate";
import { OwnerPortal } from "@/components/owner/OwnerPortal";

export default function OwnerPage() {
  return (
    <StaffAuthGate portalTitle="Owner Dashboard & Admin" allowedRoles={["owner"]}>
      {(staff, signOutFn) => <OwnerPortal staff={staff} onSignOut={signOutFn} />}
    </StaffAuthGate>
  );
}
