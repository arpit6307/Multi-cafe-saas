"use client";

import React from "react";
import { StaffAuthGate } from "@/components/StaffAuthGate";
import { StaffPortal } from "@/components/staff/StaffPortal";

export default function StaffPage() {
  return (
    <StaffAuthGate portalTitle="Staff Tablet" allowedRoles={["owner", "waiter"]}>
      {(staff, signOutFn) => <StaffPortal staff={staff} onSignOut={signOutFn} />}
    </StaffAuthGate>
  );
}
