import React, { Suspense } from "react";
import { GuestApp } from "@/components/guest/GuestApp";

async function GuestPageInner({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <GuestApp tableToken={token} />;
}

export default function GuestTablePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh guest-surface flex items-center justify-center p-6 text-sm text-[#64748B]">
          Loading table menu...
        </div>
      }
    >
      <GuestPageInner params={params} />
    </Suspense>
  );
}
