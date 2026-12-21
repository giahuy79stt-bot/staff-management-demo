/**
 * Đọc lịch từ CHỮ dán vào (chép từ Notes, hoặc chép chữ trong ảnh bằng Live Text của iPhone). Không dùng AI, không tốn phí.
 *
 * Trả về cùng dạng với kết quả AI (AiReading) để dùng chung toàn bộ bước ghép tên, kiểm tra và tạo lịch nháp.
 * Nguyên tắc giống AI: không đoán. Dòng không hiểu được đưa vào "không đọc được" để quản lý tự nhập.
 *
 * Các kiểu viết hiểu được (mỗi dòng một ý, thứ tự tùy ý):
 *   23/12            Thứ 2 23/12        T4         Chủ nhật        → đổi ngày
 *   Chicken Talk:    Net Talk           CT 23/12                   → đổi cửa hàng (có thể kèm ngày)
 *   Khoa 10h-14h, 17h-22h                                          → một người nhiều khung giờ
 *   Khoa (bếp): 10:00 - 14:00          Khoa - PV 10-14             → kèm kỹ năng
 *   10h-14h: Khoa, Linh                Ca sáng 10-14: Khoa, Linh   → nhiều người cùng giờ
 *   Ca tối 17h-22h  (dòng sau)  Khoa  (dòng sau)  Linh            → khối giờ rồi danh sách tên
 *   Khoa từ 17h                                                    → thiếu giờ kết thúc, cần nhập
 */
import type { Store } from "@/domain/types";
import { addDays } from "@/domain/scheduling/time";
import { matchStore } from "./match";
import { isIsoDate, parseTime, plain } from "./normalize";
import type { AiAssignment, AiReading, AiShift } from "./types";

export interface TextParseOptions {
  /** Hôm nay "YYYY-MM-DD" (giờ Việt Nam): dùng để suy ra năm và ngày theo thứ. */
  today: string;
  /** Ngày dùng khi chữ dán vào không ghi ngày. */
  defaultDate?: string;
  /** Cửa hàng dùng khi chữ dán vào không ghi cửa hàng. */
  defaultStoreId?: string;
  stores: Pick<Store, "id" | "code" | "name" | "active">[];
}

export const TEXT_LIMIT = 20_000;

// Một mốc giờ: 10 · 10h · 10h30 · 10:30 · 16.00 · 10g30 · 4pm · 2h chiều. Chữ số đầu tiên bắt buộc (không bắt nhầm vào tên).
const TIME = String.raw`\d[\dOo]?(?:\s*[:hHgG.]\s*[\dOo]{0,2})?(?:\s*(?:am|pm|AM|PM|sáng|chiều|tối|trưa))?`;
const DASH = String.raw`\s*(?:-|–|—|~|→|=>|>|đến|tới|den|to)\s*`;
const RANGE = new RegExp(String.raw`(?<![\p{L}\d])(${TIME})${DASH}(${TIME})(?![\p{L}\d])`, "gu");
// "từ 17h", "17h - đóng cửa", "17h-?" : chỉ có giờ bắt đầu.
const OPEN = new RegExp(String.raw`(?:(?:^|\s)(?:từ|tu|from)\s+(${TIME})(?![\p{L}\d])|(?<![\p{L}\d])(${TIME})\s*(?:-|–|đến|tới)\s*(?:đóng cửa|dong cua|hết ca|het ca|close|\?+)?\s*(?=$|[,;]))`, "giu");
const DATE = /(?<!\d)(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?(?!\d)/;
const DATE_WORD = /ngày\s*(\d{1,2})\s*[.\-]\s*(\d{1,2})(?:\s*[.\-]\s*(\d{2,4}))?/i;
const BULLET = /^(?:[\s>*•·◦▪●○☐☑✓✔+\-–—]+|\d{1,2}[.)]\s+)/;
const NAME_SPLIT = /\s*(?:,|;|&|\+|\/|\bvà\b|\band\b)\s*/i;
/** Chữ đầu dòng chỉ là nhãn ca, không phải tên người. */
const LABEL = /^(?:ca|khung|block|sang|chieu|toi|trua|dem|ca sang|ca chieu|ca toi|ca trua|ca dem)(?:\s+\w{1,8})?$/;
/** Thứ trong tuần → getUTCDay (0 = Chủ nhật). */
const WEEKDAYS: [RegExp, number][] = [
  [/\b(?:chu nhat|cn)\b/, 0],
  [/\b(?:thu\s*(?:2|hai)|t\s*2)\b/, 1],
  [/\b(?:thu\s*(?:3|ba)|t\s*3)\b/, 2],
  [/\b(?:thu\s*(?:4|tu)|t\s*4)\b/, 3],
  [/\b(?:thu\s*(?:5|nam)|t\s*5)\b/, 4],
  [/\b(?:thu\s*(?:6|sau)|t\s*6)\b/, 5],
  [/\b(?:thu\s*(?:7|bay)|t\s*7)\b/, 6],
];

const pad = (n: number) => String(n).padStart(2, "0");
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const trimPunct = (s: string) => s.replace(/^[\s:=,;.\-–—>|]+|[\s:=,;.\-–—>|]+$/g, "").trim();

/** Ngày ghi trong dòng. Không ghi năm thì lấy năm gần hôm nay nhất (lịch tháng 1 viết vào cuối tháng 12 là năm sau). */
function findDate(line: string, today: string): { iso: string | null; text: string } | null {
  const m = line.match(DATE) ?? line.match(DATE_WORD);
  if (!m) return null;
  const d = Number(m[1]), mo = Number(m[2]);
  const thisYear = Number(today.slice(0, 4));
  const years = m[3] ? [Number(m[3].length === 2 ? `20${m[3]}` : m[3])] : [thisYear, thisYear + 1, thisYear - 1];
  const valid = years.map((y) => `${y}-${pad(mo)}-${pad(d)}`).filter((iso) => isIsoDate(iso) && new Date(`${iso}T00:00:00Z`).getUTCDate() === d);
  const near = m[3] ? valid[0] : valid.find((iso) => iso >= addDays(today, -60) && iso <= addDays(today, 300));
  return { iso: near ?? null, text: m[0] };
}

/** Chỉ ghi thứ (vd "Thứ 2"): lấy ngày gần nhất từ hôm nay trở đi. */
function findWeekday(line: string, today: string): { iso: string; text: string } | null {
  const p = plain(line);
  for (const [re, wd] of WEEKDAYS) {
    const m = p.match(re);
    if (m) return { iso: addDays(today, (wd - weekday(today) + 7) % 7), text: m[0] };
  }
  return null;
}

function toShift(raw: string, start: string | undefined, end: string | undefined): AiShift {
  return { start_at: start ? parseTime(start) : null, end_at: end ? parseTime(end) : null, raw_text: raw.trim().slice(0, 200) };
}

/** Các khung giờ trong một dòng và phần chữ còn lại trước/sau chúng. */
function findShifts(line: string) {
  const found: { index: number; end: number; shift: AiShift }[] = [];
  for (const m of line.matchAll(RANGE)) found.push({ index: m.index!, end: m.index! + m[0].length, shift: toShift(m[0], m[1], m[2]) });
  for (const m of line.matchAll(OPEN)) {
    const at = m.index! + (m[0].length - m[0].trimStart().length);
    if (found.some((f) => at < f.end && f.index < at + m[0].length)) continue;
    found.push({ index: at, end: m.index! + m[0].length, shift: toShift(m[0], m[1] ?? m[2], undefined) });
  }
  found.sort((a, b) => a.index - b.index);
  if (!found.length) return null;
  return { shifts: found.map((f) => f.shift), before: line.slice(0, found[0].index), after: line.slice(found.at(-1)!.end) };
}

/** "Khoa - bếp" → tên và kỹ năng; "Khoa" → chỉ tên. */
function splitNameSkill(text: string): { name: string; skill: string | null } {
  const [name, ...rest] = text.split(/\s+[-–—|]\s+/);
  const skill = trimPunct(rest.join(" "));
  return { name: trimPunct(name), skill: skill || null };
}

function assignment(name: string, skill: string | null, shifts: AiShift[], raw: string, lineNo: number): AiAssignment {
  const reasons: string[] = [];
  for (const s of shifts) {
    if (s.start_at && s.end_at && s.end_at < s.start_at && Number(s.end_at.slice(0, 2)) < 12) {
      reasons.push(`Giờ kết thúc ${s.end_at} sớm hơn giờ bắt đầu ${s.start_at} trong “${s.raw_text}” – nếu là buổi chiều hãy sửa lại (vd 14:00).`);
    }
  }
  const missing = shifts.some((s) => !s.start_at || !s.end_at);
  const clean = !reasons.length && !missing && /\p{L}/u.test(name);
  return {
    employee_name: name.slice(0, 120), skill: skill?.slice(0, 60) ?? null, shifts, confidence: clean ? 0.95 : 0.6,
    needs_review: !clean, review_reasons: reasons, raw_text: raw.trim().slice(0, 500), location: `dòng ${lineNo}`,
  };
}

export function parseScheduleText(text: string, opts: TextParseOptions): AiReading {
  const stores = opts.stores.filter((s) => s.active);
  const defaultStore = stores.find((s) => s.id === opts.defaultStoreId);
  let date: { iso: string | null; text: string } = { iso: opts.defaultDate && isIsoDate(opts.defaultDate) ? opts.defaultDate : null, text: "" };
  let store: { name: string | null; text: string } = { name: defaultStore?.name ?? null, text: "" };
  let block: { shifts: AiShift[]; raw: string } | null = null;

  const groups = new Map<string, AiReading["groups"][number]>();
  const groupFor = () => {
    const key = `${date.iso ?? date.text}|${store.name ?? store.text}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { image: 0, work_date: date.iso, date_text: date.text, store_name: store.name, store_text: store.text, assignments: [] }));
    return g;
  };
  const unreadable: AiReading["unreadable"] = [];

  for (const [i, raw] of text.slice(0, TEXT_LIMIT).split(/\r?\n/).entries()) {
    const lineNo = i + 1;
    let line = raw.replace(BULLET, "").trim();
    if (!line) continue;
    // Kỹ năng trong ngoặc: "Khoa (bếp) 10-14".
    const paren = line.match(/\(([^)]{1,40})\)/);
    if (paren) line = line.replace(paren[0], " ").replace(/\s+/g, " ").trim();
    const found = findShifts(line);

    if (!found) {
      // Dòng tiêu đề: ngày, thứ, cửa hàng (có thể nhiều thứ trên một dòng).
      const d = findDate(line, opts.today) ?? findWeekday(line, opts.today);
      const rest = trimPunct(d ? line.replace(d.text, " ") : line).replace(/^(?:ngày|lịch|lich|thứ\s*\S+|t\d|cn|chủ nhật)\b/i, "").trim();
      const storeId = rest ? matchStore([rest], stores) : undefined;
      if (d || storeId) {
        if (d) date = { iso: d.iso, text: trimPunct(line) };
        if (storeId) store = { name: stores.find((s) => s.id === storeId)!.name, text: rest };
        block = null;
        continue;
      }
      // Tên nằm dưới một dòng khối giờ ("Ca tối 17h-22h").
      if (block && /\p{L}/u.test(line) && line.length <= 120) {
        for (const part of line.split(NAME_SPLIT).filter(Boolean)) {
          const { name, skill } = splitNameSkill(part);
          if (name) groupFor().assignments.push(assignment(name, paren?.[1] ?? skill, block.shifts, `${block.raw} / ${raw}`, lineNo));
        }
        continue;
      }
      unreadable.push({ image: 0, location: `dòng ${lineNo}`, raw_text: raw.trim().slice(0, 500) });
      continue;
    }

    const before = trimPunct(found.before);
    const after = trimPunct(found.after);
    const beforeIsLabel = !before || LABEL.test(plain(before));
    let names: string;
    let skill: string | null = paren?.[1] ?? null;
    if (!beforeIsLabel) {
      names = before;
      if (!skill && after && after.length <= 30) skill = after;
    } else if (after) {
      names = after;
    } else {
      // Chỉ có giờ: các dòng tên phía dưới thuộc khối giờ này.
      block = { shifts: found.shifts, raw: raw.trim() };
      continue;
    }
    for (const part of names.split(NAME_SPLIT).filter(Boolean)) {
      const p = splitNameSkill(part);
      if (p.name) groupFor().assignments.push(assignment(p.name, skill ?? p.skill, found.shifts, raw, lineNo));
    }
  }

  return { groups: [...groups.values()].filter((g) => g.assignments.length), unreadable, image_quality: [] };
}
