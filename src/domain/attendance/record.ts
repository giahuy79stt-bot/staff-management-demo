/**
 * Ghép lịch đã công bố + lần quét + điều chỉnh thành từng LƯỢT LÀM VIỆC. Hàm thuần, thời gian tính bằng phút giờ Việt Nam.
 * Chủ quyết định 19/12/2026: làm ngoài ca (đến sớm, về muộn, ngoài lịch) mặc định được tính, nên giờ tính = giờ ra − giờ vào.
 * Lượt còn thiếu giờ vào hoặc giờ ra thì chưa tính, chờ quản lý bổ sung.
 */
import { interval } from "@/domain/scheduling/time";
import type { AttendanceAdjustment, AttendanceEvent, AttendanceKind, AttendanceSettings, AttendanceStatus } from "./types";

/** Sau giờ tan ca bao lâu mà chưa ra thì coi là quên quét. */
const OPEN_AFTER_END = 6 * 60;
const OPEN_OFF_SCHEDULE = 16 * 60;

export const vnMinutes = (iso: string) => Math.floor((Date.parse(iso) + 7 * 3_600_000) / 60_000);
export const fromVnMinutes = (m: number) => new Date(m * 60_000 - 7 * 3_600_000).toISOString();
export const dateOf = (m: number) => new Date(m * 60_000).toISOString().slice(0, 10);
export const clockOf = (m: number) => new Date(m * 60_000).toISOString().slice(11, 16);

export const shiftKey = (shiftId: string, employeeId: string) => `shift:${shiftId}:${employeeId}`;

export interface PlannedShift { shiftId: string; employeeId: string; storeId: string; name: string; date: string; start: string; end: string }

export interface WorkVisit {
  key: string;
  employeeId: string;
  storeId: string;
  shiftId?: string;
  name: string;
  date: string;
  planned: [number, number] | null;
  in: number | null;
  out: number | null;
  absent: boolean;
  /** Đang trong giờ làm, quét tiếp sẽ là ra ca. */
  open: boolean;
  /** Đã đủ dữ liệu để tính giờ. */
  settled: boolean;
  /** Số phút được tính lương. */
  paid: number;
  statuses: AttendanceStatus[];
}

const newest = <T extends { at: string; id: string }>(list: T[]) => list.reduce<T | undefined>((a, b) => (!a || b.at >= a.at ? b : a), undefined);

export function buildVisits(p: { shifts: PlannedShift[]; events: AttendanceEvent[]; adjustments: AttendanceAdjustment[]; settings: Pick<AttendanceSettings, "storeId" | "graceMinutes">[]; now: number }): WorkVisit[] {
  const base = new Map<string, WorkVisit>();
  const blank = { in: null, out: null, absent: false, open: false, settled: false, paid: 0 };
  for (const s of p.shifts) {
    const key = shiftKey(s.shiftId, s.employeeId);
    base.set(key, { ...blank, statuses: [], key, employeeId: s.employeeId, storeId: s.storeId, shiftId: s.shiftId, name: s.name, date: s.date, planned: interval(s) });
  }
  for (const e of [...p.events].sort((a, b) => a.serverTime.localeCompare(b.serverTime))) {
    const at = vnMinutes(e.serverTime);
    let v = base.get(e.recordKey);
    if (!v) {
      const planned: WorkVisit["planned"] = e.plannedStart && e.plannedEnd ? [vnMinutes(e.plannedStart), vnMinutes(e.plannedEnd)] : null;
      v = { ...blank, statuses: [], key: e.recordKey, employeeId: e.employeeId, storeId: e.storeId, shiftId: e.shiftId, name: e.shiftName ?? "Ngoài lịch", date: dateOf(planned?.[0] ?? at), planned };
      base.set(v.key, v);
    }
    if (e.kind === "CHECK_IN") v.in ??= at;
    else v.out ??= at;
  }
  const edits = Map.groupBy(p.adjustments, (a) => a.recordKey);
  for (const [key, list] of edits) {
    const a = newest(list)!;
    let v = base.get(key);
    if (!v) base.set(key, (v = { ...blank, statuses: [], key, employeeId: a.employeeId, storeId: a.storeId, shiftId: a.shiftId, name: "Ngoài lịch", date: a.workDate, planned: null }));
    v.absent = a.absent;
    if (a.afterIn) v.in = vnMinutes(a.afterIn);
    if (a.afterOut) v.out = vnMinutes(a.afterOut);
  }

  for (const own of Map.groupBy(base.values(), (v) => v.employeeId).values()) settle(own, p);
  return [...base.values()].sort((a, b) => (a.planned?.[0] ?? a.in ?? 0) - (b.planned?.[0] ?? b.in ?? 0) || a.key.localeCompare(b.key));
}

/** Các ca nối liền nhau ở cùng cửa hàng, bắt đầu từ ca này. */
function chainFrom(v: WorkVisit, own: WorkVisit[]): WorkVisit[] {
  const chain = [v];
  for (;;) {
    const last = chain.at(-1)!;
    const next = last.planned && own.find((x) => x.planned && x.storeId === last.storeId && x.planned[0] === last.planned![1] && !x.absent && x.in === null);
    if (!next) return chain;
    chain.push(next);
  }
}

function settle(own: WorkVisit[], p: { settings: Pick<AttendanceSettings, "storeId" | "graceMinutes">[]; now: number }) {
  const lastIn = Math.max(-1, ...own.filter((v) => v.in !== null && !v.absent).map((v) => v.in!));
  const carried = new Set<string>();
  for (const v of own) {
    if (v.in === null || v.out !== null || v.absent) continue;
    const chain = chainFrom(v, own);
    const closed = chain.findIndex((x) => x.out !== null);
    if (closed > 0) {
      // Quét một lần vào, một lần ra cho nhiều ca liền nhau: chia tại ranh giới ca.
      for (let i = 0; i <= closed; i++) {
        if (i > 0) chain[i].in = chain[i].planned![0];
        if (i < closed) chain[i].out = chain[i].planned![1];
      }
      continue;
    }
    const end = chain.at(-1)!.planned?.[1];
    // Đã vào ca ở nơi khác sau đó thì lượt này là quên ra ca.
    v.open = v.in === lastIn && p.now < (end !== undefined ? Math.max(end, v.in) + OPEN_AFTER_END : v.in + OPEN_OFF_SCHEDULE);
    if (v.open) for (const x of chain.slice(1)) if (x.planned![0] <= p.now) carried.add(x.key);
  }
  for (const v of own) {
    const grace = p.settings.find((s) => s.storeId === v.storeId)?.graceMinutes ?? 0;
    const add = (...s: AttendanceStatus[]) => v.statuses.push(...s);
    if (!v.planned) add("OFF_SCHEDULE");
    if (v.absent) {
      add("ABSENT");
      v.settled = true;
      continue;
    }
    if (v.in !== null && v.out !== null) {
      add("DONE");
      v.settled = true;
      v.paid = Math.max(0, v.out - v.in);
    } else if (v.in !== null) add(...(v.open ? (["IN"] as const) : (["MISSING_OUT", "NEEDS_CHECK"] as const)));
    else if (v.out !== null) add("MISSING_IN", "NEEDS_CHECK");
    else if (carried.has(v.key)) add("IN");
    else add("NOT_IN", ...(v.planned && p.now >= v.planned[1] ? (["NEEDS_CHECK"] as const) : []));
    if (v.planned && v.in !== null && v.in > v.planned[0] + grace) add("LATE");
    if (v.planned && v.out !== null && v.out < v.planned[1] - grace) add("EARLY");
  }
}

export interface ScanOption { kind: AttendanceKind; key: string | null; shiftId?: string; name: string; planned: [number, number] | null; note?: string }

/** Người này quét ở cửa hàng này lúc này thì có thể làm gì. Máy chủ tính lại khi bấm nút. */
export function scanOptions(visits: WorkVisit[], employeeId: string, storeId: string, now: number, earlyOpenMinutes: number): ScanOption[] {
  const own = visits.filter((v) => v.employeeId === employeeId);
  const here = own.filter((v) => v.storeId === storeId && !v.absent);
  const option = (kind: AttendanceKind, v: WorkVisit, note?: string): ScanOption => ({ kind, key: v.key, shiftId: v.shiftId, name: v.name, planned: v.planned, note });
  const open = here.find((v) => v.open);
  if (open) {
    const chain = chainFrom(open, own);
    const target = chain.filter((v, i) => i === 0 || v.planned![0] < now).reduce((a, b) => (Math.abs(now - b.planned![1]) < Math.abs(now - a.planned![1]) ? b : a));
    const out = option("CHECK_OUT", target);
    // Đã hết ca và gần giờ bắt đầu ca khác hơn: có thể là quên ra ca, để nhân viên chọn.
    const end = chain.at(-1)!.planned?.[1];
    const next = end === undefined || now > end ? upcoming(here.filter((v) => !chain.includes(v)), now, earlyOpenMinutes) : undefined;
    if (!next) return [out];
    // Đang làm ngoài lịch thì không biết lúc nào là hết, nên luôn hỏi khi tới giờ ca chính.
    if (end === undefined) return [option("CHECK_IN", next, "Chọn nút này nếu bạn quên ra ca lần trước."), out];
    return Math.abs(now - next.planned![0]) < now - end ? [option("CHECK_IN", next), out] : [out];
  }
  const next = upcoming(here, now, earlyOpenMinutes);
  const forgot = here.filter((v) => v.planned && v.in === null && v.out === null && now >= (v.planned[0] + v.planned[1]) / 2 && now < v.planned[1] + OPEN_AFTER_END).at(-1);
  return [
    ...(next ? [option("CHECK_IN", next)] : []),
    ...(forgot ? [option("CHECK_OUT", forgot, "Dùng khi bạn đã làm nhưng quên quét lúc vào. Quản lý sẽ bổ sung giờ vào.")] : []),
    ...(next ? [] : [{ kind: "CHECK_IN" as const, key: null, name: "Ngoài lịch", planned: null, note: "Bạn không có ca nào ở cửa hàng này vào lúc này." }]),
  ];
}

const upcoming = (here: WorkVisit[], now: number, early: number) =>
  here.filter((v) => v.planned && v.in === null && v.out === null && now >= v.planned[0] - early && now < v.planned[1]).sort((a, b) => a.planned![0] - b.planned![0])[0];

/** Giờ quản lý nhập → thời điểm thật: chọn ngày gần mốc nhất, giờ ra luôn sau giờ vào. */
export function resolveTimes(anchor: number, start: string, end: string): [number | null, number | null] {
  const at = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
  const day = Math.floor(anchor / 1440) * 1440;
  const near = [day - 1440, day, day + 1440].map((d) => d + at(start)).sort((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor))[0];
  if (!end) return [near, null];
  const sameDay = Math.floor(near / 1440) * 1440 + at(end);
  return [near, sameDay > near ? sameDay : sameDay + 1440];
}
