// Chạy toàn bộ kiểm thử trên PostgreSQL. Lấy máy chủ và mật khẩu từ .env, nhưng chỉ dùng database thử riêng.
import { spawnSync } from "node:child_process";
process.loadEnvFile(".env");
const env = { ...process.env, TEST_DATABASE_URL: process.env.DATABASE_URL };
// Cho tới khi bài kiểm thử tạo database riêng, đường dẫn trỏ vào một tên không tồn tại, không phải database của ứng dụng.
env.DATABASE_URL = env.TEST_DATABASE_URL.replace(/\/[^/]*$/, "/khong_ton_tai");
const node = (...args) => spawnSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--conditions=react-server", "--import", "./tests/setup.mjs", ...args], { stdio: "inherit", env }).status;
process.exit(node("tests/postgres.ts", "khuon") || node("--test", "--test-concurrency=6", ...(process.argv.slice(2).length ? process.argv.slice(2) : ["tests/**/*.test.ts"])));
