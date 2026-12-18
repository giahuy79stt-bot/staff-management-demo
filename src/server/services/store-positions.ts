/** Danh sách vị trí của từng cửa hàng. Chỉ Chủ sửa; không bỏ được vị trí đang cần trong ca sắp tới hoặc mẫu ca. */
import "server-only";
import { z } from "zod";
import { repo } from "@/server/repositories";
import { assertCan } from "@/domain/permissions";
import { dayMonth, vnNow } from "@/domain/scheduling/time";
import type { SkillLevel, UserAccount } from "@/domain/types";
import { SchedulingError } from "./scheduling/core";

const id = z.string().min(1);
export const storePositionSchema = z.object({ storeId: id, positionId: id, on: z.boolean() });
export const newPositionSchema = z.object({
  storeId: id,
  name: z.string().trim().min(2, { error: "Tên vị trí cần ít nhất 2 ký tự." }).max(40, { error: "Tên vị trí tối đa 40 ký tự." }),
  requirements: z.array(z.object({ skillId: id, minLevel: z.number().int().min(1).max(5) })).max(10, { error: "Tối đa 10 kỹ năng." })
    .refine((v) => new Set(v.map((x) => x.skillId)).size === v.length, { error: "Mỗi kỹ năng chỉ chọn một lần." }),
});

async function load(user: UserAccount, storeId: string) {
  assertCan(user, "store.manage");
  const store = await repo.stores.get(storeId);
  if (!store) throw new SchedulingError("Không tìm thấy cửa hàng.");
  return store;
}

const log = (user: UserAccount, storeId: string, summary: string, before: string[], after: string[]) =>
  repo.audit.add({ actorId: user.id, action: "STORE_POSITIONS", entity: "store", entityId: storeId, summary, before, after });

export async function setStorePosition(user: UserAccount, { storeId, positionId, on }: z.infer<typeof storePositionSchema>) {
  const store = await load(user, storeId);
  const position = (await repo.positions.list()).find((p) => p.id === positionId);
  if (!position) throw new SchedulingError("Không tìm thấy vị trí.");
  if (store.positionIds.includes(positionId) === on) return `${position.name} không có gì thay đổi.`;
  if (!on) {
    if (store.positionIds.length === 1) throw new SchedulingError("Cửa hàng cần ít nhất một vị trí.");
    const s = repo.scheduling;
    const shift = (await s.shifts.list({ storeId, positionId })).filter((x) => x.date >= vnNow().date).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (shift) throw new SchedulingError(`${position.name} đang cần trong ${shift.name} ngày ${dayMonth(shift.date)}. Hãy bỏ vị trí này khỏi các ca sắp tới trước.`);
    const template = (await s.templates.list({ storeId })).find((t) => t.active && t.demand.some((d) => d.positionId === positionId));
    if (template) throw new SchedulingError(`${position.name} đang có trong mẫu ca ${template.name}. Hãy sửa mẫu ca ở Cấu hình xếp ca trước.`);
  }
  const after = on ? [...store.positionIds, positionId] : store.positionIds.filter((x) => x !== positionId);
  await repo.stores.setPositions(storeId, after);
  await log(user, storeId, `${on ? "Thêm" : "Bỏ"} vị trí ${position.name} ở ${store.name}`, store.positionIds, after);
  return on ? `Đã thêm ${position.name}.` : `Đã bỏ ${position.name}. Lịch sử các ca cũ giữ nguyên.`;
}

export async function createStorePosition(user: UserAccount, { storeId, name, requirements }: z.infer<typeof newPositionSchema>) {
  const store = await load(user, storeId);
  const [positions, skills] = await Promise.all([repo.positions.list(), repo.skills.list()]);
  const key = (x: string) => x.normalize("NFC").toLocaleLowerCase("vi");
  if (positions.some((p) => key(p.name) === key(name))) throw new SchedulingError(`Đã có vị trí ${name}. Hãy chọn trong danh sách.`);
  if (requirements.some((r) => !skills.some((x) => x.active && x.id === r.skillId))) throw new SchedulingError("Có kỹ năng không tồn tại.");
  const p = await repo.positions.create({ name, description: "", active: true, requirements: requirements.map((r) => ({ skillId: r.skillId, minLevel: r.minLevel as SkillLevel })) });
  const after = [...store.positionIds, p.id];
  await repo.stores.setPositions(storeId, after);
  await log(user, storeId, `Tạo vị trí ${name} ở ${store.name}`, store.positionIds, after);
  return `Đã tạo ${name}. Hãy giao vị trí này cho nhân viên trong hồ sơ để xếp được họ vào ca.`;
}

/** Dữ liệu cho phần chỉnh vị trí ở trang cửa hàng. */
export async function getPositionOptions(user: UserAccount) {
  assertCan(user, "store.manage");
  const [positions, skills] = await Promise.all([repo.positions.list(), repo.skills.list()]);
  return { positions: positions.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name })), skills: skills.filter((x) => x.active).map((x) => ({ id: x.id, name: x.name })) };
}
