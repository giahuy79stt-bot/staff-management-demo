import { getCurrentUser } from "@/server/auth/session";
import { PermissionError } from "@/domain/permissions";
import { SchedulingError } from "@/server/services/scheduling/core";
import { getImage } from "@/server/services/ai-schedule/imports";

/** Ảnh gốc của một lần nhập lịch. Chỉ người tải lên và Chủ xem được; trình duyệt không lưu lại. */
export async function GET(_request: Request, { params }: RouteContext<"/api/lich-ai/anh/[id]">) {
  const user = await getCurrentUser();
  if (!user) return new Response("Chưa đăng nhập.", { status: 401 });
  try {
    const image = await getImage(user, (await params).id);
    if (!image?.data) return new Response("Ảnh đã được xóa theo chính sách lưu trữ.", { status: 410 });
    return new Response(Buffer.from(image.data, "base64"), {
      headers: { "Content-Type": image.mimeType, "Cache-Control": "private, no-store", "Content-Disposition": "inline" },
    });
  } catch (e) {
    if (e instanceof PermissionError || e instanceof SchedulingError) return new Response(e.message, { status: e instanceof PermissionError ? 403 : 404 });
    console.error(e);
    return new Response("Có lỗi xảy ra.", { status: 500 });
  }
}
