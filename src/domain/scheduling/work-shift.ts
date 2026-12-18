/**
 * CA LÀM (WorkShift) là đơn vị xếp lịch: tên, ngày, giờ, trạng thái riêng.
 * Mỗi ca có nhiều dòng vị trí (ShiftRow); mỗi người gắn với đúng một dòng qua ShiftAssignment.
 * Tên, ngày, giờ chỉ lưu ở ca làm; `Shift` là dòng vị trí đã ghép sẵn thông tin đó để bộ máy xếp ca dùng.
 */
import type { ScheduleStatus, Shift, ShiftRow, WorkShift } from "./types";

export function composeShifts(workShifts: WorkShift[], rows: ShiftRow[]): Shift[] {
  const byId = new Map(workShifts.map((w) => [w.id, w]));
  return rows.flatMap((r) => {
    const w = byId.get(r.workShiftId);
    return w ? [{ ...r, scheduleId: w.scheduleId, storeId: w.storeId, templateId: w.templateId, name: w.name, date: w.date, start: w.start, end: w.end, status: w.status }] : [];
  });
}

/** Trạng thái chung của cả tuần = ca đi chậm nhất. Chỉ để hiển thị; quyền sửa luôn xét theo từng ca. */
export function rollupStatus(statuses: ScheduleStatus[]): ScheduleStatus {
  if (statuses.includes("PROPOSED")) return "PROPOSED";
  if (!statuses.length || statuses.includes("DRAFT")) return "DRAFT";
  if (statuses.includes("PENDING_APPROVAL")) return "PENDING_APPROVAL";
  return statuses.includes("APPROVED") ? "APPROVED" : "PUBLISHED";
}

type Slot = Pick<WorkShift, "date" | "name" | "start" | "end">;
export const sameSlot = (a: Slot, b: Slot) => a.date === b.date && a.start === b.start && a.end === b.end && a.name.toLocaleLowerCase("vi") === b.name.toLocaleLowerCase("vi");
