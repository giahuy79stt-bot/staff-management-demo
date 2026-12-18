/** Khung chung của mọi thao tác từ giao diện: xác thực → kiểm tra dữ liệu → nghiệp vụ → báo kết quả tiếng Việt. */
import "server-only";
import { refresh, revalidatePath } from "next/cache";
import type { z } from "zod";
import { PermissionError } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";
import { requireUser } from "@/server/auth/session";
import { repo } from "@/server/repositories";
import { SchedulingError } from "@/server/services/scheduling/core";

export type ActionResult<T = undefined> = { ok: boolean; message: string; data?: T };

/** Khung chung: mọi thao tác ghi đều đi qua đây. `work` trả về thông báo thành công. */
export async function run<S extends z.ZodType>(s: S, input: unknown, work: (user: UserAccount, data: z.output<S>) => Promise<string>): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = s.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Dữ liệu chưa hợp lệ." };
  try {
    const message = await repo.atomic(() => work(user, parsed.data));
    revalidatePath("/", "layout");
    refresh();
    return { ok: true, message };
  } catch (e) {
    return failure(e);
  }
}

function failure(e: unknown): { ok: false; message: string } {
  if (e instanceof PermissionError || e instanceof SchedulingError) return { ok: false, message: e.message };
  console.error(e);
  return { ok: false, message: "Có lỗi xảy ra, vui lòng thử lại." };
}

/** Khung chung cho thao tác chỉ đọc. */
export async function read<S extends z.ZodType, T>(s: S, input: unknown, work: (user: UserAccount, data: z.output<S>) => Promise<T>): Promise<ActionResult<T>> {
  const user = await requireUser();
  const parsed = s.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Dữ liệu chưa hợp lệ." };
  try {
    return { ok: true, message: "", data: await repo.atomic(() => work(user, parsed.data)) };
  } catch (e) {
    return failure(e);
  }
}
