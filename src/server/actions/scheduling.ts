"use server";
/** Cổng vào từ giao diện: xác thực người dùng → kiểm tra dữ liệu → gọi nghiệp vụ. */
import * as schema from "@/domain/scheduling/schemas";
import { read, run, type ActionResult } from "./run";
import * as schedules from "@/server/services/scheduling/schedules";
import * as works from "@/server/services/scheduling/work-shifts";
import { approveAndPublish, quickPlace, transitionSchedule, transitionShifts } from "@/server/services/scheduling/transitions";
import { getDayCosts, type DayCosts } from "@/server/services/scheduling/tactics";
import * as requests from "@/server/services/scheduling/requests";
import { markRead } from "@/server/services/scheduling/notifications";
import { saveRules, saveTemplate } from "@/server/services/scheduling/policy";

export type { ActionResult };

/* ----- Quản lý lịch ----- */
export const generateShiftsAction = async (input: unknown) =>
  run(schema.storeWeekSchema, input, async (u, d) => {
    const n = await works.generateFromTemplates(u, d.storeId, d.weekStart);
    return n ? `Đã tạo ${n} ca từ mẫu.` : "Các ca theo mẫu đã có đủ.";
  });
export const copyWeekAction = async (input: unknown) =>
  run(schema.storeWeekSchema, input, async (u, d) => {
    const r = await works.copyPreviousWeek(u, d.storeId, d.weekStart);
    return `Đã thêm ${r.added} ca, xếp ${r.copied} lượt.${r.skipped ? ` ${r.skipped} lượt bị bỏ qua vì không còn đủ điều kiện.` : ""}`;
  });
export const copyDayAction = async (input: unknown) =>
  run(schema.copyDaySchema, input, async (u, d) => {
    const r = await works.copyDay(u, d);
    return `Đã thêm ${r.added} ca${d.withPeople ? `, xếp ${r.copied} lượt` : ""}.${r.skipped ? ` ${r.skipped} lượt bị bỏ qua vì không còn đủ điều kiện.` : ""}`;
  });
export const saveWorkShiftAction = async (input: unknown) => run(schema.workShiftSchema, input, async (u, d) => (await works.saveWorkShift(u, d), "Đã lưu ca."));
export const deleteWorkShiftAction = async (input: unknown) => run(schema.idSchema, input, async (u, d) => (await works.deleteWorkShift(u, d.id), "Đã xóa ca."));
export const assignAction = async (input: unknown) => run(schema.assignSchema, input, async (u, d) => `Đã xếp ${await schedules.assignEmployee(u, d.shiftId, d.employeeId)} vào ca.`);
export const placeAction = async (input: unknown) => run(schema.placeSchema, input, async (u, d) => `${await schedules.placeEmployee(u, d)}.`);
export const quickPlaceAction = async (input: unknown) =>
  run(schema.quickPlaceSchema, input, async (u, d) => {
    const r = await quickPlace(u, d);
    return `${r.done}.${r.published ? " Nhân viên trong ca đã được báo." : ""}`;
  });
export const publishShiftsAction = async (input: unknown) => run(schema.publishShiftsSchema, input, async (u, d) => (await approveAndPublish(u, d.workShiftIds, d.laborReviewed), "Xong. Nhân viên đã nhận được lịch."));
export const moveAction = async (input: unknown) => run(schema.moveSchema, input, async (u, d) => (await schedules.moveAssignment(u, d.assignmentId, d.shiftId), "Đã chuyển ca."));
export const unassignAction = async (input: unknown) => run(schema.idSchema, input, async (u, d) => (await schedules.unassign(u, d.id), "Đã bỏ khỏi ca."));
export const proposeAction = async (input: unknown) =>
  run(schema.proposeSchema, input, async (u, d) => {
    const n = await schedules.createProposal(u, d.id, d.workShiftId);
    return n ? `Hệ thống đề xuất ${n} lượt xếp. Hãy xem lại rồi áp dụng.` : "Không có ai đủ điều kiện cho các chỗ trống. Xem lý do bên dưới.";
  });
export const applyProposalAction = async (input: unknown) =>
  run(schema.applyProposalSchema, input, async (u, d) => {
    const r = await schedules.applyProposal(u, d.id, d.picks);
    return `Đã áp dụng ${r.applied} đề xuất.${r.skipped ? ` ${r.skipped} lượt bị bỏ qua vì dữ liệu đã thay đổi.` : ""}`;
  });
export const discardProposalAction = async (input: unknown) => run(schema.idSchema, input, async (u, d) => (await schedules.discardProposal(u, d.id), "Đã bỏ đề xuất."));
export const transitionAction = async (input: unknown) =>
  run(schema.transitionSchema, input, async (u, d) => {
    if (d.workShiftIds) await transitionShifts(u, d.workShiftIds, d.action, d.reason, d.laborReviewed);
    else await transitionSchedule(u, d.scheduleId, d.action, d.reason, d.laborReviewed);
    return { SUBMIT: "Đã gửi chủ doanh nghiệp duyệt.", WITHDRAW: "Đã rút lại để sửa.", REJECT: "Đã trả lại cho quản lý.", APPROVE: "Đã duyệt. Bấm Công bố để nhân viên xem được lịch.", PUBLISH: "Đã công bố lịch cho nhân viên.", REOPEN: "Đã mở lại để sửa." }[d.action];
  });

export const candidatesAction = async (input: unknown): Promise<ActionResult<Awaited<ReturnType<typeof schedules.getCandidates>>>> => read(schema.idSchema, input, (u, d) => schedules.getCandidates(u, d.id));
export const dayCostsAction = async (input: unknown): Promise<ActionResult<DayCosts>> => read(schema.dateSchema, input, (u, d) => getDayCosts(u, d.date));

/* ----- Nhân viên ----- */
export const saveAvailabilityAction = async (input: unknown) => run(schema.availabilitySchema, input, async (u, d) => (await requests.saveAvailability(u, d), "Đã gửi khai báo lịch."));
export const requestShiftAction = async (input: unknown) => run(schema.shiftRequestSchema, input, async (u, d) => (await requests.requestShift(u, d), "Đã gửi đăng ký ca."));
export const cancelRequestAction = async (input: unknown) => run(schema.idSchema, input, async (u, d) => (await requests.cancelShiftRequest(u, d.id), "Đã hủy đăng ký."));
export const submitLeaveAction = async (input: unknown) => run(schema.leaveSchema, input, async (u, d) => (await requests.submitLeave(u, d), "Đã gửi đơn xin nghỉ."));
export const createSwapAction = async (input: unknown) => run(schema.swapSchema, input, async (u, d) => (await requests.createSwap(u, d), "Đã gửi yêu cầu cho đồng nghiệp."));
export const replySwapAction = async (input: unknown) =>
  run(schema.swapReplySchema, input, async (u, d) => (await requests.replySwap(u, d.id, d.accept, d.returnShiftId), d.accept ? "Đã đồng ý, chờ quản lý duyệt." : "Đã từ chối."));
export const cancelSwapAction = async (input: unknown) => run(schema.idSchema, input, async (u, d) => (await requests.cancelSwap(u, d.id), "Đã hủy yêu cầu đổi ca."));

export const swapPeersAction = async (input: unknown): Promise<ActionResult<Awaited<ReturnType<typeof requests.listSwapPeers>>>> => read(schema.idSchema, input, (u, d) => requests.listSwapPeers(u, d.id));

/* ----- Quản lý xử lý yêu cầu ----- */
export const decideRequestAction = async (input: unknown) => run(schema.decideSchema, input, async (u, d) => (await requests.decideShiftRequest(u, d.id, d.approve), d.approve ? "Đã duyệt đăng ký." : "Đã từ chối."));
export const decideSwapAction = async (input: unknown) => run(schema.decideSchema, input, async (u, d) => (await requests.decideSwap(u, d.id, d.approve), d.approve ? "Đã duyệt đổi ca và cập nhật lịch." : "Đã từ chối."));
export const decideLeaveAction = async (input: unknown) =>
  run(schema.decideSchema, input, async (u, d) => {
    const n = await requests.decideLeave(u, d.id, d.approve);
    return d.approve ? `Đã duyệt đơn nghỉ.${n ? ` Lưu ý: nhân viên đang có ${n} ca trong thời gian này, hãy mở lại lịch để thay người.` : ""}` : "Đã từ chối.";
  });
export const remindAction = async (input: unknown) =>
  run(schema.remindSchema, input, async (u, d) => {
    const r = await requests.remindTeam(u, d.weekStart, d.employeeId);
    return `${r.sent ? `Đã nhắc ${r.sent} người.` : "Không gửi được lời nhắc nào."}${r.withoutAccount ? ` ${r.withoutAccount} người chưa có tài khoản, cần nhắc trực tiếp.` : ""}`;
  });

/* ----- Cấu hình và thông báo ----- */
export const saveRulesAction = async (input: unknown) => run(schema.rulesSchema, input, async (u, d) => (await saveRules(u, d), "Đã lưu chính sách xếp ca."));
export const saveTemplateAction = async (input: unknown) => run(schema.templateSchema, input, async (u, d) => (await saveTemplate(u, d), "Đã lưu mẫu ca."));
export const markReadAction = async (input: unknown) => run(schema.idSchema.partial(), input, async (u, d) => (await markRead(u, d.id), "Đã đánh dấu đã đọc."));
