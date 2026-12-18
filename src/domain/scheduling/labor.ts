/**
 * RÀ SOÁT GIỜ LÀM THEO BỘ LUẬT LAO ĐỘNG – LUÔN KIỂM TRA, KHÔNG TỰ LOẠI AI.
 * Máy chọn người không có cảnh báo trước; hết người mới đề xuất người có cảnh báo, và người gửi/duyệt phải xác nhận đã xem.
 * Nguồn: Văn bản hợp nhất 18/VBHN-VPQH, Công báo số 131 ngày 28/02/2026 (Điều 105, 107, 110, 111, 146, 147).
 * Người duyệt tự quyết định; giới hạn muốn áp dụng cứng phải tạo riêng trong Cấu hình xếp ca.
 * Chưa rà soát: tổng giờ làm thêm theo tháng/năm, nghỉ giữa giờ, ngày lễ.
 */
import { addDays, dayMonth, dayNumber, hoursText, interval, overlaps, shiftHours, weekStartOf } from "./time";
import type { Shift } from "./types";

type Work = Pick<Shift, "id" | "date" | "start" | "end">;

export interface LaborNotice {
  /** SHIFT: gắn với đúng ca này. WEEK: chuyện của cả tuần. */
  scope: "SHIFT" | "WEEK";
  message: string;
}

const DAY_MINUTES = 1440;

/** Cảnh báo cho từng lượt đề xuất, cộng dồn theo thứ tự hệ thống đã xếp. */
export function proposalNotices<T extends Work>(workload: Map<string, T[]>, items: { employeeId: string; shift: T; birthDate: string }[]): LaborNotice[][] {
  const load = new Map(workload);
  return items.map(({ employeeId, shift, birthDate }) => {
    const mine = load.get(employeeId) ?? [];
    load.set(employeeId, [...mine, shift]);
    return laborNotices(mine, shift, birthDate);
  });
}

/** Khoảng nghỉ liên tục dài nhất (phút) trong tuần, tính từ 00:00 Thứ 2 tới hết Chủ nhật. */
function longestRest(shifts: Work[], weekStart: string): number {
  const from = dayNumber(weekStart) * DAY_MINUTES;
  const to = from + 7 * DAY_MINUTES;
  let cursor = from;
  let best = 0;
  for (const [a, b] of shifts.map(interval).filter(([a, b]) => b > from && a < to).sort((x, y) => x[0] - y[0])) {
    best = Math.max(best, a - cursor);
    cursor = Math.max(cursor, b);
  }
  return Math.max(best, to - cursor);
}

function ageOn(birthDate: string, date: string) {
  const years = Number(date.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return date.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

/** Những điểm cần rà soát nếu một người làm `shift` bên cạnh các ca `workload` (có thể đã gồm chính ca này). */
export function laborNotices(workload: Work[], shift: Work, birthDate: string): LaborNotice[] {
  const out = hoursNotices(workload, shift);
  if (ageOn(birthDate, shift.date) < 18) out.push({ scope: "WEEK", message: "Chưa đủ 18 tuổi: có giới hạn giờ làm và nơi làm việc riêng, gồm cấm làm tại điểm trò chơi điện tử (Điều 146, 147)" });
  return out;
}

/** Riêng phần giờ làm và giờ nghỉ – dùng để xếp thứ tự ưu tiên khi đề xuất (tuổi không làm giảm ưu tiên). */
export function hoursNotices(workload: Work[], shift: Work): LaborNotice[] {
  const out: LaborNotice[] = [];
  const add = (scope: LaborNotice["scope"], message: string) => out.push({ scope, message });
  const others = workload.filter((s) => s.id !== shift.id);
  const all = [...others, shift];
  const span = interval(shift);
  const sum = (list: Work[]) => list.reduce((n, s) => n + shiftHours(s), 0);

  const day = sum(all.filter((s) => s.date === shift.date));
  if (day > 12) add("SHIFT", `${hoursText(day)} trong ngày ${dayMonth(shift.date)}: vượt 12 giờ kể cả làm thêm (Điều 107)`);
  else if (day > 8) add("SHIFT", `${hoursText(day)} trong ngày ${dayMonth(shift.date)}: phần trên 8 giờ có thể là làm thêm, cần nhân viên đồng ý (Điều 105, 107)`);

  const tight = others.find((s) => {
    if (s.date === shift.date || overlaps(interval(s), span)) return false;
    const [a, b] = interval(s);
    return (a >= span[1] ? a - span[1] : span[0] - b) < 12 * 60;
  });
  if (tight) add("SHIFT", `Nghỉ dưới 12 giờ so với ca ${tight.start}–${tight.end} ngày ${dayMonth(tight.date)} (Điều 110)`);

  const weekStart = weekStartOf(shift.date);
  const week = sum(all.filter((s) => weekStartOf(s.date) === weekStart));
  if (week > 48) add("WEEK", `${hoursText(week)} trong tuần: phần trên 48 giờ có thể là làm thêm (Điều 105, 107)`);
  if (longestRest(all, weekStart) < DAY_MINUTES) add("WEEK", `Tuần từ ${dayMonth(weekStart)} đến ${dayMonth(addDays(weekStart, 6))} chưa có 24 giờ nghỉ liên tục (Điều 111)`);
  return out;
}
