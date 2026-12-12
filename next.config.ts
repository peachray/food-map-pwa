import type { NextConfig } from "next";

// GitHub Pages 專案站台在 /food-map-pwa 子路徑下，CI 會設定 NEXT_PUBLIC_BASE_PATH
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  // 採用靜態匯出模式，同時相容 PWA 靜態託管與 Capacitor 原生打包（輸出至 out/）
  output: "export",
  basePath: basePath || undefined,
  assetPrefix: basePath || undefined,
  images: {
    unoptimized: true,
  },
  trailingSlash: true,
};

export default nextConfig;
