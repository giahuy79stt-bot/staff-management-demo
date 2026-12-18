import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/session";

/** Đích của mã QR. Chưa đăng nhập thì đăng nhập xong quay lại đúng lần quét này (mã hết hạn thì trang chấm công sẽ báo quét lại). */
export async function GET(request: Request) {
  const token = (new URL(request.url).searchParams.get("m") ?? "").slice(0, 300);
  const target = `/quet?m=${encodeURIComponent(token)}`;
  redirect((await getCurrentUser()) ? target : `/dang-nhap?tiep=${encodeURIComponent(target)}`);
}
