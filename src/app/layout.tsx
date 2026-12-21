import type { Metadata, Viewport } from "next";
import "@fontsource/poppins/latin-400.css";
import "@fontsource/poppins/latin-500.css";
import "@fontsource/poppins/latin-600.css";
import "@fontsource/poppins/latin-700.css";
import "@fontsource/poppins/devanagari-400.css";
import "@fontsource/poppins/devanagari-500.css";
import "@fontsource/poppins/devanagari-600.css";
import "@fontsource/poppins/devanagari-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-600.css";
import "@fontsource/jetbrains-mono/latin-700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Smart Cafe — Ordering & Management System",
  description:
    "Table QR ordering, Bar & Kitchen Display, Waiter Call, Bill Split, Paytm UPI QR & Live Owner Dashboard powered by Firebase.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Smart Cafe",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0B0D11",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-dvh bg-[#0B0D11] text-[#F8FAFC] selection:bg-[#EA580C]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
