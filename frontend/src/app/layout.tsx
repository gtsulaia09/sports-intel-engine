import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import { AppShell, type ViewerDisplay } from "@/components/AppShell";
import { getViewerFromHeaders } from "@/lib/auth";
import { isUsingRemotePostgres } from "@/lib/db";
import { getProviderStatusList } from "@/lib/providers";
import "./globals.css";

export const dynamic = "force-dynamic";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Sports Intelligence Platform",
  description:
    "Calibrated multi-sport forecasting, pre-kickoff SHA-256 immutable ledger, and market efficiency analytics.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const hdrs = await headers();
  const identity = await getViewerFromHeaders(hdrs);
  const providersLiveCount = getProviderStatusList().filter(
    (p) => p.mode === "live_keyed",
  ).length;

  const viewer: ViewerDisplay = identity.verified
    ? {
        verified: true,
        name: identity.name,
        email: identity.email,
        roleLabel:
          identity.appVisibility === "team"
            ? `Team ${identity.teamRole}`
            : identity.kind === "key"
              ? "API Key"
              : "Owner",
        simulated: identity.simulated,
      }
    : {
        verified: false,
        name: "",
        email: "",
        roleLabel: "Guest",
        simulated: false,
      };

  return (
    <html lang="en" className="dark">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased bg-slate-950 text-slate-100`}>
        <AppShell
          viewer={viewer}
          providersLiveCount={providersLiveCount}
          databaseMode={isUsingRemotePostgres() ? "postgres" : "pglite_local_fallback"}
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}
