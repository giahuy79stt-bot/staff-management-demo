import "server-only";
import { notFound } from "next/navigation";
import { can } from "@/domain/permissions";
import { requireUser } from "@/server/auth/session";

/** Bản đơn giản chỉ dành cho người có quyền ngang chủ. Layout và từng trang đều kiểm tra. */
export async function requireSimpleUser() {
  const user = await requireUser();
  if (!can(user, "schedule.approve")) notFound();
  return user;
}
