/**
 * Dựng bản nháp từ kết quả AI và kiểm tra bản nháp trước khi tạo lịch.
 * Kiểm tra dùng CHUNG bộ điều kiện bắt buộc của module Xếp ca (checkHard): cửa hàng, vị trí, kỹ năng, nghỉ phép, báo bận, trùng giờ, giới hạn riêng.
 */
import type { Employee, Position, Store } from "@/domain/types";
import { checkHard, type EngineContext } from "@/domain/scheduling/constraints";
import { dayMonth, isOvernight, shiftHours } from "@/domain/scheduling/time";
import type { Shift } from "@/domain/scheduling/types";
import { matchEmployee, matchPosition, matchStore } from "./match";
import { isIsoDate, isTime, parseTime } from "./normalize";
import { REVIEW_CONFIDENCE, type AiReading, type DraftDay, type DraftIssue, type DraftRow, type ImportDraft } from "./types";

interface Refs {
  employees: Employee[];
  stores: Store[];
  positions: Position[];
}

/** Mã ngắn cho từng ngày, dòng, khung giờ trong bản nháp. */
export const draftId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
const SURE: DraftRow["match"][] = ["code", "exact", "short", "initials", "manual"];

/** Chỉ chuyển dữ liệu AI sang dạng sửa được và đánh dấu chỗ cần xác nhận. Không thêm thông tin ảnh không có. */
export function buildDraft(reading: AiReading, refs: Refs): ImportDraft {
  const days: DraftDay[] = reading.groups.map((g) => {
    const storeId = matchStore([g.store_name, g.store_text], refs.stores.filter((s) => s.active));
    const store = refs.stores.find((s) => s.id === storeId);
    const rows = g.assignments.map((a): DraftRow => {
      const notes = [...a.review_reasons.filter(Boolean)];
      const m = matchEmployee(a.employee_name, refs.employees, storeId);
      const employee = refs.employees.find((e) => e.id === m.employeeId);
      if (m.status === "fuzzy") notes.push(`Tên “${a.employee_name}” gần giống ${employee?.fullName} – hãy xác nhận đúng người.`);
      if (m.status === "ambiguous") notes.push(`Có ${m.candidateIds.length} nhân viên hợp với tên “${a.employee_name}” – hãy chọn đúng người.`);
      if (m.status === "none") notes.push(`Không có nhân viên nào tên “${a.employee_name}”. Hãy chọn người trong danh sách hoặc xóa dòng. Hệ thống không tự tạo nhân viên mới.`);

      const pos = store ? matchPosition(a.skill ?? "", refs.positions, store.positionIds, employee) : { fromProfile: false };
      if (a.skill && !pos.positionId) notes.push(`Không tìm thấy vị trí “${a.skill}” ở cửa hàng này – hãy chọn vị trí.`);
      if (!a.skill && pos.positionId) notes.push("Ảnh không ghi kỹ năng; đã lấy vị trí duy nhất trong hồ sơ nhân viên.");

      const shifts = a.shifts.map((s) => {
        const start = parseTime(s.start_at) ?? "";
        const end = parseTime(s.end_at) ?? "";
        if (!start) notes.push(`Không đọc được giờ bắt đầu trong “${s.raw_text}”.`);
        if (!end) notes.push(`Thiếu hoặc không đọc được giờ kết thúc trong “${s.raw_text}”.`);
        return { id: draftId(), start, end, raw: s.raw_text.slice(0, 200) };
      });
      if (!shifts.length) notes.push("Ảnh không có khung giờ nào cho người này.");

      const confidence = clamp01(a.confidence);
      const needsReview =
        a.needs_review || confidence < REVIEW_CONFIDENCE || !SURE.includes(m.status) || !shifts.length ||
        shifts.some((s) => !s.start || !s.end) || (!!a.skill && !pos.positionId);
      return {
        id: draftId(), nameText: a.employee_name.slice(0, 120), employeeId: m.employeeId, match: m.status, candidateIds: m.candidateIds,
        skillText: (a.skill ?? "").slice(0, 120), positionId: pos.positionId, shifts, confidence, needsReview, reviewed: false,
        notes: [...new Set(notes)].slice(0, 20).map((n) => n.slice(0, 300)), rawText: a.raw_text.slice(0, 500), location: a.location.slice(0, 200),
      };
    });
    return {
      id: draftId(), date: isIsoDate(g.work_date) ? g.work_date : "", dateText: g.date_text.slice(0, 120), storeId,
      storeText: (g.store_text || g.store_name || "").slice(0, 120), image: Math.max(0, Math.min(20, Math.trunc(g.image) || 0)), rows,
    };
  });
  return {
    days,
    unreadable: reading.unreadable.slice(0, 100).map((u) => ({ image: u.image, location: u.location.slice(0, 200), raw_text: u.raw_text.slice(0, 500) })),
    quality: reading.image_quality.slice(0, 20).map((q) => ({ ...q, note: q.note.slice(0, 300) })),
  };
}

/** Một khung giờ sẵn sàng ghi vào lịch. */
export interface PlannedShift {
  dayId: string;
  rowId: string;
  shiftId: string;
  storeId: string;
  date: string;
  employeeId: string;
  positionId: string;
  start: string;
  end: string;
}

/** Các khung giờ đủ thông tin để ghi. Dòng thiếu thông tin bị bỏ qua ở đây và được báo lỗi trong validateDraft. */
export function planDraft(draft: ImportDraft): PlannedShift[] {
  return draft.days.flatMap((d) =>
    d.rows.flatMap((r) =>
      r.shifts.flatMap((s) =>
        d.storeId && isIsoDate(d.date) && r.employeeId && r.positionId && isTime(s.start) && isTime(s.end) && s.start !== s.end
          ? [{ dayId: d.id, rowId: r.id, shiftId: s.id, storeId: d.storeId, date: d.date, employeeId: r.employeeId, positionId: r.positionId, start: s.start, end: s.end }]
          : [],
      ),
    ),
  );
}

interface CheckEnv {
  ctx: EngineContext;
  stores: Store[];
  /** Hôm nay theo giờ Việt Nam. */
  today: string;
  /** Người dùng có được thao tác cửa hàng này không. */
  inScope: (storeId: string) => boolean;
}

/** Ca ảo để dùng chung bộ kiểm tra điều kiện của Xếp ca. */
export const virtualShift = (p: PlannedShift): Shift => ({
  id: `ai:${p.shiftId}`, workShiftId: `ai:${p.shiftId}`, positionId: p.positionId, headcount: 1, scheduleId: "", storeId: p.storeId,
  name: `Ca ${p.start}–${p.end}`, date: p.date, start: p.start, end: p.end, status: "DRAFT",
});

/**
 * Kiểm tra toàn bộ bản nháp. Trả về mọi vấn đề; có `error` thì chưa được tạo lịch.
 * Các khung giờ trong bản nháp được xét lần lượt như thể đã xếp, nên trùng giờ giữa hai dòng cũng bị phát hiện.
 */
export function validateDraft(draft: ImportDraft, env: CheckEnv): DraftIssue[] {
  const issues: DraftIssue[] = [];
  const err = (message: string, at: Omit<DraftIssue, "level" | "message"> = {}) => issues.push({ level: "error", message, ...at });
  const warn = (message: string, at: Omit<DraftIssue, "level" | "message"> = {}) => issues.push({ level: "warning", message, ...at });

  if (!draft.days.some((d) => d.rows.length)) err("Chưa có dòng lịch nào. Hãy thêm người và giờ làm, hoặc tải ảnh khác.");
  if (draft.unreadable.length) warn(`Có ${draft.unreadable.length} đoạn chữ AI không đọc được. Hãy xem ảnh gốc để không bỏ sót ai.`);
  for (const q of draft.quality.filter((x) => x.quality === "poor")) warn(`Ảnh ${q.image} chất lượng thấp${q.note ? `: ${q.note}` : ""}. Hãy đối chiếu kỹ với ảnh gốc.`);

  // Làm việc trên bản sao để không đụng tới dữ liệu đang có.
  const workload = new Map([...env.ctx.workload].map(([k, v]) => [k, [...v]]));
  const ctx: EngineContext = { ...env.ctx, workload };
  const names = new Map(env.ctx.employees.map((e) => [e.id, e.fullName]));

  for (const d of draft.days) {
    const day = { dayId: d.id };
    const store = env.stores.find((s) => s.id === d.storeId);
    if (!isIsoDate(d.date)) err(`Chưa có ngày làm việc${d.dateText ? ` (ảnh ghi “${d.dateText}”)` : ""}. Hãy chọn ngày.`, day);
    else if (d.date < env.today) err(`Ngày ${dayMonth(d.date)} đã qua, không thể xếp lịch.`, day);
    if (!d.storeId) err(`Chưa xác định cửa hàng${d.storeText ? ` (ảnh ghi “${d.storeText}”)` : ""}. Hãy chọn cửa hàng.`, day);
    else if (!store || !store.active) err("Cửa hàng không còn hoạt động.", day);
    else if (!env.inScope(store.id)) err(`Bạn không được giao cửa hàng ${store.name}.`, day);
    if (!d.rows.length) warn("Ngày này chưa có ai.", day);

    for (const r of d.rows) {
      const row = { dayId: d.id, rowId: r.id };
      const who = (r.employeeId && names.get(r.employeeId)) || r.nameText || "Dòng chưa có tên";
      if (!r.employeeId) err(`${who}: chưa chọn nhân viên.`, row);
      else if (!names.has(r.employeeId)) err(`${who}: nhân viên không còn trong hệ thống.`, row);
      if (!r.positionId) err(`${who}: chưa chọn kỹ năng / vị trí.`, row);
      else if (store && !store.positionIds.includes(r.positionId)) err(`${who}: vị trí này không có ở ${store.name}.`, row);
      if (r.needsReview && !r.reviewed) err(`${who}: dòng này cần quản lý kiểm tra. Đối chiếu với ảnh gốc hoặc chữ đã dán, rồi tích “Tôi đã kiểm tra dòng này”.`, row);
      if (!r.shifts.length) err(`${who}: chưa có khung giờ nào.`, row);

      for (const s of r.shifts) {
        const at = { ...row, shiftId: s.id };
        if (!isTime(s.start)) err(`${who}: thiếu hoặc sai giờ bắt đầu${s.raw ? ` (ảnh ghi “${s.raw}”)` : ""}.`, at);
        if (!isTime(s.end)) err(`${who}: thiếu hoặc sai giờ kết thúc${s.raw ? ` (ảnh ghi “${s.raw}”)` : ""}.`, at);
        if (!isTime(s.start) || !isTime(s.end)) continue;
        if (s.start === s.end) {
          err(`${who}: giờ bắt đầu và kết thúc trùng nhau (${s.start}).`, at);
          continue;
        }
        if (isOvernight(s)) warn(`${who}: ca ${s.start}–${s.end} kết thúc vào hôm sau. Nếu không phải ca qua đêm, hãy sửa giờ (ví dụ 2h chiều là 14:00).`, at);
        else if (shiftHours(s) > 12) warn(`${who}: khung ${s.start}–${s.end} dài hơn 12 giờ, hãy kiểm tra lại.`, at);
      }
    }
  }

  // Điều kiện bắt buộc của Xếp ca, xét lần lượt từng khung giờ đủ thông tin.
  for (const p of planDraft(draft)) {
    const e = ctx.employees.find((x) => x.id === p.employeeId);
    const store = env.stores.find((s) => s.id === p.storeId);
    if (!e || !store || !store.positionIds.includes(p.positionId) || p.date < env.today) continue;
    const shift = virtualShift(p);
    for (const v of checkHard(ctx, e, shift)) err(`${e.fullName} (${dayMonth(p.date)}, ${p.start}–${p.end}): ${v.message}.`, { dayId: p.dayId, rowId: p.rowId, shiftId: p.shiftId });
    workload.set(e.id, [...(workload.get(e.id) ?? []), shift]);
  }
  return issues;
}

/** Tóm tắt theo đúng định dạng JSON đã thống nhất – dùng để xem và xuất. */
export function draftSummary(draft: ImportDraft, refs: Pick<Refs, "employees" | "stores" | "positions">) {
  return draft.days.map((d) => ({
    work_date: d.date || null,
    store_name: refs.stores.find((s) => s.id === d.storeId)?.name ?? null,
    assignments: d.rows.map((r) => ({
      employee_name: refs.employees.find((e) => e.id === r.employeeId)?.fullName ?? r.nameText,
      skill: refs.positions.find((p) => p.id === r.positionId)?.name ?? (r.skillText || null),
      shifts: r.shifts.map((s) => ({ start_at: s.start || null, end_at: s.end || null })),
      confidence: r.confidence,
      needs_review: r.needsReview,
    })),
  }));
}
