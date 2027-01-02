// src/app/layout.tsx
import "./globals.css";
import "./workspace.css";
import React from "react";
import ClientLayout from "../components/ClientLayout";
import SupabaseProvider from "../components/SupabaseProvider";
import RegisterServiceWorker from "../components/RegisterServiceWorker";
import AccountProfile from "@/components/AccountProfile";
import { initializeTheme } from "@/lib/theme-preference";

export const metadata = {
  title: "Repmark",
  description: "Log workouts, track progress, and plan your training with Repmark.",
  robots: { index: false, follow: false },
};

export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{__html:initializeTheme}}/></head>
      <body>
        <RegisterServiceWorker />
        <SupabaseProvider>
          <AccountProfile><ClientLayout>{children}</ClientLayout></AccountProfile>
        </SupabaseProvider>
      </body>
    </html>
  );
}
