import { getCurrentUser } from "@/server/auth/session";
import { getNotifications } from "@/server/services/scheduling/notifications";

/** Chuông thông báo gọi mỗi phút. Chỉ trả về thông báo của chính người đăng nhập. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ message: "Chưa đăng nhập." }, { status: 401 });
  return Response.json(await getNotifications(user), { headers: { "Cache-Control": "no-store" } });
}
