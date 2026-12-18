/** Băm mật khẩu và mã một lần bằng Argon2id có sẵn trong Node 26 (không cần thư viện ngoài). Không bao giờ lưu bản gốc. */
import "server-only";
import * as crypto from "node:crypto";

interface Argon2Options { message: string; nonce: Buffer; parallelism: number; tagLength: number; memory: number; passes: number }
const { argon2 } = crypto as unknown as { argon2(algorithm: "argon2id", options: Argon2Options, done: (e: Error | null, key: Buffer) => void): void };

/** Mức khuyến nghị của OWASP: 19 MiB, 2 vòng, 1 luồng. */
const COST = { memory: 19_456, passes: 2, parallelism: 1 };
const derive = (message: string, nonce: Buffer, cost: typeof COST, tagLength = 32) =>
  new Promise<Buffer>((ok, no) => argon2("argon2id", { message, nonce, tagLength, ...cost }, (e, key) => (e ? no(e) : ok(key))));
const b64 = (b: Buffer) => b.toString("base64").replace(/=+$/, "");

export async function hashSecret(secret: string) {
  const salt = crypto.randomBytes(16);
  return prefix(salt) + b64(await derive(secret, salt, COST));
}

/** Muối cố định chỉ dùng cho tài khoản MẪU, nhờ vậy nhận ra được tài khoản nào còn dùng mật khẩu mẫu. */
const SAMPLE_SALT = Buffer.from("tai-khoan-mau-00");
const prefix = (salt: Buffer) => `$argon2id$v=19$m=${COST.memory},t=${COST.passes},p=${COST.parallelism}$${b64(salt)}$`;
export const SAMPLE_HASH_PREFIX = prefix(SAMPLE_SALT);
export const sampleHash = async (secret: string) => SAMPLE_HASH_PREFIX + b64(await derive(secret, SAMPLE_SALT, COST));

let dummy: Promise<string> | undefined;
/** Không có mã băm (tài khoản không tồn tại hoặc chưa kích hoạt) vẫn tính đủ thời gian, để không đoán được tên nào có thật. */
export async function verifySecret(secret: string, stored: string | undefined) {
  const real = stored ?? (await (dummy ??= hashSecret(crypto.randomUUID())));
  const m = real.match(/^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/);
  if (!m) return false;
  const want = Buffer.from(m[5], "base64");
  const got = await derive(secret, Buffer.from(m[4], "base64"), { memory: Number(m[1]), passes: Number(m[2]), parallelism: Number(m[3]) }, want.length);
  return crypto.timingSafeEqual(got, want) && stored !== undefined;
}

/** Không có 0, O, 1, I, L để đọc qua điện thoại không nhầm. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const newCode = () => Array.from({ length: 8 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("");
export const showCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;

export const newToken = () => crypto.randomBytes(32).toString("base64url");
export const hashToken = (t: string) => crypto.createHash("sha256").update(t).digest("hex");
