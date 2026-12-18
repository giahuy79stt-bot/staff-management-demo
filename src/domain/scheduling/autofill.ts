/** Đề xuất người cho các chỗ còn trống. Chỉ trả về đề xuất – không tự ghi vào lịch. */
import { canWorkAt, checkHard, VIOLATION_SUMMARY, weeklyHours, type EngineContext, type ViolationCode } from "./constraints";
import { rankCandidates, type Candidate } from "./scoring";
import { interval, shiftHours } from "./time";
import type { ProposalItem, Shift, Shortage } from "./types";

/** Giải thích vì sao một ca còn thiếu `missing` người. */
export function explainShortage(ctx: EngineContext, s: Shift, missing: number): Shortage {
  const inShift = (id: string) => (ctx.workload.get(id) ?? []).some((x) => x.id === s.id);
  const local = rankCandidates(ctx, s).blocked.filter((b) => canWorkAt(b.employee, s.storeId) && b.employee.status !== "RESIGNED" && !inShift(b.employee.id));
  const count = new Map<ViolationCode, number>();
  for (const b of local) {
    const codes = b.violations.map((v) => v.code);
    const code = codes.includes("POSITION") ? "POSITION" : codes[0];
    count.set(code, (count.get(code) ?? 0) + 1);
  }
  return {
    shiftId: s.id,
    missing,
    summary: local.length
      ? [...count].sort((a, b) => b[1] - a[1]).map(([code, n]) => `${n} người ${VIOLATION_SUMMARY[code]}`)
      : ["Chưa có nhân viên nào được phép làm tại cửa hàng này"],
    // Chỉ liệt kê chi tiết người đúng vị trí; người khác vị trí đã được đếm ở trên.
    people: local
      .filter((b) => !b.violations.some((v) => v.code === "POSITION"))
      .map((b) => ({ employeeId: b.employee.id, messages: b.violations.map((v) => v.message) })),
  };
}

/**
 * Cân bằng giờ làm: chuyển lượt từ người nhiều giờ sang người ít giờ hơn, chỉ khi người nhận
 * đủ mọi điều kiện bắt buộc, không phải làm ngoài khung giờ đã đăng ký rảnh, và không phát sinh cảnh báo giờ làm mới.
 * Tôn trọng giờ mong muốn: không lấy bớt của người chưa vượt mức mình muốn, không giao quá mức người nhận muốn.
 * Mỗi lần chuyển đều làm khoảng cách hẹp lại nên vòng lặp luôn dừng.
 */
function rebalance(ctx: EngineContext, shifts: Shift[], items: ProposalItem[], fixed: number): boolean {
  const byId = new Map(shifts.map((s) => [s.id, s]));
  const load = (id: string) => ctx.workload.get(id) ?? [];
  let changed = false;
  for (let moved = true; moved; ) {
    moved = false;
    for (const item of items.slice(fixed)) {
      const s = byId.get(item.shiftId)!;
      const hours = shiftHours(s);
      const from = item.employeeId;
      const fromHours = weeklyHours(load(from), s.date);
      if (fromHours <= (ctx.targets.get(from) ?? 0)) continue;
      const to = rankCandidates(ctx, s).eligible
        .map((c) => ({ ...c, hours: weeklyHours(load(c.employee.id), s.date) }))
        .filter((c) =>
          !load(c.employee.id).some((x) => x.id === s.id) && c.hours + hours < fromHours && c.hours + hours <= (ctx.targets.get(c.employee.id) ?? Infinity) &&
          c.breakdown.availability >= Math.min(0.4, item.breakdown.availability) && !c.caution)
        .sort((a, b) => a.hours - b.hours || b.breakdown.total - a.breakdown.total)[0];
      if (!to) continue;
      ctx.workload.set(from, load(from).filter((x) => x.id !== s.id));
      ctx.workload.set(to.employee.id, [...load(to.employee.id), s]);
      Object.assign(item, { employeeId: to.employee.id, breakdown: to.breakdown, reasons: to.reasons });
      moved = changed = true;
    }
  }
  return changed;
}

/** Sau khi san giờ, tính lại điểm và lý do theo đúng thứ tự danh sách để số giờ hiển thị không bị cũ. */
function explainAgain(base: EngineContext, shifts: Shift[], items: ProposalItem[]): ProposalItem[] {
  const ctx: EngineContext = { ...base, workload: new Map(base.workload) };
  return items.map((item) => {
    const s = shifts.find((x) => x.id === item.shiftId)!;
    const c = rankCandidates(ctx, s).eligible.find((x) => x.employee.id === item.employeeId);
    ctx.workload.set(item.employeeId, [...(ctx.workload.get(item.employeeId) ?? []), s]);
    return c ? { ...item, breakdown: c.breakdown, reasons: c.reasons } : item;
  });
}

export function autofill(base: EngineContext, shifts: Shift[], assignedCount: Map<string, number>) {
  const ctx: EngineContext = { ...base, workload: new Map([...base.workload].map(([k, v]) => [k, [...v]])) };
  const open = new Map(shifts.map((s) => [s.id, s.headcount - (assignedCount.get(s.id) ?? 0)]));
  const left = (s: Shift) => open.get(s.id) ?? 0;
  const items: ProposalItem[] = [];

  // Nhớ sẵn ai đủ điều kiện cho từng ca; xếp một người chỉ làm thay đổi điều kiện của chính người đó.
  const inShift = (s: Shift, id: string) => (ctx.workload.get(id) ?? []).some((x) => x.id === s.id);
  const fits = new Map(shifts.map((s) => [s.id, new Set(ctx.employees.filter((e) => !inShift(s, e.id) && checkHard(ctx, e, s).length === 0).map((e) => e.id))]));

  const place = (s: Shift, c: Candidate) => {
    ctx.workload.set(c.employee.id, [...(ctx.workload.get(c.employee.id) ?? []), s]);
    for (const x of shifts) {
      const set = fits.get(x.id)!;
      if (set.has(c.employee.id) && (x.id === s.id || checkHard(ctx, c.employee, x).length > 0)) set.delete(c.employee.id);
    }
    open.set(s.id, left(s) - 1);
    items.push({ shiftId: s.id, employeeId: c.employee.id, breakdown: c.breakdown, reasons: c.reasons });
  };
  const candidates = (s: Shift) => rankCandidates({ ...ctx, employees: ctx.employees.filter((e) => fits.get(s.id)!.has(e.id)) }, s).eligible;

  // 1) Ưu tiên đăng ký ca đã được quản lý duyệt. Các lượt này được giữ nguyên ở bước san giờ.
  for (const s of shifts) {
    for (const r of ctx.requests) {
      if (left(s) <= 0) break;
      if (r.status !== "APPROVED" || r.storeId !== s.storeId || r.date !== s.date || r.templateId !== s.templateId) continue;
      const c = candidates(s).find((x) => x.employee.id === r.employeeId);
      if (c) place(s, c);
    }
  }

  const fixed = items.length;

  // 2) Ca khó nhất trước (ít người đủ điều kiện so với số chỗ trống nhất). Khó ngang nhau thì xếp cho ngày
  //    đang ít người nhất, để phần thiếu rải đều thay vì dồn hết vào cuối tuần.
  const dayKey = (s: Shift) => `${s.storeId}|${s.date}`;
  const dayFill = () => {
    const days = new Map<string, { need: number; open: number }>();
    for (const s of shifts) {
      const d = days.get(dayKey(s)) ?? { need: 0, open: 0 };
      days.set(dayKey(s), { need: d.need + s.headcount, open: d.open + Math.max(0, left(s)) });
    }
    return new Map([...days].map(([k, d]) => [k, 1 - d.open / d.need]));
  };
  for (;;) {
    let best: { shift: Shift; slack: number; fill: number } | undefined;
    const filled = dayFill();
    for (const s of shifts) {
      const available = fits.get(s.id)!.size;
      if (left(s) <= 0 || !available) continue;
      const slack = available - left(s);
      const fill = filled.get(dayKey(s))!;
      const harder = best ? slack - best.slack || fill - best.fill || interval(s)[0] - interval(best.shift)[0] : -1;
      if (harder < 0) best = { shift: s, slack, fill };
    }
    if (!best) break;
    place(best.shift, candidates(best.shift)[0]);
  }

  // 3) San bớt giờ từ người đang nhiều sang người đang ít.
  const balanced = rebalance(ctx, shifts, items, fixed);
  return { items: balanced ? explainAgain(base, shifts, items) : items, shortages: shifts.filter((s) => left(s) > 0).map((s) => explainShortage(ctx, s, left(s))) };
}
