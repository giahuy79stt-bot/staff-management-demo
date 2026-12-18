/** Phép tính ngày giờ cho xếp ca. Giờ Việt Nam (UTC+7, không có giờ mùa hè). */
import type { Shift } from "./types";

type Span = Pick<Shift, "date" | "start" | "end">;

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const DAY = 86_400_000;
export const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY);
export const isoFromDay = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => isoFromDay(dayNumber(iso) + n);

/** 0 = Thứ 2 ... 6 = Chủ nhật (01/01/1970 là Thứ 5). */
export const weekdayOf = (iso: string) => (((dayNumber(iso) + 3) % 7) + 7) % 7;
export const weekStartOf = (iso: string) => addDays(iso, -weekdayOf(iso));
export const weekDates = (weekStart: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

/** Khoảng thời gian tuyệt đối (phút). Ca qua đêm kết thúc ở ngày hôm sau. */
export function interval(s: Span): [number, number] {
  const base = dayNumber(s.date) * 1440;
  const start = toMinutes(s.start);
  const end = toMinutes(s.end);
  return [base + start, base + end + (end <= start ? 1440 : 0)];
}

export const shiftHours = (s: Pick<Span, "start" | "end">) => {
  const [a, b] = interval({ date: "2000-01-03", start: s.start, end: s.end });
  return (b - a) / 60;
};

export const overlaps = (a: [number, number], b: [number, number]) => a[0] < b[1] && b[0] < a[1];
export const isOvernight = (s: Pick<Span, "start" | "end">) => toMinutes(s.end) <= toMinutes(s.start);

/** Thời điểm hiện tại theo giờ Việt Nam, không phụ thuộc múi giờ máy chủ. */
export function vnNow(now: Date = new Date()) {
  const iso = new Date(now.getTime() + 7 * 3_600_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/** Ca đã bắt đầu chưa? */
export const hasStarted = (s: Pick<Span, "date" | "start">, now: { date: string; time: string }) => `${s.date}T${s.start}` <= `${now.date}T${now.time}`;

export const hoursText = (h: number) => `${Number(h.toFixed(1)).toLocaleString("vi-VN")} giờ`;
export const dayMonth = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
export const weekText = (weekStart: string) => `${dayMonth(weekStart)} – ${dayMonth(addDays(weekStart, 6))}`;
