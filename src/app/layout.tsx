import type { Metadata, Viewport } from "next";
import {
  Bricolage_Grotesque,
  Geist,
  Geist_Mono,
  Plus_Jakarta_Sans,
} from "next/font/google";
import "./globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SessionProvider } from "next-auth/react";
import { resolveCanonicalOrigin } from "@/lib/appOrigin";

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

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4F1EA" },
    { media: "(prefers-color-scheme: dark)", color: "#070709" },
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
    default: "Wakeup — Build without losing the thread",
    template: "%s — Wakeup",
  },
  description:
    "Keep your projects, tasks and development machine connected in one workspace.",
  alternates: {
    canonical: "/",
  },
  ...(process.env.VERCEL_ENV === "preview"
    ? { robots: { index: false, follow: false } }
    : {}),
  openGraph: {
    title: "Wakeup — Build without losing the thread.",
    description:
      "Keep your projects, tasks and development machine connected in one workspace.",
    url: "/",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Wakeup — Build without losing the thread",
    description:
      "Keep your projects, tasks and development machine connected in one workspace.",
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
      className={`dark ${geistSans.variable} ${geistMono.variable} ${bricolage.variable} ${plusJakarta.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans">
        <SessionProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
