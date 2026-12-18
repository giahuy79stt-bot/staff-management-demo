/** Đọc và điều chỉnh chấm công. Giờ được tính luôn tính lại từ lần quét gốc và điều chỉnh, không lưu riêng. */
import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, PermissionError } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";
import { addDays } from "@/domain/scheduling/time";
import { buildVisits, clockOf, dateOf, fromVnMinutes, resolveTimes, vnMinutes, type WorkVisit } from "@/domain/attendance/record";
import type { AdjustInput, settingsSchema } from "@/domain/attendance/schemas";
import type { AttendanceAdjustment, AttendanceEvent } from "@/domain/attendance/types";
import type { z } from "zod";
import { assertStore, inScope, latestPublications, notify, SchedulingError } from "../scheduling/core";

/** Mọi lượt làm trong khoảng ngày. Nới hai ngày hai đầu để ghép đúng ca qua đêm và ca nối nhau. */
export async function loadVisits(from: string, to: string, employeeId?: string, now = Date.now()) {
  const [lo, hi] = [addDays(from, -2), addDays(to, 2)];
  const a = repo.attendance;
  const where = employeeId ? { employeeId } : undefined;
  const [publications, events, adjustments, settings] = await Promise.all([latestPublications(), a.events.list(where), a.adjustments.list(where), a.settings.list()]);
  const shifts = publications.flatMap((p) => p.shifts).filter((s) => s.date >= lo && s.date <= hi)
    .flatMap((s) => s.employeeIds.filter((id) => !employeeId || id === employeeId).map((id) => ({ shiftId: s.id, employeeId: id, storeId: s.storeId, name: s.name, date: s.date, start: s.start, end: s.end })));
  const near = (date: string) => date >= lo && date <= hi;
  const visits = buildVisits({
    shifts, settings, now: vnMinutes(new Date(now).toISOString()),
    events: events.filter((e) => near(dateOf(vnMinutes(e.plannedStart ?? e.serverTime)))),
    adjustments: adjustments.filter((x) => near(x.workDate)),
  });
  return { visits: visits.filter((v) => v.date >= from && v.date <= to), all: visits, events, adjustments, settings };
}

const at = (m: number | null, date: string) => (m === null ? "" : `${clockOf(m)}${dateOf(m) > date ? " (hôm sau)" : dateOf(m) < date ? " (hôm trước)" : ""}`);
const span = (a: string | undefined, b: string | undefined, date: string) => `${a ? at(vnMinutes(a), date) : "trống"} – ${b ? at(vnMinutes(b), date) : "trống"}`;

async function toRows(user: UserAccount, visits: WorkVisit[], events: AttendanceEvent[], adjustments: AttendanceAdjustment[]) {
  const [employees, stores, users] = await Promise.all([repo.employees.list(), repo.stores.list(), repo.users.list()]);
  const person = new Map(employees.map((e) => [e.id, e]));
  const store = new Map(stores.map((s) => [s.id, s]));
  const manages = (v: WorkVisit) => user.role !== "EMPLOYEE" && inScope(user, v.storeId) && user.employeeId !== v.employeeId;
  const now = vnMinutes(new Date().toISOString());
  return visits.map((v) => ({
    key: v.key, employeeId: v.employeeId, employeeName: person.get(v.employeeId)?.fullName ?? "Nhân viên", code: person.get(v.employeeId)?.code ?? "",
    storeId: v.storeId, storeName: store.get(v.storeId)?.name ?? "", color: store.get(v.storeId)?.color ?? "#888",
    shiftId: v.shiftId, name: v.name, date: v.date,
    plannedIn: v.planned ? clockOf(v.planned[0]) : "", plannedOut: v.planned ? clockOf(v.planned[1]) : "",
    /** Để hiển thị (có ghi "hôm sau") và để điền sẵn vào ô nhập. */
    in: at(v.in, v.date), out: at(v.out, v.date), inClock: v.in === null ? "" : clockOf(v.in), outClock: v.out === null ? "" : clockOf(v.out),
    plannedMinutes: v.planned ? v.planned[1] - v.planned[0] : 0, actualMinutes: v.in !== null && v.out !== null ? v.out - v.in : 0, paidMinutes: v.paid,
    absent: v.absent, settled: v.settled, statuses: v.statuses,
    /** Đã tới giờ thì mới sửa được. */
    canEdit: manages(v) && now >= Math.min(v.planned?.[0] ?? Infinity, v.in ?? Infinity),
    ended: v.settled || (v.planned ? now >= v.planned[1] : !v.open),
    scans: events.filter((e) => e.recordKey === v.key).map((e) => ({ id: e.id, kind: e.kind, time: at(vnMinutes(e.serverTime), v.date), device: e.device })),
    edits: adjustments.filter((a) => a.recordKey === v.key).sort((a, b) => b.at.localeCompare(a.at)).map((a) => ({
      id: a.id, reason: a.reason, by: users.find((u) => u.id === a.by)?.displayName ?? "", at: at(vnMinutes(a.at), dateOf(vnMinutes(a.at))), day: dateOf(vnMinutes(a.at)),
      before: span(a.beforeIn, a.beforeOut, v.date), after: a.absent ? "Vắng, không tính" : span(a.afterIn, a.afterOut, v.date),
    })),
  }));
}
export type AttendanceRow = Awaited<ReturnType<typeof toRows>>[number];

/** Quản lý: cửa hàng được giao. Chủ: tất cả. */
export async function getAttendance(user: UserAccount, from: string, to: string) {
  assertCan(user, "attendance.manage");
  const d = await loadVisits(from, to);
  return toRows(user, d.visits.filter((v) => inScope(user, v.storeId)), d.events, d.adjustments);
}

export async function getMyAttendance(user: UserAccount, from: string, to: string) {
  if (!user.employeeId) throw new PermissionError("Tài khoản chưa gắn với hồ sơ nhân viên.");
  const d = await loadVisits(from, to, user.employeeId);
  return toRows(user, d.visits, d.events, d.adjustments);
}

/** Quản lý sửa giờ trực tiếp (Chủ quyết định 19/12/2026). Lần quét gốc giữ nguyên, mỗi lần sửa thêm một dòng lịch sử. */
export async function adjustAttendance(user: UserAccount, input: AdjustInput) {
  assertCan(user, "attendance.manage");
  const [known, adjusted] = await Promise.all([repo.attendance.events.list({ recordKey: input.key }), repo.attendance.adjustments.list({ recordKey: input.key })]);
  const shift = (await latestPublications()).flatMap((p) => p.shifts).flatMap((s) => s.employeeIds.map((e) => ({ employeeId: e, date: s.date, key: `shift:${s.id}:${e}` }))).find((x) => x.key === input.key);
  const employeeId = shift?.employeeId ?? known[0]?.employeeId ?? adjusted[0]?.employeeId;
  const date = shift?.date ?? adjusted[0]?.workDate ?? (known[0] && dateOf(vnMinutes(known[0].plannedStart ?? known[0].serverTime)));
  if (!employeeId || !date) throw new SchedulingError("Không tìm thấy lượt chấm công này. Vui lòng tải lại trang.");
  const { all } = await loadVisits(date, date, employeeId);
  const v = all.find((x) => x.key === input.key)!;
  assertStore(user, v.storeId, "attendance.manage");
  if (user.employeeId === employeeId) throw new PermissionError("Bạn không thể tự sửa giờ chấm công của chính mình.");
  const now = vnMinutes(new Date().toISOString());
  const anchor = v.planned?.[0] ?? v.in ?? v.out!;
  if (now < Math.min(anchor, v.in ?? anchor)) throw new SchedulingError("Ca chưa bắt đầu, chưa sửa được giờ chấm công.");

  let after: [number | null, number | null] = [null, null];
  if (!input.absent) {
    after = resolveTimes(anchor, input.start, input.end);
    const [a, b] = after as [number, number | null];
    if (a > now || (b !== null && b > now)) throw new SchedulingError("Không thể ghi giờ ở tương lai.");
    if (b === null && v.planned && now >= v.planned[1]) throw new SchedulingError("Ca đã kết thúc, hãy nhập cả giờ ra.");
    const clash = all.find((x) => x.key !== v.key && x.in !== null && !x.absent && a < (x.out ?? Math.max(now, x.in + 1)) && x.in < (b ?? now + 1));
    if (clash) throw new SchedulingError(`Giờ này trùng với ${clash.name} ${at(clash.in, clash.date)} – ${at(clash.out, clash.date) || "chưa ra"} ngày ${clash.date.split("-").reverse().join("/")}.`);
  }
  const iso = (m: number | null) => (m === null ? undefined : fromVnMinutes(m));
  const row = {
    recordKey: v.key, employeeId, storeId: v.storeId, shiftId: v.shiftId, workDate: v.date, absent: input.absent,
    beforeIn: iso(v.in), beforeOut: iso(v.out), afterIn: iso(after[0]), afterOut: iso(after[1]), reason: input.reason, by: user.id, at: new Date().toISOString(),
  };
  await repo.attendance.adjustments.create(row);
  const name = (await repo.employees.get(employeeId))?.fullName ?? "nhân viên";
  const change = input.absent ? "vắng, không tính" : span(row.afterIn, row.afterOut, v.date);
  const where = `${v.name} ngày ${v.date.split("-").reverse().join("/")}`;
  await repo.audit.add({ actorId: user.id, action: "ATTENDANCE_EDIT", entity: "attendance", entityId: v.key, summary: `Sửa giờ chấm công của ${name}, ${where}: ${change}. Lý do: ${input.reason}`, before: { in: row.beforeIn, out: row.beforeOut, absent: v.absent }, after: { in: row.afterIn, out: row.afterOut, absent: row.absent } });
  await notify(user, (u) => u.employeeId === employeeId, { title: "Giờ chấm công của bạn đã được sửa", body: `${where}: ${change}. Lý do: ${input.reason}`, href: "/quet" });
  return name;
}

export async function saveAttendanceSettings(user: UserAccount, input: z.infer<typeof settingsSchema>) {
  assertCan(user, "store.manage");
  const store = await repo.stores.get(input.storeId);
  if (!store) throw new SchedulingError("Không tìm thấy cửa hàng.");
  const before = await repo.attendance.settings.get(input.storeId);
  await repo.attendance.settings.save(input);
  await repo.audit.add({ actorId: user.id, action: "ATTENDANCE_SETTINGS", entity: "attendance", entityId: input.storeId, summary: `Đổi cấu hình chấm công ${store.name}`, before, after: input });
  return store.name;
}

export async function getAttendanceSettings(user: UserAccount) {
  assertCan(user, "attendance.manage");
  return (await repo.attendance.settings.list()).filter((s) => inScope(user, s.storeId));
}
