import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/server/auth/session";

/** My Card – chuyển tới thẻ của chính người đang đăng nhập. */
export default async function MyCardPage() {
  const user = await requireUser();
  if (!user.employeeId) notFound();
  redirect(`/the-nhan-vien/${user.employeeId}`);
}
