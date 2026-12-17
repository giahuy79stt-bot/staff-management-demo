// Cấu hình Prisma (công cụ làm việc với database).
// Đường dẫn kết nối database đọc từ biến môi trường DATABASE_URL trong file .env
// – không bao giờ ghi trực tiếp vào mã nguồn.
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
