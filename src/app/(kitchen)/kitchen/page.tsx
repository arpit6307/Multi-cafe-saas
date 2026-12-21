"use client";

import React from "react";
import { StaffAuthGate } from "@/components/StaffAuthGate";
import { KitchenPortal } from "@/components/kitchen/KitchenPortal";

export default function KitchenPage() {
  return (
    <StaffAuthGate
      portalTitle="Bar & Kitchen Display"
      allowedRoles={["owner", "kitchen", "waiter"]}
    >
      {(staff, signOutFn) => <KitchenPortal staff={staff} onSignOut={signOutFn} />}
    </StaffAuthGate>
  );
}
