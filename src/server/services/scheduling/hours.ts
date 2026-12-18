/** Giờ làm: dự kiến (ca đã công bố) và thực tế (từ chấm công). Lượt còn thiếu giờ vào hoặc ra thì chưa tính. */
import "server-only";
import { assertCan } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";
import { addDays } from "@/domain/scheduling/time";
import { repo } from "@/server/repositories";
import { getAttendance, getMyAttendance, type AttendanceRow } from "../attendance/records";

const hours = (rows: AttendanceRow[], pick: (r: AttendanceRow) => number) => rows.reduce((n, r) => n + pick(r), 0) / 60;
const summary = (rows: AttendanceRow[]) => ({
  planned: hours(rows, (r) => r.plannedMinutes),
  /** Giờ dự kiến của những ca đã đủ dữ liệu – để so công bằng với giờ thực tế. */
  plannedConfirmed: hours(rows.filter((r) => r.settled), (r) => r.plannedMinutes),
  actual: hours(rows, (r) => r.paidMinutes),
  waiting: rows.filter((r) => r.statuses.includes("NEEDS_CHECK")).length,
});

/** Bảng giờ làm của nhân viên trong các cửa hàng được giao. */
export async function getTeamHours(user: UserAccount, weekStart: string) {
  assertCan(user, "schedule.create");
  const [rows, employees] = await Promise.all([getAttendance(user, weekStart, addDays(weekStart, 6)), repo.employees.list()]);
  return employees
    .filter((e) => rows.some((r) => r.employeeId === e.id))
    .map((e) => {
      const own = rows.filter((r) => r.employeeId === e.id);
      return { id: e.id, name: e.fullName, jobTitle: e.jobTitle, storeIds: [...new Set(own.map((r) => r.storeId))], ...summary(own), isMe: user.employeeId === e.id, rows: own };
    })
    .sort((a, b) => b.waiting - a.waiting || a.name.localeCompare(b.name, "vi"));
}
export type TeamHours = Awaited<ReturnType<typeof getTeamHours>>;

export async function getMyHours(user: UserAccount, from: string, to: string) {
  const rows = await getMyAttendance(user, from, to);
  return {
    ...summary(rows),
    records: Object.fromEntries(rows.filter((r) => r.shiftId && r.settled).map((r) => [r.shiftId!, { absent: r.absent, start: r.in, end: r.out, hours: r.paidMinutes / 60, note: r.edits[0]?.reason ?? "" }])),
  };
}
