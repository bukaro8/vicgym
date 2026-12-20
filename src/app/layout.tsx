import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { SerwistProvider } from "@serwist/turbopack/react";

import { OfflineProvider } from "@/components/offline-provider";
import { RestTimerProvider } from "@/components/rest-timer-provider";
import { OnboardingGate } from "@/components/onboarding-gate";
import { AdminRouteGate } from "@/components/admin-route-gate";
import { appearanceCookieName } from "@/lib/appearance";
import { getPrisma } from "@/lib/prisma";
import { getCurrentUser } from "@/server/auth";
import { getOnboardingState } from "@/server/onboarding";

import "./globals.css";

export const metadata: Metadata = {
  applicationName: "ViGrow",
  title: {
    default: "ViGrow",
    template: "%s · ViGrow",
  },
  description: "A private workout log with personal programmes, history, and progress.",
  icons: {
    icon: [
      { url: "/icons/vigrow-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/vigrow-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/vigrow-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/vigrow-apple.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "ViGrow",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  colorScheme: "dark light",
  themeColor: "#0b1411",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  const onboarding = user?.role === "USER" ? await getOnboardingState(getPrisma(), user.id) : null;
  const appearance = (await cookies()).get(appearanceCookieName)?.value === "light" ? "light" : "dark";
  return (
    <html lang="en" data-appearance={appearance}>
      <body className="min-h-dvh antialiased">{user?.role === "ADMIN" ? <AdminRouteGate>{children}</AdminRouteGate> : user && onboarding ? <OnboardingGate mode={onboarding.mode}><SerwistProvider swUrl="/serwist/sw.js"><OfflineProvider userId={user.id}><RestTimerProvider>{children}</RestTimerProvider></OfflineProvider></SerwistProvider></OnboardingGate> : children}</body>
    </html>
  );
}
