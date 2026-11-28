import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Install } from "@/features/operations/install";
import "./globals.css";

export const metadata: Metadata = {
  title: "ميدان | إدارة العمليات",
  description: "إدارة الموظفين والعمليات الميدانية والمخزون.",
  icons: { icon: "/icons/field-192.png", apple: "/icons/field-192.png" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}<Install /></body>
    </html>
  );
}
