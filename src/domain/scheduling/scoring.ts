/** LỚP 2 – CHẤM ĐIỂM ỨNG VIÊN (chỉ áp dụng cho người đã qua mọi điều kiện bắt buộc). */
import type { Employee } from "@/domain/types";
import { checkHard, weeklyHours, type EngineContext, type Violation } from "./constraints";
import { hourlyRate } from "./cost";
import { hoursNotices } from "./labor";
import { addDays, dayNumber, hoursText, shiftHours, toMinutes, weekdayOf } from "./time";
import type { ScoreBreakdown, ScoreWeights, Shift } from "./types";

export interface Candidate {
  employee: Employee;
  breakdown: ScoreBreakdown;
  reasons: string[];
  /** Nhận ca này sẽ có điểm cần rà soát về giờ làm. Vẫn đủ điều kiện, chỉ đứng sau người không vướng. */
  caution: boolean;
}

export const WEIGHT_LABEL: Record<keyof ScoreWeights, string> = {
  skill: "Phù hợp kỹ năng",
  availability: "Thời gian rảnh",
  balance: "Phân bổ giờ làm",
  cost: "Chi phí nhân sự",
  continuity: "Tính liên tục của ca",
  preference: "Nguyện vọng nhân viên",
};
export const WEIGHT_KEYS = Object.keys(WEIGHT_LABEL) as (keyof ScoreWeights)[];

const clamp = (n: number) => Math.max(0, Math.min(1, n));

function skillScore(ctx: EngineContext, e: Employee, s: Shift): number {
  const reqs = ctx.positions.get(s.positionId)?.requirements ?? [];
  if (!reqs.length) return 0.6;
  // Vừa đủ hạng = 0,6; hơn 1 bậc = 0,8; hơn từ 2 bậc = 1.
  return reqs.reduce((n, r) => n + clamp(0.6 + 0.2 * ((ctx.levels.get(`${e.id}|${r.skillId}|${s.storeId}`) ?? 0) - r.minLevel)), 0) / reqs.length;
}

function availabilityScore(ctx: EngineContext, e: Employee, s: Shift): [number, string] {
  const start = toMinutes(s.start);
  const end = toMinutes(s.end) <= start ? 1440 : toMinutes(s.end);
  const covers = (x: { from: string; to: string }) => toMinutes(x.from) <= start && toMinutes(x.to) >= end;
  const dated = ctx.availability.filter((a) => a.employeeId === e.id && a.date === s.date && a.kind === "AVAILABLE");
  if (dated.length) return dated.some(covers) ? [1, "Đã đăng ký rảnh"] : [0.1, "Ngoài khung giờ đã đăng ký rảnh"];
  const weekly = e.availability.filter((a) => a.weekday === weekdayOf(s.date));
  if (weekly.some(covers)) return [0.8, "Thường rảnh khung giờ này"];
  return e.availability.length ? [0.2, "Ngoài lịch rảnh thường lệ"] : [0.4, "Chưa khai báo lịch rảnh"];
}

function continuityScore(ctx: EngineContext, e: Employee, s: Shift): [number, string?] {
  const mine = (ctx.workload.get(e.id) ?? []).filter((x) => x.id !== s.id && x.storeId === s.storeId);
  const sameDays = [addDays(s.date, -1), addDays(s.date, -7)];
  if (mine.some((x) => x.positionId === s.positionId && x.start === s.start && sameDays.includes(x.date))) return [1, "Đã quen ca này"];
  const recent = mine.some((x) => {
    const gap = dayNumber(s.date) - dayNumber(x.date);
    return gap > 0 && gap <= 7;
  });
  return [recent ? 0.5 : 0];
}

function preferenceScore(ctx: EngineContext, e: Employee, s: Shift): [number, string?] {
  const mine = ctx.requests.filter((r) => r.employeeId === e.id && r.date === s.date && (r.status === "PENDING" || r.status === "APPROVED"));
  const match = mine.filter((r) => r.storeId === s.storeId && r.templateId === s.templateId);
  if (match.some((r) => r.status === "APPROVED")) return [1, "Đăng ký ca đã được duyệt"];
  if (match.length) return [0.8, "Có đăng ký ca này"];
  return [mine.length ? 0.1 : 0.4];
}

/**
 * Phân bổ giờ làm. Không giả định mọi người phải làm bằng nhau:
 * - Có nêu số giờ mong muốn: càng còn xa mức đó càng được ưu tiên, đạt rồi thì 0 điểm (vẫn xếp được).
 * - Chưa nêu: so với người đang nhiều giờ nhất trong nhóm đủ điều kiện, để ca không dồn vào một người.
 */
const balanceScore = (hours: number, target: number | undefined, busiest: number, shift: Shift) =>
  clamp(1 - hours / (target ?? busiest + shiftHours(shift)));

export function rankCandidates(ctx: EngineContext, shift: Shift) {
  const blocked: { employee: Employee; violations: Violation[] }[] = [];
  const passed: Employee[] = [];
  for (const employee of ctx.employees) {
    const violations = checkHard(ctx, employee, shift);
    if (violations.length) blocked.push({ employee, violations });
    else passed.push(employee);
  }

  const rates = passed.map((e) => hourlyRate(e, ctx.rules)).filter((r): r is number => r !== null);
  const min = Math.min(...rates);
  const max = Math.max(...rates);
  const hoursOf = (e: Employee) => weeklyHours(ctx.workload.get(e.id) ?? [], shift.date);
  const busiest = Math.max(0, ...passed.map(hoursOf));
  const w = ctx.rules.weights;
  const sum = WEIGHT_KEYS.reduce((n, k) => n + w[k], 0) || 1;

  const eligible: Candidate[] = passed.map((employee) => {
    const rate = hourlyRate(employee, ctx.rules);
    const hours = hoursOf(employee);
    const target = ctx.targets.get(employee.id);
    const [availability, availabilityReason] = availabilityScore(ctx, employee, shift);
    const [continuity, continuityReason] = continuityScore(ctx, employee, shift);
    const [preference, preferenceReason] = preferenceScore(ctx, employee, shift);
    const part: ScoreWeights = {
      skill: skillScore(ctx, employee, shift),
      availability,
      balance: balanceScore(hours, target, busiest, shift),
      // Chưa có mức lương → điểm trung lập, không đoán.
      cost: rate === null ? 0.5 : max === min ? 1 : 1 - (rate - min) / (max - min),
      continuity,
      preference,
    };
    const total = (WEIGHT_KEYS.reduce((n, k) => n + part[k] * w[k], 0) / sum) * 100;
    const reasons = [
      part.skill >= 0.8 ? "Kỹ năng vượt yêu cầu" : "Đủ kỹ năng",
      availabilityReason,
      target === undefined ? `Đang có ${hoursText(hours)} trong tuần` : `Đang có ${hoursText(hours)}, mong muốn ${hoursText(target)}/tuần`,
      continuityReason,
      preferenceReason,
    ].filter((r): r is string => !!r);
    return { employee, breakdown: { ...part, total }, reasons, caution: hoursNotices(ctx.workload.get(employee.id) ?? [], shift).length > 0 };
  });
  eligible.sort((a, b) => Number(a.caution) - Number(b.caution) || b.breakdown.total - a.breakdown.total || a.employee.id.localeCompare(b.employee.id));
  return { eligible, blocked };
}

/**
 * Bản điểm gửi ra giao diện: bỏ hẳn phần chi phí và tính lại tổng từ các tiêu chí còn lại,
 * để không suy ngược ra mức lương của từng người.
 */
export function hideCost(b: ScoreBreakdown, w: ScoreWeights): Omit<ScoreBreakdown, "cost"> {
  const keys = WEIGHT_KEYS.filter((k) => k !== "cost");
  const sum = keys.reduce((n, k) => n + w[k], 0) || 1;
  return {
    skill: b.skill,
    availability: b.availability,
    balance: b.balance,
    continuity: b.continuity,
    preference: b.preference,
    total: (keys.reduce((n, k) => n + b[k] * w[k], 0) / sum) * 100,
  };
}
