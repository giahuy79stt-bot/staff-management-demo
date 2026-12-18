import { getCurrentUser } from "@/server/auth/session";
import { PermissionError } from "@/domain/permissions";
import { currentQr, phoneOrigin } from "@/server/services/attendance/qr";

/** Mã QR hiện tại cho màn hình ở quán. Chỉ quản lý cửa hàng đó và Chủ lấy được. */
export async function GET(request: Request, { params }: RouteContext<"/api/cham-cong/[phien]">) {
  const headers = { "Cache-Control": "no-store" };
  const user = await getCurrentUser();
  if (!user) return Response.json({ message: "Phiên đăng nhập đã hết. Hãy đăng nhập lại." }, { status: 401, headers });
  try {
    const host = request.headers.get("host") ?? "localhost";
    const proto = request.headers.get("x-forwarded-proto") === "https" ? "https" : "http";
    const code = await currentQr(user, (await params).phien, phoneOrigin(host, proto));
    return code ? Response.json(code, { headers }) : Response.json({ message: "Màn hình này đã đóng. Hãy tải lại trang và mở lại." }, { status: 410, headers });
  } catch (e) {
    if (e instanceof PermissionError) return Response.json({ message: e.message }, { status: 403, headers });
    console.error(e);
    return Response.json({ message: "Có lỗi xảy ra, đang thử lại." }, { status: 500, headers });
  }
}
