"use server";
/** Đăng nhập, đăng xuất, kích hoạt, quên và đổi mật khẩu. */
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { changePasswordSchema, forgotSchema, loginSchema, redeemSchema, safeNext } from "@/domain/accounts";
import { deviceName } from "@/domain/device";
import { repo } from "@/server/repositories";
import { SchedulingError } from "@/server/services/scheduling/core";
import { changePassword, login, logout, logoutOthers, redeemCode, requestReset, type Client } from "@/server/services/sign-in";
import { SESSION_COOKIE, sessionToken, setSessionCookie } from "@/server/auth/session";
import { run, type ActionResult } from "./run";
import { z } from "zod";

async function client(): Promise<Client> {
  const h = await headers();
  return { ip: h.get("x-forwarded-for")?.split(",")[0].trim() || "unknown", device: deviceName(h.get("user-agent") ?? "") };
}

/** Trang chưa đăng nhập: kiểm tra dữ liệu, chạy, báo lỗi tiếng Việt. Thành công thì `work` tự chuyển trang. */
async function open<S extends z.ZodType>(schema: S, input: unknown, work: (data: z.output<S>, c: Client) => Promise<string>): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Dữ liệu chưa hợp lệ." };
  await repo.refresh();
  try {
    return { ok: true, message: await work(parsed.data, await client()) };
  } catch (e) {
    if (e instanceof SchedulingError) return { ok: false, message: e.message };
    console.error(e);
    return { ok: false, message: "Có lỗi xảy ra, vui lòng thử lại." };
  } finally {
    // Lượt đăng nhập sai cũng phải được lưu.
    await repo.flush();
  }
}

export async function loginAction(input: unknown, next: string): Promise<ActionResult> {
  const r = await open(loginSchema, input, async (d, c) => (await setSessionCookie(await login(d, c)), ""));
  if (r.ok) redirect(safeNext(String(next)));
  return r;
}
export async function redeemAction(input: unknown): Promise<ActionResult> {
  const r = await open(redeemSchema, input, async (d, c) => (await setSessionCookie(await redeemCode(d, c)), ""));
  if (r.ok) redirect("/");
  return r;
}
export const forgotAction = async (input: unknown) =>
  open(forgotSchema, input, async (d, c) => (await requestReset(d.username, c), "Đã ghi nhận. Nếu tên đăng nhập đúng, quản lý của bạn đã nhận được thông báo. Hãy liên hệ họ để lấy mã đặt lại mật khẩu."));

export const changePasswordAction = async (input: unknown) =>
  run(changePasswordSchema, input, async (u, d) => (await changePassword(u, d, await client(), await sessionToken()), "Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất."));
export const logoutOthersAction = async () => run(z.null(), null, async (u) => (await logoutOthers(u, await sessionToken()), "Đã đăng xuất các thiết bị khác."));

export async function signOut() {
  await logout(await sessionToken());
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/dang-nhap");
}
