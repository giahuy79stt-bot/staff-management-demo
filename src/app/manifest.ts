import type { MetadataRoute } from "next";

/** Cho phép “Thêm vào Màn hình chính” trên iPhone (Safari) và cài đặt trên Android/Chrome như một ứng dụng. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Talk Staff – Quản lý nhân sự",
    short_name: "Talk Staff",
    description: "Lịch làm việc, chấm công và quản lý nhân sự cho Chicken Talk, Lean Talk, Net Talk",
    lang: "vi",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#14112a",
    theme_color: "#5b3df5",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Lịch từ ảnh", short_name: "Từ ảnh", url: "/lich-tu-anh", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Lịch làm việc", short_name: "Lịch", url: "/lich-lam-viec", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
