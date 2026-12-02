import type { Metadata } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import { getMeta } from "@/lib/data/store";
import { I18nProvider } from "@/lib/i18n/client";
import { formatDateTime } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "cyrillic"] });
const mono = Geist_Mono({ variable: "--font-mono", subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("app.name"), description: t("app.description") };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { locale, t } = await getI18n();
  const meta = getMeta();
  const updatedLabel = meta.generatedAt
    ? t("shell.updated", { time: `${formatDateTime(meta.generatedAt, locale)} UTC` })
    : t("shell.noData");
  return (
    <html lang={locale} className="dark">
      <body className={`${inter.variable} ${mono.variable} bg-slate-950 antialiased text-slate-100`}>
        <I18nProvider locale={locale}>
          <AppShell updatedLabel={updatedLabel}>{children}</AppShell>
        </I18nProvider>
      </body>
    </html>
  );
}
