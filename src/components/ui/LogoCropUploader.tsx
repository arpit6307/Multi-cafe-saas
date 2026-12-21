"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Camera,
  Check,
  Link2,
  Loader2,
  Move,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { getFirebaseAuth } from "@/lib/firebase-client";

export const CLOUDINARY_CLOUD_NAME = "oio2efzd";
export const CLOUDINARY_UPLOAD_PRESET = "cafe saas";
export const CLOUDINARY_UPLOAD_URL = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`;

interface LogoCropUploaderProps {
  currentLogoUrl?: string;
  cafeName?: string;
  onUploaded: (secureUrl: string) => void | Promise<void>;
  onResetLogo?: () => void | Promise<void>;
}

const VIEWPORT_SIZE = 256;
const EXPORT_SIZE = 512;

export function LogoCropUploader({
  currentLogoUrl,
  cafeName = "Smart Cafe",
  onUploaded,
  onResetLogo,
}: LogoCropUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [shapePreview, setShapePreview] = useState<"rounded" | "circle">("rounded");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [manualUrl, setManualUrl] = useState("");
  const [dragState, setDragState] = useState<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (sourceUrl && sourceUrl.startsWith("blob:")) {
        URL.revokeObjectURL(sourceUrl);
      }
    };
  }, [sourceUrl]);

  function handleSelectFile(file: File | undefined | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setUploadError("Please select a PNG, JPG, or WebP image file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError("Image must be smaller than 10 MB.");
      return;
    }
    setUploadError("");
    const objUrl = URL.createObjectURL(file);
    setSourceUrl(objUrl);
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    setNaturalSize(null);
  }

  function closeCropper() {
    if (uploading) return;
    if (sourceUrl && sourceUrl.startsWith("blob:")) {
      URL.revokeObjectURL(sourceUrl);
    }
    setSourceUrl(null);
    setNaturalSize(null);
    setUploadError("");
  }

  // Base scale so the shorter edge cleanly fills VIEWPORT_SIZE at zoom = 1
  const baseScale = naturalSize
    ? Math.max(
        VIEWPORT_SIZE / (rotation % 180 === 0 ? naturalSize.w : naturalSize.h),
        VIEWPORT_SIZE / (rotation % 180 === 0 ? naturalSize.h : naturalSize.w)
      )
    : 1;

  const displayScale = baseScale * zoom;

  function clampOffset(nextX: number, nextY: number): { x: number; y: number } {
    if (!naturalSize) return { x: nextX, y: nextY };
    const rw = (rotation % 180 === 0 ? naturalSize.w : naturalSize.h) * displayScale;
    const rh = (rotation % 180 === 0 ? naturalSize.h : naturalSize.w) * displayScale;
    const maxX = Math.max(0, (rw - VIEWPORT_SIZE) / 2);
    const maxY = Math.max(0, (rh - VIEWPORT_SIZE) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, nextX)),
      y: Math.max(-maxY, Math.min(maxY, nextY)),
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragState({
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    });
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragState) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    setOffset(clampOffset(dragState.origX + dx, dragState.origY + dy));
  }

  function handlePointerUp() {
    setDragState(null);
  }

  async function handleCropAndUpload() {
    if (!imgRef.current || !naturalSize || uploading) return;
    setUploading(true);
    setUploadError("");

    try {
      const canvas = document.createElement("canvas");
      canvas.width = EXPORT_SIZE;
      canvas.height = EXPORT_SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable");

      const ratio = EXPORT_SIZE / VIEWPORT_SIZE;
      ctx.clearRect(0, 0, EXPORT_SIZE, EXPORT_SIZE);
      ctx.save();
      ctx.translate(
        EXPORT_SIZE / 2 + offset.x * ratio,
        EXPORT_SIZE / 2 + offset.y * ratio
      );
      ctx.rotate((rotation * Math.PI) / 180);
      const drawW = naturalSize.w * displayScale * ratio;
      const drawH = naturalSize.h * displayScale * ratio;
      ctx.drawImage(imgRef.current, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => {
            if (b) {
              resolve(b);
            } else {
              canvas.toBlob(
                (png) =>
                  png ? resolve(png) : reject(new Error("Failed to encode cropped image")),
                "image/png",
                0.92
              );
            }
          },
          "image/webp",
          0.9
        );
      });

      const ext = blob.type === "image/webp" ? "webp" : "png";
      const fileName = `cafe-logo-${Date.now()}.${ext}`;
      let secureUrl: string | undefined;

      // 1. Direct unsigned Cloudinary upload from browser
      try {
        const directForm = new FormData();
        directForm.append("file", blob, fileName);
        directForm.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

        const res = await fetch(CLOUDINARY_UPLOAD_URL, {
          method: "POST",
          body: directForm,
          signal: AbortSignal.timeout(7000),
        });
        const json = (await res.json()) as {
          secure_url?: string;
          error?: { message?: string };
        };
        if (res.ok && json.secure_url) {
          secureUrl = json.secure_url;
        } else if (res.status >= 400 && res.status < 500) {
          throw new Error(
            json.error?.message || "Cloudinary rejected upload (check preset 'cafe saas')."
          );
        }
      } catch (directErr) {
        // Only abort if Cloudinary explicitly returned a 4xx validation error;
        // network/CORS/extension blocks fall through cleanly to our server proxy.
        if (
          directErr instanceof Error &&
          directErr.message.includes("Cloudinary rejected upload")
        ) {
          throw directErr;
        }
      }

      // 2. Resilient Next.js API proxy fallback if browser->Cloudinary was blocked/timed out
      if (!secureUrl) {
        const user = getFirebaseAuth().currentUser;
        if (!user) {
          throw new Error(
            "Network blocked direct Cloudinary upload. Sign in again and retry."
          );
        }
        const token = await user.getIdToken();
        const proxyForm = new FormData();
        proxyForm.append("file", blob, fileName);

        const proxyRes = await fetch("/api/upload/logo", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: proxyForm,
        });
        const proxyJson = (await proxyRes.json()) as {
          secure_url?: string;
          error?: string;
        };
        if (!proxyRes.ok || !proxyJson.secure_url) {
          throw new Error(
            proxyJson.error ||
              "Could not reach Cloudinary. Please check your internet connection and retry."
          );
        }
        secureUrl = proxyJson.secure_url;
      }

      await onUploaded(secureUrl);
      closeCropper();
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : "Logo upload failed";
      setUploadError(
        rawMsg === "Failed to fetch"
          ? "Network connection interrupted while uploading logo. Please verify internet and click Crop & Save again."
          : rawMsg
      );
    } finally {
      setUploading(false);
    }
  }

  const hasCustomLogo = Boolean(currentLogoUrl && currentLogoUrl !== "/icon.svg");

  return (
    <div className="space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          handleSelectFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <div className="rounded-2xl bg-[#0B0D11] border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 rounded-2xl bg-[#141821] border border-white/10 overflow-hidden flex items-center justify-center shrink-0 shadow-inner">
            {hasCustomLogo ? (
              <Image
                src={currentLogoUrl!}
                alt={`${cafeName} logo`}
                width={64}
                height={64}
                unoptimized
                className="w-full h-full object-cover"
              />
            ) : (
              <Camera className="w-6 h-6 text-[#EA580C]" strokeWidth={1.75} />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#F8FAFC] flex items-center gap-1.5">
              Cafe Brand Logo
              <span className="px-2 py-0.5 rounded-full bg-[#EA580C]/15 border border-[#EA580C]/30 text-[#FB923C] text-[10px] font-bold uppercase">
                Cloudinary CDN
              </span>
            </p>
            <p className="text-xs text-[#94A3B8] mt-0.5 truncate">
              {hasCustomLogo
                ? "Active across Header, Footer, Customer Menu & Table QRs"
                : "Upload & crop a square logo to brand your entire cafe webapp"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#DC4A05] hover:to-[#EA580C] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-[0_6px_16px_-6px_rgba(234,88,12,0.5)] transition"
          >
            <Upload className="w-3.5 h-3.5" />
            {hasCustomLogo ? "Change & Crop Logo" : "Upload & Crop Logo"}
          </button>
          <button
            type="button"
            onClick={() => setShowUrlInput((v) => !v)}
            className="min-h-[40px] px-3 rounded-xl bg-[#141821] border border-white/10 text-xs font-semibold text-[#F8FAFC] hover:bg-[#1C2230] flex items-center gap-1.5 cursor-pointer transition"
          >
            <Link2 className="w-3.5 h-3.5 text-[#EA580C]" />
            URL
          </button>
          {hasCustomLogo && onResetLogo && (
            <button
              type="button"
              onClick={() => void onResetLogo()}
              className="min-h-[40px] px-3 rounded-xl bg-[#141821] border border-white/10 text-xs font-semibold text-[#F8FAFC] hover:border-[#EF4444]/40 hover:bg-[#EF4444]/10 flex items-center gap-1 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5 text-[#F87171]" />
              Reset
            </button>
          )}
        </div>
      </div>

      {showUrlInput && (
        <div className="rounded-2xl bg-[#0B0D11] border border-white/10 p-3 flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={manualUrl}
            onChange={(e) => setManualUrl(e.target.value)}
            placeholder="Paste existing HTTPS logo URL (e.g. https://res.cloudinary.com/...)"
            className="flex-1 min-h-[40px] rounded-xl bg-[#141821] border border-white/10 px-3 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#EA580C]"
          />
          <button
            type="button"
            disabled={uploading || !/^https?:\/\/.+/i.test(manualUrl.trim())}
            onClick={async () => {
              setUploading(true);
              setUploadError("");
              try {
                await onUploaded(manualUrl.trim());
                setManualUrl("");
                setShowUrlInput(false);
              } catch (err) {
                setUploadError(
                  err instanceof Error ? err.message : "Failed saving logo URL"
                );
              } finally {
                setUploading(false);
              }
            }}
            className="min-h-[40px] px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition"
          >
            Apply URL
          </button>
        </div>
      )}

      {uploadError && !sourceUrl && (
        <p className="text-xs text-[#FCA5A5] bg-[#EF4444]/15 border border-[#EF4444]/30 rounded-xl px-3 py-2">
          {uploadError}
        </p>
      )}

      {/* Interactive Modern Crop Studio Modal */}
      {sourceUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Crop cafe logo"
        >
          <div className="w-full max-w-lg rounded-3xl bg-[#141821] border border-white/10 text-[#F8FAFC] p-5 sm:p-6 shadow-2xl space-y-5 max-h-[92dvh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="mono-label text-[10px] text-[#EA580C] flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  MODERN LOGO STUDIO
                </p>
                <h3 className="text-lg font-bold text-[#F8FAFC]">Crop &amp; Position Your Logo</h3>
              </div>
              <button
                type="button"
                onClick={closeCropper}
                disabled={uploading}
                aria-label="Close cropper"
                className="w-9 h-9 rounded-full bg-[#0B0D11] border border-white/10 flex items-center justify-center text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Interactive Crop Frame */}
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="space-y-2 flex flex-col items-center">
                <div
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{ width: VIEWPORT_SIZE, height: VIEWPORT_SIZE }}
                  className={`relative overflow-hidden bg-[#0B0D11] border-2 border-[#EA580C] shadow-inner touch-none select-none cursor-grab active:cursor-grabbing ${
                    shapePreview === "circle" ? "rounded-full" : "rounded-2xl"
                  }`}
                >
                  {/* Hidden img measurement + rendered centered transformed image */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    ref={imgRef}
                    src={sourceUrl}
                    alt="Crop target"
                    draggable={false}
                    onLoad={(e) => {
                      const el = e.currentTarget;
                      setNaturalSize({ w: el.naturalWidth, h: el.naturalHeight });
                    }}
                    style={{
                      position: "absolute",
                      left: "50%",
                      top: "50%",
                      maxWidth: "none",
                      width: naturalSize ? `${naturalSize.w}px` : "auto",
                      height: naturalSize ? `${naturalSize.h}px` : "auto",
                      transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${displayScale})`,
                      transformOrigin: "center center",
                    }}
                  />

                  {/* Rule-of-thirds overlay grid */}
                  <div className="pointer-events-none absolute inset-0 border border-white/15">
                    <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/15" />
                    <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/15" />
                    <div className="absolute top-1/3 left-0 right-0 h-px bg-white/15" />
                    <div className="absolute top-2/3 left-0 right-0 h-px bg-white/15" />
                  </div>
                </div>
                <p className="text-[11px] text-[#94A3B8] flex items-center gap-1">
                  <Move className="w-3 h-3 text-[#EA580C]" />
                  Drag image to position · Scroll or slide to zoom
                </p>
              </div>

              {/* Controls & Live Brand Preview */}
              <div className="flex-1 w-full space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                    <span className="flex items-center gap-1.5">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[#EA580C]" />
                      Zoom
                    </span>
                    <span className="font-mono text-[#F8FAFC] font-semibold">
                      {zoom.toFixed(2)}×
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.max(1, Number((zoom - 0.15).toFixed(2)));
                        setZoom(next);
                      }}
                      aria-label="Zoom out"
                      className="w-8 h-8 rounded-lg bg-[#0B0D11] border border-white/10 flex items-center justify-center text-[#F8FAFC] hover:bg-[#1C2230] cursor-pointer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={0.05}
                      value={zoom}
                      onChange={(e) => setZoom(Number(e.target.value))}
                      className="flex-1 accent-[#EA580C] cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.min(3, Number((zoom + 0.15).toFixed(2)));
                        setZoom(next);
                      }}
                      aria-label="Zoom in"
                      className="w-8 h-8 rounded-lg bg-[#0B0D11] border border-white/10 flex items-center justify-center text-[#F8FAFC] hover:bg-[#1C2230] cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRotation((r) => (r + 90) % 360);
                      setOffset({ x: 0, y: 0 });
                    }}
                    className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#0B0D11] border border-white/10 text-xs font-semibold text-[#F8FAFC] hover:bg-[#1C2230] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5 text-[#EA580C]" />
                    Rotate 90°
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setRotation(0);
                      setOffset({ x: 0, y: 0 });
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-[#0B0D11] border border-white/10 text-xs font-semibold text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    Reset
                  </button>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] text-[#94A3B8]">Preview Frame Shape</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setShapePreview("rounded")}
                      className={`py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition ${
                        shapePreview === "rounded"
                          ? "bg-[#EA580C]/20 border-[#EA580C] text-white"
                          : "bg-[#0B0D11] border-white/10 text-[#94A3B8]"
                      }`}
                    >
                      Rounded App Icon
                    </button>
                    <button
                      type="button"
                      onClick={() => setShapePreview("circle")}
                      className={`py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition ${
                        shapePreview === "circle"
                          ? "bg-[#EA580C]/20 border-[#EA580C] text-white"
                          : "bg-[#0B0D11] border-white/10 text-[#94A3B8]"
                      }`}
                    >
                      Circle Stamp
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {uploadError && (
              <div className="rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 p-3 text-xs text-[#FCA5A5]">
                {uploadError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={closeCropper}
                disabled={uploading}
                className="min-h-[42px] px-4 rounded-full bg-[#0B0D11] border border-white/10 text-xs font-semibold text-[#F8FAFC] hover:bg-[#1C2230] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={uploading || !naturalSize}
                onClick={handleCropAndUpload}
                className="min-h-[42px] px-5 rounded-full bg-[#10B981] hover:bg-[#059669] disabled:opacity-55 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Uploading to Cloudinary...
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    Crop &amp; Save Cafe Logo
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
