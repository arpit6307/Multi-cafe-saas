import React, { Suspense } from "react";
import { UnifiedAuthPortal } from "@/components/UnifiedAuthPortal";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh dark-surface flex items-center justify-center p-6 text-sm text-[#94A3B8]">
          Loading login portal...
        </div>
      }
    >
      <UnifiedAuthPortal />
    </Suspense>
  );
}
