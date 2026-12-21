"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, ImageUp, QrCode, RefreshCw, X } from "lucide-react";

interface QrScannerModalProps {
  onClose: () => void;
  onDetected: (token: string) => void;
}

export function extractTableTokenFromQr(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return "";

  try {
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      const url = new URL(trimmed);
      const match = url.pathname.match(/\/t\/([^/?#]+)/);
      if (match?.[1]) return decodeURIComponent(match[1]);
    }
  } catch {
    // ignore URL parse error and fall back to string regex
  }

  const pathMatch = trimmed.match(/\/t\/([^/?#\s]+)/);
  if (pathMatch?.[1]) return decodeURIComponent(pathMatch[1]);

  return trimmed.split(/\s+/)[0] || "";
}

export function QrScannerModal({ onClose, onDetected }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const [cameraError, setCameraError] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [manualToken, setManualToken] = useState("");
  const [restartSeed, setRestartSeed] = useState(0);

  const stopCamera = useCallback(() => {
    window.cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const handleDecoded = useCallback(
    (rawValue: string) => {
      const token = extractTableTokenFromQr(rawValue);
      if (!token) return;
      stopCamera();
      onDetected(token);
    },
    [onDetected, stopCamera]
  );

  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      setCameraError("");
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraError(
          "Camera access is not available in this browser. Upload a QR photo or enter your table token below."
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);

        const scanLoop = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (
            video &&
            canvas &&
            video.readyState === video.HAVE_ENOUGH_DATA &&
            video.videoWidth > 0 &&
            video.videoHeight > 0
          ) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: "dontInvert",
              });
              if (decoded?.data) {
                handleDecoded(decoded.data);
                return;
              }
            }
          }
          rafRef.current = window.requestAnimationFrame(scanLoop);
        };

        rafRef.current = window.requestAnimationFrame(scanLoop);
      } catch {
        if (!cancelled) {
          setCameraError(
            "Camera permission was blocked or no camera was detected. You can upload a QR image or paste the token below."
          );
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [handleDecoded, restartSeed, stopCamera]);

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError("");

    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Unable to read image");
      ctx.drawImage(bitmap, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
        inversionAttempts: "attemptBoth",
      });
      if (!decoded?.data) {
        setCameraError("No valid QR code found in the selected image. Try a clearer photo.");
        return;
      }
      handleDecoded(decoded.data);
    } catch {
      setCameraError("Could not read that image. Please try another QR photo.");
    } finally {
      e.target.value = "";
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Scan table QR code"
    >
      <div className="w-full max-w-md rounded-3xl bg-white text-[#0F172A] border border-slate-900/10 p-5 space-y-4 shadow-2xl animate-sheet-up">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#EA580C]/15 text-[#EA580C] flex items-center justify-center">
              <QrCode className="w-5 h-5" strokeWidth={2} />
            </div>
            <div>
              <p className="mono-label text-[#EA580C]">LIVE TABLE SCANNER</p>
              <h2 className="text-lg font-bold">Scan Table QR Code</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close scanner"
            className="w-10 h-10 rounded-full bg-[#EFECE6] text-[#0F172A] flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" strokeWidth={2} />
          </button>
        </div>

        {/* Live Camera Viewfinder */}
        <div className="relative rounded-2xl overflow-hidden bg-[#0B0D11] aspect-[4/3] flex items-center justify-center border border-slate-900/15">
          <video
            ref={videoRef}
            muted
            playsInline
            className="w-full h-full object-cover"
          />
          <canvas ref={canvasRef} className="hidden" />

          {cameraActive && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-48 h-48 rounded-2xl border-2 border-[#EA580C] shadow-[0_0_0_9999px_rgba(11,13,17,0.5)]" />
            </div>
          )}

          {!cameraActive && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-[#CBD5E1] space-y-2">
              <Camera className="w-8 h-8 text-[#EA580C]" strokeWidth={1.75} />
              <p className="text-xs leading-relaxed">
                {cameraError || "Starting camera for table QR scan..."}
              </p>
              {cameraError && (
                <button
                  type="button"
                  onClick={() => setRestartSeed((s) => s + 1)}
                  className="min-h-[36px] px-3.5 rounded-full bg-[#EA580C] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry Camera
                </button>
              )}
            </div>
          )}
        </div>

        {cameraError && cameraActive && (
          <p className="text-xs text-[#EF4444] bg-[#EF4444]/10 rounded-xl px-3 py-2">
            {cameraError}
          </p>
        )}

        {/* Upload QR Photo Alternative */}
        <div className="flex items-center gap-2">
          <label className="btn-modern flex-1 min-h-[42px] px-4 rounded-xl bg-[#EFECE6] text-xs font-semibold text-[#0F172A] flex items-center justify-center gap-2 cursor-pointer">
            <ImageUp className="w-4 h-4 text-[#EA580C]" />
            <span>Upload QR Photo</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />
          </label>
        </div>

        {/* Manual Token Entry */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleDecoded(manualToken);
          }}
          className="flex items-center gap-2 pt-1 border-t border-slate-900/10"
        >
          <input
            type="text"
            value={manualToken}
            onChange={(e) => setManualToken(e.target.value)}
            placeholder="Or paste table QR token / URL..."
            className="flex-1 min-h-[42px] rounded-xl bg-[#F8F7F4] border border-slate-900/15 px-3.5 text-xs font-mono text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
          />
          <button
            type="submit"
            disabled={!manualToken.trim()}
            className="min-h-[42px] px-4 rounded-xl bg-[#0F172A] text-white text-xs font-semibold disabled:opacity-45 cursor-pointer"
          >
            Select
          </button>
        </form>
      </div>
    </div>
  );
}
