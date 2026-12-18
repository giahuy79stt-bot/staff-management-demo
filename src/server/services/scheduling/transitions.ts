/** Quy trình duyệt theo từng ca: gửi, rút, trả lại, duyệt, công bố, mở lại. */
import "server-only";
import { repo } from "@/server/repositories";
import type { UserAccount } from "@/domain/types";
import { checkHard } from "@/domain/scheduling/constraints";
import { laborNotices } from "@/domain/scheduling/labor";
import { vnNow } from "@/domain/scheduling/time";
import { TRANSITIONS, type ScheduleAction } from "@/domain/scheduling/workflow";
import type { WorkShift } from "@/domain/scheduling/types";
import { getSchedule, getShift, getWorkShift, isManagerOf, isOwner, loadContext, logSchedule, notify, publishSnapshot, scheduleLabel, SchedulingError, shiftLabel } from "./core";
import { discardPending, placeEmployee, requireEligible, unassign } from "./schedules";

const s = repo.scheduling;

/** Kiểm tra lại toàn bộ người trong các ca; nêu rõ người và ca đang vướng. Trả về số người cần rà soát giờ làm. */
async function assertShiftsValid(works: WorkShift[]) {
  const dates = works.map((w) => w.date).sort();
  const { ctx, shifts, assignments } = await loadContext(dates[0], dates[dates.length - 1]);
  const own = new Map(shifts.filter((x) => works.some((w) => w.id === x.workShiftId)).map((x) => [x.id, x]));
  const problems: string[] = [];
  const toReview = new Set<string>();
  let placed = 0;
  for (const a of assignments) {
    const shift = own.get(a.shiftId);
    const e = ctx.employees.find((x) => x.id === a.employeeId);
    if (!shift || !e) continue;
    placed++;
    const [first] = checkHard(ctx, e, shift);
    if (first) problems.push(`${e.fullName} – ${shiftLabel(shift)}: ${first.message}`);
    // Không chặn vì số giờ, nhưng ghi vào nhật ký.
    if (laborNotices(ctx.workload.get(e.id) ?? [], shift, e.birthDate).length) toReview.add(e.id);
  }
  if (problems.length) throw new SchedulingError(`Có ${problems.length} phân công không còn hợp lệ. ${problems.slice(0, 3).join(". ")}${problems.length > 3 ? "…" : ""}`);
  if (!placed) throw new SchedulingError(`${works.length > 1 ? "Các ca này" : "Ca này"} chưa xếp ai, chưa thể gửi duyệt hoặc công bố.`);
  return toReview.size;
}

/** Những ca đang ở đúng bước để thực hiện thao tác này. Ca đã qua ngày thì không gửi duyệt hay mở lại nữa. */
export const shiftsFor = <T extends Pick<WorkShift, "status" | "date">>(action: ScheduleAction, works: T[]): T[] =>
  works.filter((w) => TRANSITIONS[action].from.includes(w.status) && (w.date >= vnNow().date || (action !== "SUBMIT" && action !== "REOPEN")));

/** Chuyển trạng thái một hoặc nhiều ca của CÙNG một lịch tuần: hoặc tất cả cùng chuyển, hoặc không ca nào. */
export async function transitionShifts(user: UserAccount, ids: string[], action: ScheduleAction, reason: string, laborReviewed = false, quiet = false) {
  const t = TRANSITIONS[action];
  const works = await Promise.all([...new Set(ids)].map((id) => getWorkShift(user, id, t.permission)));
  const [first] = works;
  if (!first || works.some((w) => w.scheduleId !== first.scheduleId)) throw new SchedulingError("Hãy chọn các ca trong cùng một tuần của một cửa hàng.");
  if (shiftsFor(action, works).length !== works.length) throw new SchedulingError("Trạng thái ca đã thay đổi hoặc ca đã qua ngày, vui lòng tải lại trang.");
  if (t.needsReason && reason.length < 3) throw new SchedulingError("Vui lòng ghi lý do (ít nhất 3 ký tự).");
  const toReview = t.validates ? await assertShiftsValid(works) : 0;
  // Không chặn ai vì số giờ, nhưng không cho bỏ qua bước rà soát quy định lao động.
  if (t.needsLaborReview && toReview && !laborReviewed) throw new SchedulingError(`Có ${toReview} người cần rà soát theo quy định lao động. Hãy xem danh sách và đánh dấu xác nhận trước khi ${action === "SUBMIT" ? "gửi duyệt" : "duyệt"}.`);

  const at = new Date().toISOString();
  const stamp: Partial<WorkShift> = {
    SUBMIT: { submittedBy: user.id, submittedAt: at },
    APPROVE: { approvedBy: user.id, approvedAt: at },
    PUBLISH: { publishedBy: user.id, publishedAt: at },
    WITHDRAW: {}, REJECT: {}, REOPEN: { approvedBy: undefined, approvedAt: undefined },
  }[action];
  if (action === "SUBMIT") await discardPending(first.scheduleId);
  for (const w of works) await s.workShifts.update(w.id, { status: t.to, updatedAt: at, ...stamp });
  const affected = action === "PUBLISH" ? await publishSnapshot(user, first.scheduleId, works.map((w) => w.id)) : new Set<string>();

  const schedule = (await s.schedules.get(first.scheduleId))!;
  const what = works.length === 1 ? shiftLabel(first) : `${works.length} ca`;
  const review = toReview ? ` (${toReview} người cần rà soát giờ làm${t.needsLaborReview ? ", đã xác nhận xem" : ""})` : "";
  await logSchedule(user, schedule.id, action, `${t.label}: ${what}${reason ? `. Lý do: ${reason}` : ""}${review}`, works.map((w) => ({ id: w.id, status: w.status })), { status: t.to });

  if (quiet) return;
  const label = `${await scheduleLabel(schedule)}, ${what}`;
  const href = `/lich-lam-viec?ch=${schedule.storeId}&ngay=${first.date}`;
  const managers = isManagerOf(schedule.storeId);
  if (action === "SUBMIT") await notify(user, isOwner, { title: "Có ca chờ duyệt", body: `${label} do ${user.displayName} gửi.`, href });
  if (action === "REJECT") await notify(user, managers, { title: "Ca bị trả lại", body: `${label}: ${reason}`, href });
  if (action === "APPROVE") await notify(user, managers, { title: "Ca đã được duyệt", body: `${label} đang chờ công bố.`, href });
  if (action === "REOPEN") await notify(user, (u) => isOwner(u) || managers(u), { title: "Ca được mở lại để sửa", body: `${label}: ${reason}`, href });
  if (action === "PUBLISH") {
    await notify(user, managers, { title: "Ca đã công bố", body: label, href });
    await notify(user, (u) => !managers(u) && !!u.employeeId && affected.has(u.employeeId), {
      title: works.some((w) => w.revision) ? "Lịch làm việc có thay đổi" : "Lịch làm việc mới", body: `${label} đã được công bố. Xem ca của bạn.`, href: `/lich-cua-toi?tuan=${schedule.weekStart}`,
    });
  }
}

/** Áp dụng cho mọi ca trong tuần đang ở đúng bước. Trả về số ca đã chuyển. */
export async function transitionSchedule(user: UserAccount, scheduleId: string, action: ScheduleAction, reason: string, laborReviewed = false) {
  await getSchedule(user, scheduleId, TRANSITIONS[action].permission);
  const works = shiftsFor(action, await s.workShifts.list({ scheduleId }));
  if (!works.length) throw new SchedulingError("Không có ca nào ở đúng bước để thực hiện. Vui lòng tải lại trang.");
  await transitionShifts(user, works.map((w) => w.id), action, reason, laborReviewed);
  return works.length;
}

/**
 * "Đồng ý và báo nhân viên": đi lần lượt qua gửi → duyệt → công bố, không bỏ bước kiểm tra nào.
 * Chỉ người có quyền duyệt dùng được, và mỗi bước đều có nhật ký riêng.
 */
export async function approveAndPublish(user: UserAccount, ids: string[], laborReviewed: boolean, until: "SUBMIT" | "APPROVE" | "PUBLISH" = "PUBLISH") {
  const steps = ["SUBMIT", "APPROVE", "PUBLISH"] as const;
  const works = await Promise.all([...new Set(ids)].map((id) => getWorkShift(user, id, "schedule.approve")));
  for (const action of steps.slice(0, steps.indexOf(until) + 1)) {
    const now = await Promise.all(works.map((w) => getWorkShift(user, w.id)));
    const ready = shiftsFor(action, now);
    // Chỉ báo tin ở bước cuối, tránh ba thông báo cho một lần bấm.
    if (ready.length) await transitionShifts(user, ready.map((w) => w.id), action, "", laborReviewed, action !== "PUBLISH");
  }
}

/**
 * Thay người nhanh cho người có quyền duyệt: ca đang ở bước nào thì sau khi thay vẫn ở bước đó.
 * Ca đã công bố được mở lại, thay người, kiểm tra và công bố lại trong một lần bấm; nhân viên được báo ngay.
 * employeeId bỏ trống = chỉ bỏ người đang đứng.
 */
export async function quickPlace(user: UserAccount, input: { shiftId: string; employeeId?: string; replaceId?: string; laborReviewed: boolean }) {
  const shift = await getShift(input.shiftId);
  const work = await getWorkShift(user, shift.workShiftId, "schedule.approve");
  const { ctx, shifts, assignments } = await loadContext(shift.date);
  if (input.employeeId) {
    const e = requireEligible(ctx, shift, input.employeeId, shifts.filter((x) => x.workShiftId === work.id).map((x) => x.id));
    const notes = laborNotices(ctx.workload.get(e.id) ?? [], shift, e.birthDate);
    if (notes.length && !input.laborReviewed) throw new SchedulingError(`${e.fullName} có cảnh báo giờ làm: ${notes[0].message}. Hãy xem rồi xác nhận.`);
  }
  const back = ({ PENDING_APPROVAL: "SUBMIT", APPROVED: "APPROVE", PUBLISHED: "PUBLISH" } as const)[work.status as string as "PUBLISHED"];
  if (back) {
    // Kiểm tra trước khi mở lại, để không bỏ dở giữa chừng.
    const rows = shifts.filter((x) => x.workShiftId === work.id);
    const stay = assignments.filter((a) => a.id !== input.replaceId && rows.some((x) => x.id === a.shiftId));
    if (!input.employeeId && !stay.length) throw new SchedulingError("Ca này chỉ còn một người. Hãy chọn người thay thay vì bỏ trống.");
    for (const a of stay) {
      const e = ctx.employees.find((x) => x.id === a.employeeId)!;
      const [problem] = checkHard(ctx, e, rows.find((x) => x.id === a.shiftId)!);
      if (problem) throw new SchedulingError(`Trong ca còn ${e.fullName} đang vướng: ${problem.message}. Hãy thay người này trước.`);
    }
    if (work.status === "PENDING_APPROVAL") await transitionShifts(user, [work.id], "WITHDRAW", "", false, true);
    else await transitionShifts(user, [work.id], "REOPEN", "Thay người nhanh", false, true);
  }
  let done = "Đã bỏ khỏi ca";
  if (input.employeeId) done = await placeEmployee(user, { shiftId: shift.id, employeeId: input.employeeId, replaceId: input.replaceId });
  else if (input.replaceId) await unassign(user, input.replaceId);
  // Cảnh báo giờ làm của những người còn lại đã được xác nhận ở lần duyệt trước.
  if (back) await approveAndPublish(user, [work.id], true, back);
  return { done, published: work.status === "PUBLISHED" };
}
