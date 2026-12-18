/** Dữ liệu cho mục "Cần duyệt" của giao diện đơn giản: đơn từ và ca quản lý đã gửi, gộp theo cửa hàng và tuần. */
import "server-only";
import { repo } from "@/server/repositories";
import { assertCan } from "@/domain/permissions";
import { vnNow, weekStartOf, weekText } from "@/domain/scheduling/time";
import type { UserAccount } from "@/domain/types";
import { getBoard } from "./board";
import { getInbox } from "./requests";

const WAITING = ["PENDING_APPROVAL", "APPROVED"];

export async function getApprovals(user: UserAccount) {
  assertCan(user, "schedule.approve");
  const today = vnNow().date;
  const works = (await repo.scheduling.workShifts.list()).filter((w) => w.date >= today && WAITING.includes(w.status));
  const weeks = [...new Set(works.map((w) => weekStartOf(w.date)))].sort();
  const [inbox, boards] = await Promise.all([getInbox(user), Promise.all(weeks.map((w) => getBoard(user, w)))]);
  const pending = <T extends { status: string }>(list: T[], status: string) => list.filter((x) => x.status === status);
  return {
    leaves: pending(inbox.leaves, "PENDING"),
    swaps: pending(inbox.swaps, "PENDING_MANAGER"),
    requests: pending(inbox.requests, "PENDING"),
    groups: boards.flatMap((b) =>
      b.stores.flatMap((w) => {
        const list = w.workShifts.filter((x) => x.date >= today && WAITING.includes(x.status));
        if (!list.length || !w.schedule) return [];
        const rows = w.shifts.filter((s) => list.some((x) => x.id === s.workShiftId));
        const people = new Set(rows.flatMap((s) => s.assigned.map((a) => a.employeeId)));
        return [{
          scheduleId: w.schedule.id, storeName: w.store.name, color: w.store.color, week: weekText(b.weekStart),
          /** Chỉ ca đang chờ duyệt mới trả lại được. */
          returnable: list.filter((x) => x.status === "PENDING_APPROVAL").map((x) => x.id),
          missing: rows.reduce((n, s) => n + Math.max(0, s.headcount - s.assigned.length), 0),
          labor: w.labor.filter((x) => people.has(x.id)),
          works: list.map((x) => ({ id: x.id, name: x.name, date: x.date, start: x.start, end: x.end, people: rows.filter((s) => s.workShiftId === x.id).flatMap((s) => s.assigned.map((a) => `${a.name} (${s.positionName})`)) })),
        }];
      }),
    ),
  };
}
export type Approvals = Awaited<ReturnType<typeof getApprovals>>;
