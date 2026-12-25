import { getLocale, getT } from "@/i18n/server";
import { LocaleProvider } from "@/i18n/client";
import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter/wght.css";
import "./globals.css";
import { DemoBanner } from "@/components/DemoBanner";
import { Toaster } from "@/components/Toaster";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return {
  title: { default: tr("Kyra — farm planning"), template: "%s · Kyra" },
  description: tr("Plan crops and planting batches, guide workers, and keep every farm record in one place."),
};
}

export const viewport: Viewport = { themeColor: "#1f4d3a", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const tr = await getT();
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body className="min-h-screen">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 btn btn-secondary">{tr("Skip to content")}</a>
        <LocaleProvider locale={locale}>
          <DemoBanner />
          {children}
          <Toaster />
        </LocaleProvider>
      </body>
    </html>
  );
}
