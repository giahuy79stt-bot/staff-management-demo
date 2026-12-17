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
  // Không gửi header "X-Powered-By" ra ngoài.
  poweredByHeader: false,
};

export default nextConfig;
