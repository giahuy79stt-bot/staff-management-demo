import { randomBytes } from "node:crypto";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ứng dụng đọc phiên đăng nhập (cookie) ở hầu hết các trang,
  // nên dùng mô hình render động truyền thống cho dễ hiểu và dễ bảo trì.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Bản xem thử không có database: máy chủ đám mây có thể chạy nhiều bản song song, nên phiên đăng nhập được ký bằng khóa tạo lúc build.
  // Chỉ code máy chủ dùng tới giá trị này. Có DATABASE_URL thì không dùng.
  env: process.env.DATABASE_URL ? {} : { DEMO_KEY: randomBytes(32).toString("hex") },
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "same-origin" },
      { key: "Permissions-Policy", value: "geolocation=(), microphone=()" },
    ],
  }],
  // Không gửi header "X-Powered-By" ra ngoài.
  poweredByHeader: false,
};

export default nextConfig;
