import { weekStartOf } from "@/domain/scheduling/time";

type Raw = string | string[] | undefined;
export const oneParam = (v: Raw) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Ngày hợp lệ từ đường dẫn, sai thì dùng giá trị mặc định. */
export function dateParam(v: Raw, fallback: string) {
  const s = oneParam(v);
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(s)) return fallback;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? fallback : s;
}
export const weekParam = (v: Raw, fallback: string) => weekStartOf(dateParam(v, fallback));
