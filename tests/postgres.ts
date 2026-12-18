/**
 * Chạy bộ kiểm thử trên PostgreSQL thật: npm run test:db
 * Mỗi tiến trình kiểm thử dùng database riêng tên test_<số tiến trình>, sao từ khuôn staff_test_khuon. Không bao giờ đụng tới database của ứng dụng.
 */
import { execFileSync } from "node:child_process";
import { after } from "node:test";
import { Client } from "pg";
import { disconnect } from "@/server/repositories/postgres";

const base = process.env.TEST_DATABASE_URL!;
const TEMPLATE = "staff_test_khuon";
const mine = `test_${process.pid}`;
const urlOf = (name: string) => { const u = new URL(base); u.pathname = `/${name}`; return u.toString(); };

async function admin(...sql: string[]) {
  const c = new Client({ connectionString: urlOf("postgres") });
  await c.connect();
  try { for (const q of sql) await c.query(q); } finally { await c.end(); }
}

export async function resetDatabase() {
  await disconnect();
  await admin(`DROP DATABASE IF EXISTS ${mine} WITH (FORCE)`, `CREATE DATABASE ${mine} TEMPLATE ${TEMPLATE}`);
  process.env.DATABASE_URL = urlOf(mine);
}

if (base) {
  after(async () => {
    await disconnect();
    await admin(`DROP DATABASE IF EXISTS ${mine} WITH (FORCE)`);
  });
}

/** Tạo khuôn: chạy migration rồi nạp dữ liệu mẫu theo ngày cố định của bộ kiểm thử. */
if (process.argv[2] === "khuon") {
  await admin(`DROP DATABASE IF EXISTS ${TEMPLATE} WITH (FORCE)`, `CREATE DATABASE ${TEMPLATE}`);
  process.env.DATABASE_URL = urlOf(TEMPLATE);
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { stdio: "pipe", env: process.env });
  const { load } = await import("../scripts/khoi-tao");
  console.log(await load("mau"));
  await disconnect();
}
