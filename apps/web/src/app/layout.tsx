import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TRION — Two Friends. One You.",
  description:
    "Premium Interactive Dual AI Companion Platform with 3D Avatars, Real-Time Voice, Memory, and Isolated Private Mode.",
  manifest: "/manifest.json",
  icons: {
    icon: "/trion-mark.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#111522",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="uz" className="dark">
      <body className="min-h-screen antialiased selection:bg-trion-silver/30">
        {children}
      </body>
    </html>
  );
}
