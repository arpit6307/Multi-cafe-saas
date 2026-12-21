"use client";

import React, { useState } from "react";
import { Coffee, Globe, KeyRound, Mail, Sparkles, UserPlus } from "lucide-react";
import {
  formatFirebaseAuthError,
  getFirebaseAuth,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithGoogle,
  signUpWithEmail,
} from "@/lib/firebase-client";
import type { LanguageMode } from "@/lib/types";
import { GoogleIcon } from "@/components/ui/GoogleIcon";

interface GuestAuthCardProps {
  lang: LanguageMode;
  onToggleLang: () => void;
}

export function GuestAuthCard({ lang, onToggleLang }: GuestAuthCardProps) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function handleGoogle() {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const auth = getFirebaseAuth();
      if (mode === "signin") {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        await signUpWithEmail(email, password, name);
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleForgotPassword() {
    setError("");
    setNotice("");
    if (!email.trim()) {
      setError("Pehle apna email daalein, phir Forgot Password dabayein.");
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), email.trim());
      setNotice("Password reset link aapke email par bhej diya gaya hai.");
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh guest-surface flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-[420px] rounded-3xl bg-white border border-slate-900/10 p-6 space-y-5 shadow-xl shadow-slate-900/5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#EA580C] to-[#F97316] text-white flex items-center justify-center shadow-sm">
              <Coffee className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">Smart Cafe</h1>
              <p className="mono-label text-[#64748B]">TABLE QR ORDERING</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[40px] px-3 rounded-full bg-[#EFECE6] text-xs font-semibold text-[#0F172A] flex items-center gap-1.5 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-[#EA580C]" strokeWidth={1.75} />
            {lang === "hinglish" ? "Hinglish" : lang === "en" ? "EN" : "हिंदी"}
          </button>
        </div>

        <div className="rounded-2xl bg-[#F8F7F4] border border-slate-900/10 p-3.5 flex items-start gap-2.5">
          <Sparkles className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" strokeWidth={1.75} />
          <p className="text-xs text-[#0F172A] leading-relaxed">
            {lang === "hi"
              ? "मेनू देखने, ऑर्डर ट्रैक करने और लॉयल्टी पॉइंट्स सेव करने के लिए Google या Email से साइन इन करें।"
              : lang === "en"
              ? "Sign in with Google or Email to browse the live menu, track your order timer, split bills, and earn loyalty points."
              : "Menu kholne, live order track karne, bill split aur loyalty points save karne ke liye 1-tap Google ya Email se sign in karein."}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/35 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]"
          >
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl bg-[#10B981]/10 border border-[#10B981]/35 px-3.5 py-2.5 text-xs font-medium text-[#047857]">
            {notice}
          </div>
        )}

        {/* Primary 1-tap Google Sign In */}
        <button
          type="button"
          disabled={busy}
          onClick={handleGoogle}
          className="w-full min-h-[50px] rounded-full bg-white hover:bg-[#F8F7F4] border border-slate-900/15 text-[#0F172A] font-semibold text-sm flex items-center justify-center gap-2.5 shadow-sm transition cursor-pointer disabled:opacity-60"
        >
          <GoogleIcon className="w-5 h-5" />
          <span>Continue with Google</span>
        </button>

        <div className="relative flex items-center justify-center">
          <div className="border-t border-slate-900/10 w-full" />
          <span className="px-3 bg-white mono-label text-[#64748B] shrink-0">
            OR EMAIL
          </span>
          <div className="border-t border-slate-900/10 w-full" />
        </div>

        {/* Mode toggle */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full bg-[#EFECE6]">
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setError("");
            }}
            className={`min-h-[40px] rounded-full text-xs font-semibold transition cursor-pointer ${
              mode === "signin"
                ? "bg-[#0F172A] text-white"
                : "text-[#0F172A]"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError("");
            }}
            className={`min-h-[40px] rounded-full text-xs font-semibold transition cursor-pointer ${
              mode === "signup"
                ? "bg-[#0F172A] text-white"
                : "text-[#0F172A]"
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleEmailSubmit} className="space-y-3">
          {mode === "signup" && (
            <div>
              <label className="block text-xs font-medium text-[#64748B] mb-1">
                Your Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                autoComplete="name"
                className="w-full min-h-[44px] rounded-xl bg-[#F8F7F4] border border-slate-900/15 px-3.5 text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">
              Email Address
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2"
                strokeWidth={1.75}
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@gmail.com"
                autoComplete="email"
                className="w-full min-h-[44px] rounded-xl bg-[#F8F7F4] border border-slate-900/15 pl-10 pr-3.5 text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-[#64748B]">Password</label>
              {mode === "signin" && (
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-[11px] font-medium text-[#EA580C] hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 6 characters"
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              className="w-full min-h-[44px] rounded-xl bg-[#F8F7F4] border border-slate-900/15 px-3.5 text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[48px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white font-semibold text-base flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
          >
            {mode === "signin" ? (
              <>
                <KeyRound className="w-4 h-4" strokeWidth={1.75} />
                {busy ? "Signing in..." : "Sign In & Open Menu"}
              </>
            ) : (
              <>
                <UserPlus className="w-4 h-4" strokeWidth={1.75} />
                {busy ? "Creating account..." : "Create Account & Order"}
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
