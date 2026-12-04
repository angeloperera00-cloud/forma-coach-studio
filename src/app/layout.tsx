import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Toaster } from "@/components/ui/sonner";
import { MotionProvider } from "@/components/shell/motion-provider";
import { I18nProvider } from "@/lib/i18n/client";
import { getI18n, getLocale } from "@/lib/i18n/server";
import { KeyboardDismiss } from "@/components/common/keyboard-dismiss";
import "./globals.css";

const inter = localFont({
  src: "./fonts/InterVariable-latin.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: { default: "tonia. — Personal Trainer Studio", template: "%s · tonia." },
    description: t("Schede di allenamento e schede alimentari da creare e condividere su WhatsApp."),
    applicationName: "tonia.",
    appleWebApp: { capable: true, title: "tonia.", statusBarStyle: "default" },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${inter.variable} h-full`}>
      <body className="min-h-full">
        <I18nProvider locale={locale}>
          <MotionProvider>{children}</MotionProvider>
          <Toaster />
          <KeyboardDismiss />
        </I18nProvider>
      </body>
    </html>
  );
}
