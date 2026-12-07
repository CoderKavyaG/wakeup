import type { Metadata, Viewport } from "next";
import {
  Bricolage_Grotesque,
  Geist,
  Geist_Mono,
  Instrument_Serif,
  Plus_Jakarta_Sans,
} from "next/font/google";
import "./globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SessionProvider } from "next-auth/react";
import { resolveCanonicalOrigin } from "@/lib/appOrigin";
import { AnalyticsWithPrivacy } from "@/components/AnalyticsWithPrivacy";

const geistSans = Geist({
  variable: "--font-next-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-next-mono",
  subsets: ["latin"],
});

const bricolage = Bricolage_Grotesque({
  weight: ["400", "500", "600", "700"],
  variable: "--font-next-bricolage",
  subsets: ["latin"],
});

const plusJakarta = Plus_Jakarta_Sans({
  weight: ["400", "500", "600", "700"],
  variable: "--font-next-jakarta",
  subsets: ["latin"],
});

const instrumentSerif = Instrument_Serif({
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-next-editorial",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
    { media: "(prefers-color-scheme: dark)", color: "#0B0D0C" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(resolveCanonicalOrigin()),
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Wakeup",
  },
  title: {
    default: "Wakeup — Your day starts in one place",
    template: "%s — Wakeup",
  },
  description:
    "Projects, focus, ideas, and your development machine — brought together in one personal operating system.",
  alternates: {
    canonical: "/",
  },
  ...(process.env.VERCEL_ENV === "preview"
    ? { robots: { index: false, follow: false } }
    : {}),
  openGraph: {
    title: "Wakeup — Your day starts in one place.",
    description:
      "Projects, focus, ideas, and your development machine — brought together in one personal operating system.",
    url: "/",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Wakeup — Your day starts in one place",
    description:
      "Projects, focus, ideas, and your development machine — brought together in one personal operating system.",
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${geistSans.variable} ${geistMono.variable} ${bricolage.variable} ${plusJakarta.variable} ${instrumentSerif.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans">
        <SessionProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </SessionProvider>
        <AnalyticsWithPrivacy />
      </body>
    </html>
  );
}
