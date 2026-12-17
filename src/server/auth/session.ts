/**
 * PHIÊN ĐĂNG NHẬP – CHẾ ĐỘ DEMO (Giai đoạn 1)
 * Chọn một tài khoản mẫu để xem hệ thống theo từng vai trò.
 * Chưa có mật khẩu vì chưa có database. Khi kết nối database sẽ thay bằng
 * đăng nhập thật (mật khẩu mã hóa, phiên ký bằng khóa bí mật trong file .env).
 */
import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { repo } from "@/server/repositories";
import type { UserAccount } from "@/domain/types";

export const SESSION_COOKIE = "sms_demo_user";

export const getCurrentUser = cache(async (): Promise<UserAccount | null> => {
  const id = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!id) return null;
  const user = await repo.users.get(id);
  return user && user.active ? user : null;
});

export async function requireUser(): Promise<UserAccount> {
  const user = await getCurrentUser();
  if (!user) redirect("/dang-nhap");
  return user;
}
