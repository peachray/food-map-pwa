import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 採用靜態匯出模式，同時相容 PWA 靜態託管與 Capacitor 原生打包（輸出至 out/）
  output: "export",
  images: {
    unoptimized: true,
  },
  trailingSlash: true,
};

export default nextConfig;
