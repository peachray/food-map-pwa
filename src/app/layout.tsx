import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "台灣私房美食地圖導航 | v18 - Native PWA Edition",
  description:
    "213 間私房美食探索、原生硬體 GPS 定位追蹤、機車／汽車／自行車／步行真實路網導航、全台捷運輕軌轉乘與沿途 1 公里美食雷達。",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "美食雷達 v18",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#ea580c",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-Hant-TW">
      <body className="bg-stone-50 text-stone-900 antialiased selection:bg-orange-200">
        {children}
      </body>
    </html>
  );
}
