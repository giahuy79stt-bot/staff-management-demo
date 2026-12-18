/** Phía nhân viên (khai báo, đăng ký ca, nghỉ phép, đổi ca) và phần quản lý xử lý các yêu cầu đó. */
import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, PermissionError } from "@/domain/permissions";
import type { Employee, UserAccount, Weekday } from "@/domain/types";
import { canWorkAt } from "@/domain/scheduling/constraints";
import { returnOptions, swapProblems, type SwapPlan } from "@/domain/scheduling/swap";
import type { AvailabilityInput } from "@/domain/scheduling/schemas";
import { addDays, dayMonth, hasStarted, vnNow, weekdayOf, weekDates, weekStartOf, weekText } from "@/domain/scheduling/time";
import { isEditable } from "@/domain/scheduling/workflow";
import type { Shift, ShiftSwapRequest } from "@/domain/scheduling/types";
import { assertStore, getShift, inScope, isManagerOf, isOwner, isWorking, latestPublications, loadContext, logSchedule, myEmployee, notify, officialShifts, publishSnapshot, SchedulingError, shiftLabel } from "./core";

const s = repo.scheduling;
const nowIso = () => new Date().toISOString();
const person = (id: string) => (u: UserAccount) => u.employeeId === id;

/* ---------------- Khai báo thời gian rảnh ---------------- */

/** Mọi ca tuần đó ở cửa hàng chính đã duyệt/công bố thì không nhận khai báo nữa. */
async function isWeekLocked(e: Employee, weekStart: string) {
  if (weekStart < weekStartOf(vnNow().date)) return true;
  const [schedule] = await s.schedules.list({ storeId: e.primaryStoreId, weekStart });
  const works = schedule ? await s.workShifts.list({ scheduleId: schedule.id }) : [];
  return works.length > 0 && works.every((w) => w.status === "APPROVED" || w.status === "PUBLISHED" || w.revision > 0);
}

export async function getMyAvailability(user: UserAccount, weekStart: string) {
  const e = await myEmployee(user);
  const dates = weekDates(weekStart);
  const [entries, submissions, templates, requests, leaves, stores, positions, preferences, locked] = await Promise.all([
    s.availability.list({ employeeId: e.id }),
    s.submissions.list({ employeeId: e.id, weekStart }),
    s.templates.list({ active: true }),
    s.shiftRequests.list({ employeeId: e.id }),
    repo.leaveRequests.list({ employeeId: e.id }),
    repo.stores.list(),
    repo.positions.list(),
    s.preferences.list({ employeeId: e.id }),
    isWeekLocked(e, weekStart),
  ]);
  const posName = Object.fromEntries(positions.map((p) => [p.id, p.name]));
  return {
    locked,
    submittedAt: submissions[0]?.submittedAt,
    targetHours: preferences[0]?.targetHours ?? null,
    entries: entries.filter((x) => dates.includes(x.date)),
    weekly: e.availability,
    templates: templates
      .filter((t) => canWorkAt(e, t.storeId) && t.demand.some((d) => e.positionIds.includes(d.positionId)))
      .map((t) => ({
        id: t.id, name: t.name, start: t.start, end: t.end, weekdays: t.weekdays,
        storeName: stores.find((x) => x.id === t.storeId)?.name ?? "",
        positions: t.demand.filter((d) => e.positionIds.includes(d.positionId)).map((d) => posName[d.positionId]),
      })),
    requests: requests.filter((r) => dates.includes(r.date) && r.status !== "CANCELLED").map((r) => ({ id: r.id, templateId: r.templateId, date: r.date, status: r.status, note: r.note })),
    leaves: leaves.filter((l) => l.to >= vnNow().date).sort((a, b) => a.from.localeCompare(b.from)),
  };
}

/** Lưu khai báo của CHÍNH MÌNH cho một tuần (thay bản khai báo cũ của tuần đó). */
export async function saveAvailability(user: UserAccount, input: AvailabilityInput) {
  const e = await myEmployee(user);
  if (await isWeekLocked(e, input.weekStart)) throw new SchedulingError("Lịch tuần này đã được duyệt. Hãy gửi đơn nghỉ hoặc yêu cầu đổi ca.");
  const dates = weekDates(input.weekStart);
  if (input.days.some((d) => !dates.includes(d.date))) throw new SchedulingError("Có ngày không thuộc tuần đang khai báo.");
  for (const old of await s.availability.list({ employeeId: e.id })) if (dates.includes(old.date)) await s.availability.remove(old.id);
  for (const d of input.days) await s.availability.create({ ...d, employeeId: e.id });
  const [submission] = await s.submissions.list({ employeeId: e.id, weekStart: input.weekStart });
  if (submission) await s.submissions.update(submission.id, { submittedAt: nowIso() });
  else await s.submissions.create({ employeeId: e.id, weekStart: input.weekStart, submittedAt: nowIso() });
  if (input.targetHours !== undefined) {
    const [old] = await s.preferences.list({ employeeId: e.id });
    const data = { employeeId: e.id, targetHours: input.targetHours, updatedAt: nowIso() };
    if (old) await s.preferences.update(old.id, data);
    else await s.preferences.create(data);
  }
  if (input.saveAsDefault) {
    await repo.employees.update(e.id, {
      availability: input.days.filter((d) => d.kind === "AVAILABLE").map((d) => ({ weekday: weekdayOf(d.date) as Weekday, from: d.from, to: d.to })),
    });
  }
  await repo.audit.add({ actorId: user.id, action: "AVAILABILITY", entity: "employee", entityId: e.id, summary: `${e.fullName} khai báo lịch tuần ${weekText(input.weekStart)}` });
}

export async function getTeamAvailability(user: UserAccount, weekStart: string) {
  assertCan(user, "schedule.create");
  const dates = weekDates(weekStart);
  const [employees, entries, submissions, leaves, stores, users] = await Promise.all([
    repo.employees.list(), s.availability.list(), s.submissions.list({ weekStart }), repo.leaveRequests.list({ status: "APPROVED" }), repo.stores.list(), repo.users.list(),
  ]);
  const myStores = stores.filter((x) => inScope(user, x.id));
  return employees
    .filter((e) => isWorking(e) && myStores.some((x) => canWorkAt(e, x.id)))
    .map((e) => ({
      id: e.id, name: e.fullName, jobTitle: e.jobTitle, primaryStoreId: e.primaryStoreId, crossStoreIds: e.crossStoreIds,
      storeName: stores.find((x) => x.id === e.primaryStoreId)?.name ?? "",
      hasAccount: users.some((u) => u.active && u.employeeId === e.id),
      submittedAt: submissions.find((x) => x.employeeId === e.id)?.submittedAt,
      days: dates.map((date) => ({
        date,
        onLeave: leaves.some((l) => l.employeeId === e.id && l.from <= date && l.to >= date),
        entries: entries.filter((x) => x.employeeId === e.id && x.date === date).map((x) => ({ kind: x.kind, from: x.from, to: x.to, note: x.note })),
        weekly: e.availability.filter((x) => x.weekday === weekdayOf(date)).map((x) => ({ from: x.from, to: x.to })),
      })),
    }));
}

/** Quản lý bấm "Nhắc": gửi thông báo cho người chưa khai báo (một người hoặc tất cả). */
export async function remindTeam(user: UserAccount, weekStart: string, employeeId?: string) {
  const team = (await getTeamAvailability(user, weekStart)).filter((e) => !e.submittedAt && e.id !== user.employeeId && (!employeeId || e.id === employeeId));
  const ids = new Set(team.filter((e) => e.hasAccount).map((e) => e.id));
  if (ids.size) {
    await notify(user, (u) => !!u.employeeId && ids.has(u.employeeId), {
      title: "Quản lý nhắc khai báo lịch", body: `Hãy khai báo thời gian rảnh tuần ${weekText(weekStart)}.`, href: `/dang-ky-lich?tuan=${weekStart}`,
    });
    await repo.audit.add({ actorId: user.id, action: "REMIND", entity: "availability", entityId: weekStart, summary: `Nhắc ${ids.size} nhân viên khai báo lịch tuần ${weekText(weekStart)}` });
  }
  return { sent: ids.size, withoutAccount: team.length - ids.size };
}

/* ---------------- Đăng ký ca ---------------- */

export async function requestShift(user: UserAccount, input: { templateId: string; date: string; note: string }) {
  const e = await myEmployee(user);
  const t = await s.templates.get(input.templateId);
  if (!t || !t.active || !t.weekdays.includes(weekdayOf(input.date))) throw new SchedulingError("Ca này không có trong ngày đã chọn.");
  if (!canWorkAt(e, t.storeId) || !t.demand.some((d) => e.positionIds.includes(d.positionId))) throw new PermissionError("Bạn chưa được giao vị trí nào trong ca này.");
  if (hasStarted({ date: input.date, start: t.start }, vnNow())) throw new SchedulingError("Ca này đã qua, không đăng ký được.");
  const [work] = await s.workShifts.list({ storeId: t.storeId, templateId: t.id, date: input.date });
  if (work && !isEditable(work.status)) throw new SchedulingError("Ca này đã gửi duyệt, không nhận thêm đăng ký.");
  const mine = await s.shiftRequests.list({ employeeId: e.id, templateId: t.id, date: input.date });
  if (mine.some((r) => r.status === "PENDING" || r.status === "APPROVED")) throw new SchedulingError("Bạn đã đăng ký ca này rồi.");
  await s.shiftRequests.create({ employeeId: e.id, storeId: t.storeId, templateId: t.id, date: input.date, status: "PENDING", note: input.note, createdAt: nowIso() });
  await notify(user, isManagerOf(t.storeId), { title: "Có đăng ký ca mới", body: `${e.fullName}: ${t.name} ${dayMonth(input.date)}`, href: "/yeu-cau-ca?tab=dang-ky" });
}

export async function cancelShiftRequest(user: UserAccount, id: string) {
  const r = await s.shiftRequests.get(id);
  if (!r || r.employeeId !== user.employeeId) throw new PermissionError();
  if (r.status !== "PENDING") throw new SchedulingError("Chỉ hủy được đăng ký đang chờ duyệt.");
  await s.shiftRequests.update(id, { status: "CANCELLED", decidedAt: nowIso() });
}

/** Duyệt đăng ký = được ưu tiên khi hệ thống đề xuất; vẫn phải qua mọi điều kiện bắt buộc. */
export async function decideShiftRequest(user: UserAccount, id: string, approve: boolean) {
  const r = await s.shiftRequests.get(id);
  if (!r) throw new SchedulingError("Không tìm thấy đăng ký.");
  assertStore(user, r.storeId);
  if (r.employeeId === user.employeeId) throw new PermissionError("Không được tự duyệt đăng ký của chính mình.");
  if (r.status !== "PENDING") throw new SchedulingError("Đăng ký này đã được xử lý.");
  await s.shiftRequests.update(id, { status: approve ? "APPROVED" : "REJECTED", decidedBy: user.id, decidedAt: nowIso() });
  const [e, t] = await Promise.all([repo.employees.get(r.employeeId), s.templates.get(r.templateId)]);
  const what = `${t?.name ?? "Ca"} ${dayMonth(r.date)}`;
  await repo.audit.add({ actorId: user.id, action: approve ? "APPROVE" : "REJECT", entity: "shift_request", entityId: id, summary: `${approve ? "Duyệt" : "Từ chối"} đăng ký ${what} của ${e?.fullName}` });
  await notify(user, person(r.employeeId), {
    title: approve ? "Đăng ký ca được duyệt" : "Đăng ký ca bị từ chối",
    body: approve ? `${what} – bạn được ưu tiên xếp ca này. Lịch chính thức sẽ có khi công bố.` : what,
    href: `/dang-ky-lich?tuan=${weekStartOf(r.date)}`,
  });
}

/* ---------------- Nghỉ phép ---------------- */

export async function submitLeave(user: UserAccount, input: { from: string; to: string; reason: string }) {
  const e = await myEmployee(user);
  if (input.from < vnNow().date) throw new SchedulingError("Ngày nghỉ phải từ hôm nay trở đi.");
  const mine = await repo.leaveRequests.list({ employeeId: e.id });
  if (mine.some((l) => l.status !== "REJECTED" && l.from <= input.to && l.to >= input.from)) throw new SchedulingError("Bạn đã có đơn nghỉ trùng ngày.");
  await repo.leaveRequests.create({ ...input, employeeId: e.id, storeId: e.primaryStoreId, status: "PENDING", createdAt: nowIso() });
  await notify(user, (u) => (user.role === "MANAGER" ? isOwner(u) : isManagerOf(e.primaryStoreId)(u)), { title: "Có đơn xin nghỉ mới", body: `${e.fullName}: ${dayMonth(input.from)} – ${dayMonth(input.to)}`, href: "/yeu-cau-ca?tab=nghi-phep" });
}

export async function decideLeave(user: UserAccount, id: string, approve: boolean) {
  const l = await repo.leaveRequests.get(id);
  if (!l) throw new SchedulingError("Không tìm thấy đơn nghỉ.");
  assertStore(user, l.storeId);
  if (l.employeeId === user.employeeId) throw new PermissionError("Không được tự duyệt đơn nghỉ của chính mình.");
  if (l.status !== "PENDING") throw new SchedulingError("Đơn này đã được xử lý.");
  await repo.leaveRequests.update(id, { status: approve ? "APPROVED" : "REJECTED", decidedBy: user.id, decidedAt: nowIso() });
  const e = await repo.employees.get(l.employeeId);
  const range = `${dayMonth(l.from)} – ${dayMonth(l.to)}`;
  await repo.audit.add({ actorId: user.id, action: approve ? "APPROVE" : "REJECT", entity: "leave_request", entityId: id, summary: `${approve ? "Duyệt" : "Từ chối"} đơn nghỉ ${range} của ${e?.fullName}` });
  await notify(user, person(l.employeeId), { title: approve ? "Đơn nghỉ được duyệt" : "Đơn nghỉ bị từ chối", body: range, href: "/dang-ky-lich" });
  if (!approve) return 0;
  const { ctx } = await loadContext(l.from, l.to);
  return (ctx.workload.get(l.employeeId) ?? []).filter((x) => x.date >= l.from && x.date <= l.to).length;
}

/* ---------------- Đổi ca ---------------- */

/** Ca phải đang công bố và chưa bắt đầu. */
async function getSwappable(shiftId: string): Promise<Shift> {
  const shift = await getShift(shiftId);
  if (shift.status !== "PUBLISHED") throw new SchedulingError("Ca này đang được chỉnh sửa, chưa thể đổi.");
  if (hasStarted(shift, vnNow())) throw new SchedulingError("Ca đã bắt đầu, không thể đổi.");
  return shift;
}

/** Ca sắp tới của một người tại cửa hàng, chỉ trong các lịch đang công bố. */
async function swappableShifts(employeeId: string, storeId: string): Promise<Shift[]> {
  const now = vnNow();
  const mine = await officialShifts(employeeId, now.date, addDays(now.date, 28));
  const live = await Promise.all(mine.filter((x) => x.storeId === storeId && !hasStarted(x, now)).map((x) => s.shifts.get(x.id)));
  return live.filter((x): x is Shift => x?.status === "PUBLISHED");
}

async function loadSwapContext(shifts: Shift[]) {
  const dates = shifts.map((x) => x.date).sort();
  return (await loadContext(dates[0], dates[dates.length - 1])).ctx;
}

/** Đồng nghiệp có thể nhận ca này – chỉ trả về tên, không tiết lộ lý do của người không phù hợp. */
export async function listSwapPeers(user: UserAccount, shiftId: string) {
  const requester = await myEmployee(user);
  const shift = await getSwappable(shiftId);
  const ctx = await loadSwapContext([shift, { ...shift, date: addDays(shift.date, 14) }, { ...shift, date: vnNow().date }]);
  if (!(ctx.workload.get(requester.id) ?? []).some((x) => x.id === shiftId)) throw new PermissionError("Đây không phải ca của bạn.");
  const out: { id: string; name: string; direct: boolean }[] = [];
  for (const peer of ctx.employees) {
    if (peer.id === requester.id || !isWorking(peer) || !canWorkAt(peer, shift.storeId)) continue;
    const plan = { requester, peer, shift };
    const direct = swapProblems(ctx, plan).length === 0;
    if (direct || returnOptions(ctx, plan, await swappableShifts(peer.id, shift.storeId)).length) out.push({ id: peer.id, name: peer.fullName, direct });
  }
  return out;
}

export async function createSwap(user: UserAccount, input: { shiftId: string; peerId: string; allowExchange: boolean; reason: string }) {
  const requester = await myEmployee(user);
  const shift = await getSwappable(input.shiftId);
  const peer = (await listSwapPeers(user, input.shiftId)).find((p) => p.id === input.peerId);
  if (!peer) throw new SchedulingError("Đồng nghiệp này không đủ điều kiện nhận ca.");
  if (!peer.direct && !input.allowExchange) throw new SchedulingError(`${peer.name} chỉ nhận được nếu đổi lại một ca. Hãy chọn "Sẵn sàng nhận lại ca".`);
  const open = (await s.swapRequests.list({ shiftId: shift.id, requesterId: requester.id })).some((r) => r.status === "PENDING_PEER" || r.status === "PENDING_MANAGER");
  if (open) throw new SchedulingError("Ca này đang có yêu cầu đổi chờ xử lý.");
  await s.swapRequests.create({ ...input, storeId: shift.storeId, requesterId: requester.id, status: "PENDING_PEER", createdAt: nowIso() });
  await notify(user, person(input.peerId), { title: "Có đồng nghiệp muốn đổi ca", body: `${requester.fullName}: ${shiftLabel(shift)}`, href: "/lich-cua-toi" });
}

async function planOf(r: ShiftSwapRequest, returnShiftId = r.returnShiftId): Promise<SwapPlan> {
  const [requester, peer] = await Promise.all([repo.employees.get(r.requesterId), repo.employees.get(r.peerId)]);
  if (!requester || !peer) throw new SchedulingError("Không tìm thấy nhân viên trong yêu cầu.");
  return { requester, peer, shift: await getSwappable(r.shiftId), returnShift: returnShiftId ? await getSwappable(returnShiftId) : undefined };
}

async function assertSwapValid(plan: SwapPlan) {
  if (plan.returnShift && plan.returnShift.storeId !== plan.shift.storeId) throw new SchedulingError("Chỉ đổi được hai ca trong cùng cửa hàng.");
  const problems = swapProblems(await loadSwapContext([plan.shift, ...(plan.returnShift ? [plan.returnShift] : [])]), plan);
  if (problems.length) throw new SchedulingError(`Không đổi được: ${problems.join("; ")}.`);
}

/** Đồng nghiệp trả lời. Nếu người gửi cho phép, có thể chọn một ca của mình để đổi lại. */
export async function replySwap(user: UserAccount, id: string, accept: boolean, returnShiftId?: string) {
  const r = await s.swapRequests.get(id);
  if (!r || r.peerId !== user.employeeId) throw new PermissionError();
  if (r.status !== "PENDING_PEER") throw new SchedulingError("Yêu cầu này đã được xử lý.");
  if (returnShiftId && !r.allowExchange) throw new SchedulingError("Người gửi không nhận đổi lại ca.");
  if (accept) await assertSwapValid(await planOf(r, returnShiftId));
  await s.swapRequests.update(id, { status: accept ? "PENDING_MANAGER" : "DECLINED", returnShiftId: accept ? returnShiftId : undefined });
  const me = await myEmployee(user);
  await notify(user, person(r.requesterId), { title: accept ? "Đồng nghiệp đồng ý đổi ca" : "Đồng nghiệp từ chối đổi ca", body: accept ? `${me.fullName} đã đồng ý, đang chờ quản lý duyệt.` : me.fullName, href: "/lich-cua-toi" });
  if (accept) await notify(user, isManagerOf(r.storeId), { title: "Có yêu cầu đổi ca cần duyệt", body: `Người nhận: ${me.fullName}`, href: "/yeu-cau-ca?tab=doi-ca" });
}

export async function cancelSwap(user: UserAccount, id: string) {
  const r = await s.swapRequests.get(id);
  if (!r || r.requesterId !== user.employeeId) throw new PermissionError();
  if (r.status !== "PENDING_PEER" && r.status !== "PENDING_MANAGER") throw new SchedulingError("Yêu cầu này đã được xử lý.");
  await s.swapRequests.update(id, { status: "CANCELLED", decidedAt: nowIso() });
}

/** Quản lý duyệt: cập nhật phân công và tạo bản công bố mới để nhân viên thấy ngay. */
export async function decideSwap(user: UserAccount, id: string, approve: boolean) {
  const r = await s.swapRequests.get(id);
  if (!r) throw new SchedulingError("Không tìm thấy yêu cầu đổi ca.");
  assertStore(user, r.storeId);
  if (user.employeeId && [r.requesterId, r.peerId].includes(user.employeeId)) throw new PermissionError("Không được tự duyệt yêu cầu đổi ca của chính mình.");
  if (r.status !== "PENDING_MANAGER") throw new SchedulingError("Yêu cầu này đã được xử lý hoặc chưa được đồng nghiệp đồng ý.");
  if (approve) {
    const plan = await planOf(r);
    await assertSwapValid(plan);
    const handover = async (shift: Shift, from: Employee, to: Employee) => {
      const [a] = await s.assignments.list({ shiftId: shift.id, employeeId: from.id });
      await s.assignments.update(a.id, { employeeId: to.id, source: "SWAP", assignedBy: user.id, assignedAt: nowIso() });
      await logSchedule(user, shift.scheduleId, "SWAP", `Đổi ca: ${from.fullName} → ${to.fullName}, ${shiftLabel(shift)}`, { employeeId: from.id }, { employeeId: to.id });
    };
    await handover(plan.shift, plan.requester, plan.peer);
    if (plan.returnShift) await handover(plan.returnShift, plan.peer, plan.requester);
    for (const x of [plan.shift, ...(plan.returnShift ? [plan.returnShift] : [])]) await publishSnapshot(user, x.scheduleId, [x.workShiftId]);
  }
  await s.swapRequests.update(id, { status: approve ? "APPROVED" : "REJECTED", decidedBy: user.id, decidedAt: nowIso() });
  await notify(user, (u) => u.employeeId === r.requesterId || u.employeeId === r.peerId, { title: approve ? "Đổi ca đã được duyệt" : "Đổi ca không được duyệt", body: approve ? "Lịch của bạn đã được cập nhật." : "Lịch giữ nguyên như cũ.", href: "/lich-cua-toi" });
}

/* ---------------- Màn hình tổng hợp ---------------- */

export async function getMySchedule(user: UserAccount, from: string, to: string) {
  const e = await myEmployee(user);
  const [shifts, swaps, positions, stores, employees, publications] = await Promise.all([
    officialShifts(e.id, from, to), s.swapRequests.list(), repo.positions.list(), repo.stores.list(), repo.employees.list(), latestPublications(),
  ]);
  const now = vnNow();
  const posName = Object.fromEntries(positions.map((p) => [p.id, p.name]));
  const store = Object.fromEntries(stores.map((x) => [x.id, x]));
  const name = Object.fromEntries(employees.map((x) => [x.id, x.fullName]));
  const published = new Map(publications.flatMap((p) => p.shifts).map((x) => [x.id, x]));
  const status = new Map((await s.shifts.listBetween(from, to)).map((x) => [x.id, x.status]));
  const label = (id?: string) => {
    const x = id ? published.get(id) : undefined;
    return x ? `${shiftLabel(x)} · ${posName[x.positionId]}` : undefined;
  };
  const mine = swaps.filter((r) => r.requesterId === e.id || r.peerId === e.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pendingShift = new Set(mine.filter((r) => r.requesterId === e.id && r.status.startsWith("PENDING")).map((r) => r.shiftId));
  return {
    shifts: shifts.map((x) => ({
      id: x.id, name: x.name, date: x.date, start: x.start, end: x.end, positionName: posName[x.positionId], storeName: store[x.storeId]?.name ?? "", color: store[x.storeId]?.color ?? "#888",
      canSwap: !hasStarted(x, now) && !pendingShift.has(x.id) && status.get(x.id) === "PUBLISHED",
      swapPending: pendingShift.has(x.id),
    })),
    swaps: await Promise.all(
      mine.slice(0, 20).map(async (r) => ({
        id: r.id, status: r.status, reason: r.reason, incoming: r.peerId === e.id, otherName: name[r.peerId === e.id ? r.requesterId : r.peerId],
        shift: label(r.shiftId) ?? "Ca đã thay đổi", returnShift: label(r.returnShiftId), ...(r.peerId === e.id && r.status === "PENDING_PEER" ? await replyOptions(r) : { direct: false, options: [] }),
      })),
    ),
  };
}

/** Đồng nghiệp có nhận thẳng được không, và các ca của mình có thể đổi lại. */
async function replyOptions(r: ShiftSwapRequest): Promise<{ direct: boolean; options: { id: string; label: string }[] }> {
  try {
    const plan = await planOf(r, undefined);
    const mine = await swappableShifts(r.peerId, r.storeId);
    const ctx = await loadSwapContext([plan.shift, ...mine]);
    return {
      direct: swapProblems(ctx, plan).length === 0,
      options: r.allowExchange ? returnOptions(ctx, plan, mine).map((x) => ({ id: x.id, label: shiftLabel(x) })) : [],
    };
  } catch (e) {
    if (e instanceof SchedulingError) return { direct: false, options: [] };
    throw e;
  }
}

/** Mọi yêu cầu trong phạm vi quản lý. */
export async function getInbox(user: UserAccount) {
  assertCan(user, "schedule.create");
  const [requests, swaps, leaves, templates, employees, stores, positions] = await Promise.all([
    s.shiftRequests.list(), s.swapRequests.list(), repo.leaveRequests.list(), s.templates.list(), repo.employees.list(), repo.stores.list(), repo.positions.list(),
  ]);
  const name = Object.fromEntries(employees.map((e) => [e.id, e.fullName]));
  const storeName = Object.fromEntries(stores.map((x) => [x.id, x.name]));
  const posName = Object.fromEntries(positions.map((p) => [p.id, p.name]));
  const pendingFirst = (a: { status: string; createdAt: string }, b: { status: string; createdAt: string }) =>
    Number(b.status.startsWith("PENDING")) - Number(a.status.startsWith("PENDING")) || b.createdAt.localeCompare(a.createdAt);
  const label = async (id?: string) => {
    const x = id ? await s.shifts.get(id) : undefined;
    return x ? `${shiftLabel(x)} · ${posName[x.positionId]}` : undefined;
  };
  return {
    requests: requests.filter((r) => inScope(user, r.storeId) && r.status !== "CANCELLED").sort(pendingFirst).map((r) => {
      const t = templates.find((x) => x.id === r.templateId);
      return { id: r.id, status: r.status, date: r.date, note: r.note, employeeName: name[r.employeeId], storeName: storeName[r.storeId], shift: t ? `${t.name} (${t.start}–${t.end})` : "Ca", isMine: r.employeeId === user.employeeId };
    }),
    swaps: await Promise.all(
      swaps.filter((r) => inScope(user, r.storeId) && r.status !== "CANCELLED").sort(pendingFirst).map(async (r) => ({
        id: r.id, status: r.status, reason: r.reason, requesterName: name[r.requesterId], peerName: name[r.peerId], storeName: storeName[r.storeId],
        shift: (await label(r.shiftId)) ?? "Ca đã bị xóa", returnShift: await label(r.returnShiftId), isMine: !!user.employeeId && [r.requesterId, r.peerId].includes(user.employeeId),
      })),
    ),
    leaves: leaves.filter((l) => inScope(user, l.storeId)).sort(pendingFirst).map((l) => ({ id: l.id, status: l.status, from: l.from, to: l.to, reason: l.reason, employeeName: name[l.employeeId], storeName: storeName[l.storeId], isMine: l.employeeId === user.employeeId })),
  };
}
