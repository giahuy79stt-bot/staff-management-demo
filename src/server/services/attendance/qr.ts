/**
 * MÃ QR ĐỘNG. Mã = phiên + số thứ tự chu kỳ + chữ ký HMAC, nên không tự tạo hay sửa được.
 * Cửa hàng lấy từ phiên trên máy chủ, không nằm trong mã. Quét xong nhận phiếu 2 phút gắn với đúng tài khoản.
 */
import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { networkInterfaces } from "node:os";
import QRCode from "qrcode";
import { repo } from "@/server/repositories";
import type { AttendanceQrSession } from "@/domain/attendance/types";
import type { UserAccount } from "@/domain/types";
import { assertStore, SchedulingError } from "../scheduling/core";

const SESSION_HOURS = 16;
const TICKET_MS = 120_000;
export const EXPIRED = "Mã QR đã hết hạn. Hãy quét lại mã đang hiện trên màn hình ở quán.";

const g = globalThis as unknown as { __attendanceSecret?: string };
/** Chưa đặt khóa trong .env thì dùng khóa ngẫu nhiên, đổi mỗi lần mở ứng dụng. */
const secret = () => process.env.ATTENDANCE_SECRET || (process.env.DATABASE_URL ? undefined : process.env.DEMO_KEY) || (g.__attendanceSecret ??= randomBytes(32).toString("hex"));
const sign = (kind: "qr" | "ticket", data: string) => createHmac("sha256", secret()).update(`${kind}:${data}`).digest("base64url");
function same(a: string, b: string) {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}
const slotOf = (s: AttendanceQrSession, now: number) => Math.floor((now - Date.parse(s.openedAt)) / (s.qrSeconds * 1000));
const isLive = (s: AttendanceQrSession | undefined, now: number): s is AttendanceQrSession => !!s && !s.closedAt && Date.parse(s.expiresAt) > now;
const hash = (text: string) => createHash("sha256").update(text).digest("hex");

export const tokenAt = (s: AttendanceQrSession, now: number) => {
  const body = `${s.id}.${slotOf(s, now)}`;
  return `${body}.${sign("qr", body)}`;
};

export async function activeSession(user: UserAccount, storeId: string, now = Date.now()) {
  assertStore(user, storeId, "attendance.manage");
  return (await repo.attendance.sessions.list({ storeId })).find((s) => isLive(s, now)) ?? null;
}

export async function openSession(user: UserAccount, storeId: string) {
  assertStore(user, storeId, "attendance.manage");
  const [store, settings] = await Promise.all([repo.stores.get(storeId), repo.attendance.settings.get(storeId)]);
  if (!store) throw new SchedulingError("Không tìm thấy cửa hàng.");
  await closeAll(storeId);
  const now = Date.now();
  const s = await repo.attendance.sessions.create({ storeId, qrSeconds: settings.qrSeconds, openedBy: user.id, openedAt: new Date(now).toISOString(), expiresAt: new Date(now + SESSION_HOURS * 3_600_000).toISOString() });
  await repo.audit.add({ actorId: user.id, action: "QR_OPEN", entity: "attendance", entityId: s.id, summary: `Mở màn hình chấm công ${store.name}` });
  return s;
}

async function closeAll(storeId: string) {
  const now = Date.now();
  for (const s of await repo.attendance.sessions.list({ storeId })) if (isLive(s, now)) await repo.attendance.sessions.update(s.id, { closedAt: new Date(now).toISOString() });
}

export async function closeSession(user: UserAccount, storeId: string) {
  assertStore(user, storeId, "attendance.manage");
  await closeAll(storeId);
  await repo.audit.add({ actorId: user.id, action: "QR_CLOSE", entity: "attendance", entityId: storeId, summary: `Đóng màn hình chấm công ${(await repo.stores.get(storeId))?.name ?? ""}` });
}

/** Điện thoại không mở được "localhost", nên đổi sang địa chỉ của máy này trong mạng Wi-Fi. */
export function phoneOrigin(host: string, proto: string) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const [name, port] = host.split(":");
  if (name !== "localhost" && name !== "127.0.0.1") return `${proto}://${host}`;
  const all = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => i!.address);
  const ip = all.find((a) => a.startsWith("192.168.")) ?? all.find((a) => a.startsWith("10.")) ?? all[0];
  return `${proto}://${ip ?? name}${port ? `:${port}` : ""}`;
}

/** Ảnh QR hiện tại của một phiên và số giây còn lại. */
export async function currentQr(user: UserAccount, sessionId: string, origin: string, now = Date.now()) {
  const s = await repo.attendance.sessions.get(sessionId);
  if (!s) return null;
  assertStore(user, s.storeId, "attendance.manage");
  if (!isLive(s, now)) return null;
  const next = Date.parse(s.openedAt) + (slotOf(s, now) + 1) * s.qrSeconds * 1000;
  return { svg: await QRCode.toString(`${origin}/q?m=${tokenAt(s, now)}`, { type: "svg", margin: 1, errorCorrectionLevel: "M" }), msLeft: next - now, seconds: s.qrSeconds };
}

async function sessionOf(id: string, now: number) {
  const s = await repo.attendance.sessions.get(id);
  if (!isLive(s, now)) throw new SchedulingError("Màn hình chấm công này đã đóng. Hãy nhờ quản lý mở lại rồi quét.");
  return s;
}

/** Kiểm tra mã vừa quét. Nhận mã hiện tại và mã ngay trước đó, vì điện thoại cần vài giây để mở trang. */
export async function readToken(token: string, now = Date.now()) {
  const [id, slot, sig, extra] = token.split(".");
  if (!id || !slot || !sig || extra !== undefined || !same(sig, sign("qr", `${id}.${slot}`))) throw new SchedulingError("Mã QR không hợp lệ. Hãy quét mã trên màn hình ở quán.");
  const session = await sessionOf(id, now);
  const age = slotOf(session, now) - Number(slot);
  if (age < 0 || age > 1) throw new SchedulingError(EXPIRED);
  return { session, tokenHash: hash(token) };
}

export function issueTicket(user: UserAccount, sessionId: string, tokenHash: string, now = Date.now()) {
  const body = `${user.id}.${sessionId}.${tokenHash}.${now + TICKET_MS}`;
  return `${body}.${sign("ticket", body)}`;
}

export async function readTicket(user: UserAccount, ticket: string, now = Date.now()) {
  const cut = ticket.lastIndexOf(".");
  const body = ticket.slice(0, cut);
  const [userId, sessionId, tokenHash, until] = body.split(".");
  if (cut < 0 || !same(ticket.slice(cut + 1), sign("ticket", body)) || userId !== user.id) throw new SchedulingError("Phiếu chấm công không hợp lệ. Hãy quét lại mã.");
  if (Number(until) < now) throw new SchedulingError(EXPIRED);
  return { session: await sessionOf(sessionId, now), tokenHash };
}
