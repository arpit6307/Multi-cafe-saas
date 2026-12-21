"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, MapPin, Navigation } from "lucide-react";
import { getAuthHeaders } from "@/lib/firebase-client";

interface CafePresenceVerifyCardProps {
  cafeId: string;
  tableId: string;
  cafeName: string;
  antiFakeEnabled: boolean;
  verified: boolean;
  hasGeoFence: boolean;
  geoRadiusM: number;
  method?: string | null;
  onVerified: (method: "gps") => void;
}

export function CafePresenceVerifyCard({
  cafeId,
  tableId,
  cafeName,
  antiFakeEnabled,
  verified,
  hasGeoFence,
  geoRadiusM,
  method,
  onVerified,
}: CafePresenceVerifyCardProps) {
  const [checking, setChecking] = useState(false);
  const [distanceNote, setDistanceNote] = useState("");
  const [error, setError] = useState("");
  const autoCheckedKeyRef = useRef<string>("");

  const verifyViaGps = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError("GPS location is not supported in this browser.");
      return;
    }
    setChecking(true);
    setError("");
    setDistanceNote("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const headers = await getAuthHeaders();
          const res = await fetch("/api/orders/verify-presence", {
            method: "POST",
            headers,
            body: JSON.stringify({
              cafe_id: cafeId,
              table_id: tableId,
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Outside cafe GPS geo-fence");
          if (typeof data.distance_m === "number") {
            setDistanceNote(`${data.distance_m}m away`);
          }
          onVerified("gps");
        } catch (err) {
          setError(err instanceof Error ? err.message : "GPS check failed");
        } finally {
          setChecking(false);
        }
      },
      (geoErr) => {
        setChecking(false);
        setError(
          geoErr.message ||
            "Please allow browser Location permission to verify you are inside the cafe."
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [cafeId, tableId, onVerified]);

  // Attempt automatic silent GPS check once per (cafeId, tableId) when GPS Geo-Fence is active
  useEffect(() => {
    if (!antiFakeEnabled || !hasGeoFence || verified || !tableId) return;
    const key = `${cafeId}_${tableId}`;
    if (autoCheckedKeyRef.current === key) return;
    if (typeof navigator === "undefined" || !navigator.permissions) return;

    autoCheckedKeyRef.current = key;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((perm) => {
        if (perm.state === "granted") {
          verifyViaGps();
        }
      })
      .catch(() => {});
  }, [antiFakeEnabled, hasGeoFence, verified, cafeId, tableId, verifyViaGps]);

  if (!antiFakeEnabled || !hasGeoFence || !tableId) return null;

  if (verified) {
    return (
      <div className="rounded-2xl bg-[#10B981]/10 border border-[#10B981]/30 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[#059669]">
        <span className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2.2} />
          <span>
            GPS Verified inside {cafeName}
            {method === "gps" ? " Geo-Fence" : ""}
          </span>
        </span>
        {distanceNote && (
          <span className="font-mono text-[10px] text-[#059669]/80">{distanceNote}</span>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-[#F8F7F4] border border-[#EA580C]/35 p-3.5 space-y-2.5">
      <div className="flex items-start gap-2">
        <Navigation className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" strokeWidth={2} />
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="text-xs font-bold text-[#0F172A]">
              GPS Geo-Fence Active ({geoRadiusM}m)
            </p>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EA580C]/15 text-[#EA580C]">
              IN-CAFE ONLY
            </span>
          </div>
          <p className="text-[11px] text-[#64748B] mt-0.5">
            Tap below to verify your GPS location is within {geoRadiusM}m of{" "}
            {cafeName}. Remote orders outside the cafe are automatically blocked.
          </p>
        </div>
      </div>

      <button
        type="button"
        disabled={checking}
        onClick={verifyViaGps}
        className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-sm"
      >
        <MapPin className="w-4 h-4" />
        {checking
          ? "Checking Cafe GPS..."
          : `Verify My Cafe Location (${geoRadiusM}m)`}
      </button>

      {error && (
        <p className="text-[11px] font-medium text-[#EF4444]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
