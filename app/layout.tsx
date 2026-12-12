import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { ToastProvider } from "@/components/ui/toast";
import { appUrl } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl()),
  title: {
    default: "DropBin — Share files without an account",
    template: "%s · DropBin",
  },
  description:
    "Upload files without registering. Every upload gets a public download link and a private management link for deleting files or adding more.",
  applicationName: "DropBin",
  keywords: ["file sharing", "send large files", "temporary file sharing", "guest upload", "file transfer"],
  openGraph: {
    title: "DropBin — Share files without an account",
    description:
      "Guest-first file sharing with public download links and private management links. No registration required.",
    type: "website",
    url: appUrl(),
    siteName: "DropBin",
    images: [
      {
        url: "/brand/dropbin-og.png",
        width: 1200,
        height: 630,
        alt: "DropBin — guest-first file sharing with a public download link and a private management link.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "DropBin — Share files without an account",
    description: "Public download links, private management links, no registration.",
    images: ["/brand/dropbin-og.png"],
  },
  icons: {
    icon: "/icon.svg",
    apple: "/apple-icon.png",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f4ed" },
    { media: "(prefers-color-scheme: dark)", color: "#0d0f11" },
  ],
};

const themeScript = `(function(){try{var s=localStorage.getItem('dropbin-theme');var d=s?s==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
