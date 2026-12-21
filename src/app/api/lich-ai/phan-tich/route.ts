import { getCurrentUser } from "@/server/auth/session";
import { repo } from "@/server/repositories";
import { can, PermissionError } from "@/domain/permissions";
import { SchedulingError } from "@/server/services/scheduling/core";
import { finishImport, LIMITS, readImages, startImport } from "@/server/services/ai-schedule/imports";

/** AI có thể mất tới vài phút với nhiều ảnh. */
export const maxDuration = 300;

const headers = { "Cache-Control": "no-store" };
const reply = (status: number, body: { ok: boolean; message: string; id?: string }) => Response.json(body, { status, headers });

/**
 * Nhận ảnh lịch từ điện thoại và cho AI đọc. Ảnh đi qua máy chủ; khóa AI chỉ nằm ở máy chủ.
 * Ba bước tách riêng để không giữ giao dịch database trong lúc chờ AI: lưu ảnh → AI đọc → lưu bản nháp.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return reply(401, { ok: false, message: "Phiên đăng nhập đã hết. Hãy đăng nhập lại." });
  if (!can(user, "schedule.create")) return reply(403, { ok: false, message: "Bạn không có quyền xếp lịch." });
  // Chỉ nhận yêu cầu gửi từ chính trang của ứng dụng.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return reply(403, { ok: false, message: "Yêu cầu không hợp lệ." });
  if (Number(request.headers.get("content-length") ?? 0) > LIMITS.images * LIMITS.bytesPerImage + 1024 * 1024) {
    return reply(413, { ok: false, message: `Ảnh quá lớn. Mỗi lần tối đa ${LIMITS.images} ảnh, mỗi ảnh dưới 5 MB.` });
  }

  let id: string;
  try {
    const form = await request.formData();
    const files = form.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
    const uploaded = await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
    id = await repo.atomic(() => startImport(user, uploaded));
  } catch (e) {
    if (e instanceof PermissionError || e instanceof SchedulingError) return reply(400, { ok: false, message: e.message });
    console.error(e);
    return reply(400, { ok: false, message: "Không đọc được ảnh gửi lên. Hãy thử lại." });
  }

  try {
    const result = await readImages(user, id);
    await repo.atomic(() => finishImport(user, id, result));
    return reply(200, { ok: result.ok, id, message: result.ok ? "AI đã đọc xong. Hãy kiểm tra lại trước khi tạo lịch." : result.error });
  } catch (e) {
    console.error(e);
    return reply(500, { ok: false, id, message: "Có lỗi khi lưu kết quả. Hãy thử lại." });
  }
}
