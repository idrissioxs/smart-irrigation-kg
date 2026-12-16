import type { Metadata, Viewport } from "next";
import "./globals.css";
import { I18nProvider } from "@/lib/i18n";
import { ToastProvider } from "@/lib/hooks";

export const metadata: Metadata = {
  title: { default: "Smart Irrigation KG", template: "%s · Smart Irrigation KG" },
  description: "Интеллектуальная система управления поливом для фермеров Кыргызстана",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#163f2b" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body className="min-h-screen font-sans antialiased">
        <I18nProvider>
          <ToastProvider>{children}</ToastProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
