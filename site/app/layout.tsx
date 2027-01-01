import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { cabin, inter } from "@/lib/fonts";
import { DESCRIPTION, SITE_URL, TITLE } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: "%s | Inhouse" },
  description: DESCRIPTION,
  applicationName: "Inhouse",
  openGraph: { type: "website", siteName: "Inhouse", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { colorScheme: "light", viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${cabin.variable}`}>
      <body>{children}</body>
    </html>
  );
}
