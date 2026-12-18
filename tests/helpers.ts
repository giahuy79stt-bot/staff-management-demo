/** Phần chuẩn bị chung cho các bài kiểm thử nghiệp vụ. Mỗi bài dùng bộ dữ liệu mẫu mới. */
import { beforeEach } from "node:test";
import { repo } from "@/server/repositories";
import { addDays, vnNow, weekStartOf } from "@/domain/scheduling/time";
import type { WorkShiftInput } from "@/domain/scheduling/schemas";

export const thisWeek = weekStartOf(vnNow().date);
export const next = addDays(thisWeek, 7);
export const CT = "st-chicken", LT = "st-lean", NT = "st-net";
export const user = async (id: string) => (await repo.users.get(id))!;
export const owner = () => user("u-owner"), ct = () => user("u-manager-ct"), ln = () => user("u-manager-ln"), emp = () => user("u-emp-7");
export const schedule = async (storeId: string, weekStart = next) => (await repo.scheduling.schedules.list({ storeId, weekStart }))[0];
export const denied = { name: "PermissionError" };
export const refused = { name: "SchedulingError" };

/** Dữ liệu biểu mẫu của một ca đang có, kèm phần muốn đổi. */
export const edit = async (id: string, over: Partial<WorkShiftInput> = {}): Promise<WorkShiftInput> => {
  const { storeId, name, date, start, end } = (await repo.scheduling.workShifts.get(id))!;
  const demand = (await repo.scheduling.shifts.list({ workShiftId: id })).map(({ positionId, headcount }) => ({ positionId, headcount }));
  return { id, storeId, name, date, start, end, demand, ...over };
};

const database = process.env.TEST_DATABASE_URL ? await import("./postgres") : undefined;
beforeEach(async () => {
  (globalThis as { __staffDb?: unknown }).__staffDb = undefined;
  await database?.resetDatabase();
});
