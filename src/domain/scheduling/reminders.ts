/** Nhắc nhở khai báo lịch – tính thuần từ giờ hiện tại, không phụ thuộc máy chủ hẹn giờ. */
import { addDays, dayMonth, dayNumber, toMinutes, weekStartOf, weekText } from "./time";
import type { ReminderSettings } from "./types";

export interface Clock {
  date: string;
  time: string;
}
export type ReminderPhase = "BEFORE" | "OPEN" | "LAST_CALL" | "OVERDUE";
export interface Reminder {
  key: string;
  title: string;
  body: string;
  href: string;
}

const abs = (date: string, time: string) => dayNumber(date) * 1440 + toMinutes(time);

/** Tuần cần khai báo luôn là tuần kế tiếp. */
export function reminderWindow(now: Clock, r: ReminderSettings) {
  const thisWeek = weekStartOf(now.date);
  const deadlineDate = addDays(thisWeek, r.deadlineWeekday);
  const managerDeadlineDate = addDays(thisWeek, r.managerDeadlineWeekday);
  const t = abs(now.date, now.time);
  const open = abs(addDays(thisWeek, r.openWeekday), r.openTime);
  const deadline = abs(deadlineDate, r.deadlineTime);
  const phase: ReminderPhase = t < open ? "BEFORE" : t >= deadline ? "OVERDUE" : t >= deadline - r.lastCallHours * 60 ? "LAST_CALL" : "OPEN";
  return {
    targetWeek: addDays(thisWeek, 7),
    phase,
    deadlineText: `${r.deadlineTime} ngày ${dayMonth(deadlineDate)}`,
    managerDeadlineText: `${r.managerDeadlineTime} ngày ${dayMonth(managerDeadlineDate)}`,
    managerOverdue: t >= abs(managerDeadlineDate, r.managerDeadlineTime),
  };
}

export function dueReminders(input: {
  now: Clock;
  settings: ReminderSettings;
  /** Có hồ sơ nhân viên đang làm → cần tự khai báo. */
  mustDeclare: boolean;
  hasDeclared: boolean;
  manager?: { missing: number; unsentStores: { id: string; name: string }[] };
}): Reminder[] {
  const { settings, manager } = input;
  if (!settings.enabled) return [];
  const w = reminderWindow(input.now, settings);
  if (w.phase === "BEFORE") return [];
  const week = weekText(w.targetWeek);
  const out: Reminder[] = [];

  if (input.mustDeclare && !input.hasDeclared) {
    out.push({
      key: `declare:${w.targetWeek}:${w.phase}`,
      title: { OPEN: "Tới giờ khai báo lịch tuần sau", LAST_CALL: "Sắp hết hạn khai báo lịch", OVERDUE: "Đã quá hạn khai báo lịch" }[w.phase],
      body:
        w.phase === "OVERDUE"
          ? `Bạn chưa khai báo lịch tuần ${week}. Hãy khai báo ngay để quản lý kịp xếp ca.`
          : `Khai báo thời gian rảnh tuần ${week} trước ${w.deadlineText}.`,
      href: `/dang-ky-lich?tuan=${w.targetWeek}`,
    });
  }
  if (manager && manager.missing > 0) {
    out.push({
      key: `team:${w.targetWeek}:${w.phase}`,
      title: w.phase === "OVERDUE" ? `${manager.missing} nhân viên quá hạn khai báo` : `${manager.missing} nhân viên chưa khai báo lịch`,
      body: `Lịch tuần ${week}, hạn ${w.deadlineText}. Mở bảng tổng hợp để nhắc từng người.`,
      href: `/yeu-cau-ca?tab=lich-ranh&tuan=${w.targetWeek}`,
    });
  }
  if (manager && w.phase === "OVERDUE") {
    for (const s of manager.unsentStores) {
      out.push({
        key: `submit:${w.targetWeek}:${s.id}:${w.managerOverdue ? "OVERDUE" : "OPEN"}`,
        title: w.managerOverdue ? `Quá hạn gửi lịch ${s.name}` : `Tới giờ xếp lịch ${s.name}`,
        body: `Lịch tuần ${week} cần gửi duyệt trước ${w.managerDeadlineText}.`,
        href: `/lich-lam-viec?ch=${s.id}&ngay=${w.targetWeek}`,
      });
    }
  }
  return out;
}
