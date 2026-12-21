/** Chuẩn hóa chữ do AI đọc được: giờ, ngày, tên. Chỉ đổi cách viết, không đoán thêm thông tin. */

/** Bỏ dấu, chữ thường, chỉ giữ chữ và số. "Nguyễn Thị Linh" → "nguyen thi linh". */
export function plain(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Đọc giờ theo các cách viết thường gặp: "10:00", "10h", "10h30", "10g30", "10.30", "1030", "9", "4pm", "21H".
 * Sửa lỗi OCR hay gặp: chữ O/o thành số 0, chữ l/I thành số 1.
 * Không đọc được thì trả về null – không đoán.
 */
export function parseTime(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.trim().toLowerCase().replace(/\s+/g, "");
  if (!s) return null;
  const pm = /pm$|chiều$|chieu$|tối$|toi$/.test(s);
  const am = /am$|sáng$|sang$/.test(s);
  s = s.replace(/(am|pm|chiều|chieu|tối|toi|sáng|sang)$/, "");
  // Lỗi OCR: chữ O/o đọc nhầm số 0, chữ l/I đọc nhầm số 1 – chỉ thay khi nằm cạnh chữ số hoặc dấu ngăn giờ.
  for (let i = 0; i < 4; i++) {
    const next = s.replace(/(?<=[\d:.hg])o|o(?=[\d:.hg])/g, "0").replace(/(?<=[\d:.])[li]|[li](?=[\d:.hg])/g, "1");
    if (next === s) break;
    s = next;
  }
  let m = s.match(/^(\d{1,2})(?:[:h.g](\d{1,2})?|p)?$/) ?? s.match(/^(\d{1,2})(\d{2})$/);
  if (!m) m = s.match(/^(\d{1,2})[:h.g](\d{2})p?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] === undefined ? 0 : Number(m[2].length === 1 ? `${m[2]}0` : m[2]);
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  if (h === 24 && min === 0) h = 0;
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Ngày "YYYY-MM-DD" có thật không. */
export function isIsoDate(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Khoảng cách chỉnh sửa (số ký tự phải thêm/bớt/đổi) giữa hai chuỗi. */
export function editDistance(a: string, b: string) {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = tmp;
    }
  }
  return prev[b.length];
}

/** Số ký tự sai cho phép khi so tên: tên ngắn chỉ cho sai 1, tên dài cho sai 2. */
export const typoAllowance = (s: string) => (s.length <= 3 ? 0 : s.length <= 6 ? 1 : 2);
