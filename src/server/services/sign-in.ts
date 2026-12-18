/** Đăng nhập, kích hoạt, đổi mật khẩu, quên mật khẩu, phiên. Câu báo lỗi không cho biết tên đăng nhập nào có thật. */
import "server-only";
import { createHmac } from "node:crypto";
import { repo } from "@/server/repositories";
import { accountStatus, normalizeCode, normalizePassword, normalizeUsername, passwordProblem } from "@/domain/accounts";
import type { UserAccount } from "@/domain/types";
import { hashSecret, hashToken, newToken, verifySecret } from "@/server/auth/password";
import { isOwner, notify, SchedulingError } from "./scheduling/core";

const HOUR = 3_600_000;
const WINDOW = 15 * 60_000;
const MAX_PER_NAME = 5;
const MAX_PER_IP = 50;
const MAX_CODE_TRIES = 5;
export const TOO_MANY = "Sai quá nhiều lần. Hãy chờ 15 phút rồi thử lại, hoặc bấm Quên mật khẩu.";
const WRONG = "Tên đăng nhập hoặc mật khẩu không đúng.";
const WRONG_CODE = "Tên đăng nhập hoặc mã không đúng, hoặc mã đã hết hạn.";

export interface Client { ip: string; device: string }
export interface NewSession { token: string; expiresAt: string; remember: boolean }

/** Chỉ có ở bản xem thử không có database (xem next.config.ts). */
const demoKey = () => (process.env.DATABASE_URL ? undefined : process.env.DEMO_KEY);
const demoSign = (body: string, key: string) => createHmac("sha256", key).update(body).digest("base64url");

const byName = async (name: string) => (await repo.users.list()).find((u) => u.username === normalizeUsername(name));

/** Ghi trước một lượt thử, đúng thì xóa. Nhờ vậy gửi nhiều yêu cầu cùng lúc cũng không vượt giới hạn. */
async function attempt<T>(name: string, client: Client, work: () => Promise<T>): Promise<T> {
  const keys: [string, number][] = [[`name:${normalizeUsername(name)}`, MAX_PER_NAME], [`ip:${client.ip}`, MAX_PER_IP]];
  const ticket = await repo.auth.attempts.begin(keys, Date.now(), WINDOW);
  if (!ticket) throw new SchedulingError(TOO_MANY);
  const result = await work();
  await repo.auth.attempts.succeed(ticket, keys[0][0]);
  return result;
}

async function startSession(user: UserAccount, remember: boolean, device: string): Promise<NewSession> {
  const now = Date.now();
  // Ghi nhớ: nhân viên 30 ngày; Chủ và quản lý 7 ngày vì tài khoản xem được dữ liệu của người khác.
  const expiresAt = new Date(now + (remember ? (user.role === "EMPLOYEE" ? 30 : 7) * 24 * HOUR : 12 * HOUR)).toISOString();
  const key = demoKey();
  const body = `demo.${user.id}.${Date.parse(expiresAt)}`;
  const token = key ? `${body}.${demoSign(body, key)}` : newToken();
  await repo.auth.sessions.removeExpired(now);
  await repo.auth.sessions.create({ accountId: user.id, tokenHash: hashToken(token), createdAt: new Date(now).toISOString(), expiresAt, device });
  await repo.users.update(user.id, { lastLoginAt: new Date(now).toISOString() });
  return { token, expiresAt, remember };
}

export async function userOfToken(token: string, now = Date.now()): Promise<UserAccount | null> {
  let accountId: string | undefined;
  const key = demoKey();
  if (key) {
    const [kind, id, until, sign] = token.split(".");
    if (kind === "demo" && Number(until) > now && hashToken(sign ?? "") === hashToken(demoSign(`demo.${id}.${until}`, key))) accountId = id;
  } else {
    const [s] = await repo.auth.sessions.list({ tokenHash: hashToken(token) });
    if (s && Date.parse(s.expiresAt) > now) accountId = s.accountId;
  }
  if (!accountId) return null;
  const user = await repo.users.get(accountId);
  return user && accountStatus(user) === "ACTIVE" ? user : null;
}

export async function login(input: { username: string; password: string; remember: boolean }, client: Client) {
  return attempt(input.username, client, async () => {
    const user = await byName(input.username);
    const ok = await verifySecret(normalizePassword(input.password), user && (await repo.auth.credentials.get(user.id)));
    if (!user || !ok) throw new SchedulingError(WRONG);
    // Chỉ người biết đúng mật khẩu mới được báo là tài khoản bị khóa.
    if (!user.active) throw new SchedulingError("Tài khoản đang bị khóa. Hãy liên hệ quản lý.");
    return startSession(user, input.remember, client.device);
  });
}

export async function logout(token: string | undefined) {
  if (token) await repo.auth.sessions.revoke({ tokenHash: hashToken(token) });
}

/** Kích hoạt lần đầu hoặc đặt lại mật khẩu bằng mã một lần do quản lý cấp. */
export async function redeemCode(input: { username: string; code: string; password: string }, client: Client, now = Date.now()) {
  const problem = passwordProblem(input.password, normalizeUsername(input.username));
  if (problem) throw new SchedulingError(problem);
  return attempt(input.username, client, async () => {
    const user = await byName(input.username);
    const code = user && (await repo.auth.codes.get(user.id));
    const live = code && code.tries < MAX_CODE_TRIES && Date.parse(code.expiresAt) > now && user.active;
    if (user && live) await repo.auth.codes.countTry(user.id);
    const ok = await verifySecret(normalizeCode(input.code), live ? code.hash : undefined);
    if (!user || !live || !ok) throw new SchedulingError(WRONG_CODE);
    const hash = await hashSecret(normalizePassword(input.password));
    // Lấy mã ra khỏi kho trước khi đổi: hai yêu cầu cùng lúc chỉ một yêu cầu thành công.
    if (!(await repo.auth.codes.take(user.id, code.hash))) throw new SchedulingError(WRONG_CODE);
    await repo.auth.credentials.set(user.id, hash);
    await repo.auth.sessions.revoke({ accountId: user.id });
    const updated = await repo.users.update(user.id, { activated: true, resetRequestedAt: undefined });
    await repo.audit.add({ actorId: user.id, action: "PASSWORD", entity: "user", entityId: user.id, summary: `${user.displayName} ${user.activated ? "đặt lại mật khẩu" : "kích hoạt tài khoản"}` });
    return startSession(updated, false, client.device);
  });
}

export async function changePassword(user: UserAccount, input: { current: string; password: string }, client: Client, token: string | undefined) {
  const problem = passwordProblem(input.password, user.username) ?? (normalizePassword(input.password) === normalizePassword(input.current) ? "Mật khẩu mới phải khác mật khẩu hiện tại." : null);
  if (problem) throw new SchedulingError(problem);
  return attempt(user.username, client, async () => {
    if (!(await verifySecret(normalizePassword(input.current), await repo.auth.credentials.get(user.id)))) throw new SchedulingError("Mật khẩu hiện tại không đúng.");
    await repo.auth.credentials.set(user.id, await hashSecret(normalizePassword(input.password)));
    await logoutOthers(user, token);
    await repo.audit.add({ actorId: user.id, action: "PASSWORD", entity: "user", entityId: user.id, summary: `${user.displayName} đổi mật khẩu` });
  });
}

export async function logoutOthers(user: UserAccount, token: string | undefined) {
  await repo.auth.sessions.revoke({ accountId: user.id, except: token ? hashToken(token) : undefined });
}

export async function mySessions(user: UserAccount, token: string | undefined) {
  return (await repo.auth.sessions.list({ accountId: user.id })).filter((s) => Date.parse(s.expiresAt) > Date.now())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((s) => ({ id: s.id, device: s.device, at: s.createdAt, current: !!token && s.tokenHash === hashToken(token) }));
}

/** Chưa có kênh gửi email hay tin nhắn, nên yêu cầu được báo cho người quản lý tài khoản để cấp mã. Luôn trả lời như nhau. */
export async function requestReset(name: string, client: Client, now = Date.now()) {
  if (!(await repo.auth.attempts.begin([[`forgot:${client.ip}`, 10]], now, WINDOW))) throw new SchedulingError("Bạn đã gửi quá nhiều yêu cầu. Hãy chờ 15 phút.");
  const user = await byName(name);
  if (!user?.active || (user.resetRequestedAt && now - Date.parse(user.resetRequestedAt) < 10 * 60_000)) return;
  await repo.users.update(user.id, { resetRequestedAt: new Date(now).toISOString() });
  const e = user.employeeId ? await repo.employees.get(user.employeeId) : undefined;
  const manager = (u: UserAccount) => user.role === "EMPLOYEE" && u.role === "MANAGER" && !!e && u.storeIds.includes(e.primaryStoreId);
  await notify(user, (u) => isOwner(u) || manager(u), { title: "Có người quên mật khẩu", body: `${user.displayName} cần mã để đặt lại mật khẩu. Hãy hỏi đúng người đó trước khi cấp mã.`, href: "/tai-khoan" });
}
