/** Định dạng hiển thị theo chuẩn Việt Nam. */

export const formatVnd = (n: number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(n);

export const formatMillions = (n: number) => `${(n / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr`;

/** "2026-12-17" → "17/12/2026" */
export function formatDate(isoDate?: string) {
  if (!isoDate) return "—";
  const [y, m, d] = isoDate.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
/** "2026-12-17" → "T5 17/12" */
export function formatDayShort(isoDate: string) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const wd = new Date(y, m - 1, d).getDay();
  return `${WEEKDAYS[wd]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

/** Ngày hôm nay theo giờ máy chủ, dạng YYYY-MM-DD. */
export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDaysIso(isoDate: string, n: number) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return localDate(new Date(y, m - 1, d + n));
}

/** Số năm/tháng đã làm việc. */
export function tenure(startDate: string) {
  const [y, m] = startDate.split("-").map(Number);
  const now = new Date();
  const months = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m);
  if (months < 1) return "Dưới 1 tháng";
  if (months < 12) return `${months} tháng`;
  return `${Math.floor(months / 12)} năm ${months % 12 ? `${months % 12} tháng` : ""}`.trim();
}

export function initials(name: string) {
  const parts = name.replace(/\(.*?\)/g, "").trim().split(/\s+/);
  return ((parts.at(-2)?.[0] ?? "") + (parts.at(-1)?.[0] ?? "")).toUpperCase();
}

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}
