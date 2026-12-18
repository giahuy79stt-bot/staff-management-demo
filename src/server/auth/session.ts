/**
 * PHIÊN ĐĂNG NHẬP. Cookie chỉ chứa một mã ngẫu nhiên; máy chủ lưu mã băm của nó, nên thu hồi được bất cứ lúc nào.
 * Tài khoản bị khóa thì mất quyền ngay ở lần tải trang kế tiếp.
 */
import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { repo } from "@/server/repositories";
import { userOfToken, type NewSession } from "@/server/services/sign-in";
import type { UserAccount } from "@/domain/types";

export const SESSION_COOKIE = "sms_session";

export const sessionToken = async () => (await cookies()).get(SESSION_COOKIE)?.value;

export const getCurrentUser = cache(async (): Promise<UserAccount | null> => {
  const token = await sessionToken();
  await repo.refresh();
  return token ? userOfToken(token) : null;
});

export async function requireUser(): Promise<UserAccount> {
  const user = await getCurrentUser();
  if (!user) redirect("/dang-nhap");
  return user;
}

export async function setSessionCookie(s: NewSession) {
  // Chạy qua HTTPS thì cookie chỉ gửi qua HTTPS. Thử trong mạng Wi-Fi bằng HTTP thì trình duyệt không nhận cookie loại đó.
  const secure = (await headers()).get("x-forwarded-proto") === "https";
  (await cookies()).set(SESSION_COOKIE, s.token, { httpOnly: true, sameSite: "lax", secure, path: "/", ...(s.remember ? { expires: new Date(s.expiresAt) } : {}) });
}
