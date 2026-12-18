/**
 * CHỈ DÙNG CHO BẢN XEM THỬ TRÊN VERCEL, khi chưa có database.
 * Vercel chạy nhiều máy chủ nhỏ, mỗi máy một bộ nhớ riêng. File này cho chúng dùng chung một ảnh chụp dữ liệu mẫu qua Runtime Cache.
 * Đây là bộ nhớ đệm: có thể bị xóa bất cứ lúc nào, khi đó dữ liệu mẫu trở về ban đầu. Không dùng cho dữ liệu thật.
 */
import "server-only";
import { deserialize, serialize } from "node:v8";
import { gunzipSync, gzipSync } from "node:zlib";
import { getCache } from "@vercel/functions";
import type { Database } from "@/server/data/seed";

const on = () => !!process.env.VERCEL && !process.env.DATABASE_URL;
/** Mỗi lần đưa bản mới lên web là một bộ dữ liệu mẫu mới. */
const key = () => `staff-demo:${process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "local"}`;
const TTL = 3 * 24 * 3600;

/** `version` là mốc thời gian tăng dần: bộ nhớ đệm đôi khi trả về bản cũ, nên chỉ nhận bản mới hơn bản đang có. */
interface Snapshot { version: number; data: string }
const g = globalThis as unknown as { __staffDb?: Database; __staffVersion?: number };

/** Bộ nhớ đệm đôi khi không trả lời khi ghi dồn dập: chờ tối đa 2 giây, thử ba lần, không để người dùng bị treo. */
async function call<T>(work: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([work(), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("Bộ nhớ đệm không trả lời")), 2000); })]);
    } catch (e) {
      if (i >= 2) throw e;
    } finally {
      clearTimeout(timer);
    }
  }
}
const load = () => call(() => getCache().get(key())) as Promise<Snapshot | null | undefined>;

/** Lấy bản mới nhất nếu máy chủ khác vừa ghi. */
export async function pull() {
  if (!on()) return;
  try {
    const s = await load();
    if (!s || s.version <= (g.__staffVersion ?? 0)) return;
    g.__staffDb = deserialize(gunzipSync(Buffer.from(s.data, "base64"))) as Database;
    g.__staffVersion = s.version;
  } catch (e) {
    console.error("Không đọc được dữ liệu mẫu dùng chung", e);
  }
}

export async function push() {
  if (!on() || !g.__staffDb) return;
  try {
    const version = Math.max(Date.now(), (g.__staffVersion ?? 0) + 1);
    const snapshot: Snapshot = { version, data: gzipSync(serialize(g.__staffDb)).toString("base64") };
    await call(() => getCache().set(key(), snapshot, { ttl: TTL }));
    g.__staffVersion = version;
  } catch (e) {
    console.error("Không lưu được dữ liệu mẫu dùng chung", e);
  }
}

/** Chạy một thao tác ghi. Nếu trong lúc đó máy chủ khác đã ghi thì lấy dữ liệu mới và làm lại, để không ghi đè lên nhau. */
export async function sharedWrite<T>(work: () => Promise<T>): Promise<T> {
  if (!on()) return work();
  for (let i = 0; ; i++) {
    let result: T;
    try {
      result = await work();
    } catch (e) {
      // Bỏ phần đã ghi dở.
      g.__staffVersion = undefined;
      await pull();
      throw e;
    }
    const latest = (await load().catch(() => null))?.version;
    if (i >= 4 || !latest || latest <= (g.__staffVersion ?? 0)) {
      await push();
      return result;
    }
    await pull();
  }
}
