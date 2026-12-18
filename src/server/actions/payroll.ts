"use server";
/** Tính lương: cấu hình, hồ sơ lương, kỳ lương. Mọi quyền kiểm tra lại trong nghiệp vụ. */
import * as s from "@/domain/payroll/schemas";
import * as config from "@/server/services/payroll/config";
import * as periods from "@/server/services/payroll/periods";
import { run } from "./run";

export const saveRateAction = async (input: unknown) => run(s.rateConfigSchema, input, async (u, d) => `Đã lưu ${(await config.saveRateConfig(u, d)).name}. Kỳ lương đã duyệt không thay đổi; kỳ chưa duyệt cần tính lại.`);
export const endRateAction = async (input: unknown) => run(s.endRateSchema, input, async (u, d) => (await config.endRateConfig(u, d.id, d.to, d.reason), "Đã đặt ngày kết thúc."));
export const addHolidayAction = async (input: unknown) => run(s.holidaySchema, input, async (u, d) => (await config.addHoliday(u, d), "Đã thêm ngày lễ."));
export const removeHolidayAction = async (input: unknown) => run(s.idSchema, input, async (u, d) => (await config.removeHoliday(u, d.id), "Đã bỏ ngày lễ."));
export const savePolicyAction = async (input: unknown) => run(s.policySchema, input, async (u, d) => (await config.savePolicy(u, d), "Đã lưu quy tắc tính lương."));
export const saveProfileAction = async (input: unknown) => run(s.profileSchema, input, async (u, d) => (await config.saveProfile(u, d), "Đã lưu phiên bản hồ sơ lương mới."));

export const createPeriodAction = async (input: unknown) => run(s.periodSchema, input, async (u, d) => `Đã tạo ${(await periods.createPeriod(u, d)).name}.`);
export const addEntryAction = async (input: unknown) => run(s.entrySchema, input, async (u, d) => (await periods.addEntry(u, d), "Đã thêm khoản. Hãy tính lại để cập nhật bảng lương."));
export const voidEntryAction = async (input: unknown) => run(s.idSchema, input, async (u, d) => (await periods.voidEntry(u, d.id), "Đã bỏ khoản. Hãy tính lại để cập nhật bảng lương."));
export const calculateAction = async (input: unknown) =>
  run(s.calculateSchema, input, async (u, d) => {
    const r = await periods.calculate(u, d.periodId, d.reason);
    return `Đã tính ${r.slips.length} người, phiên bản ${r.version}.${r.problems.length ? ` Còn ${r.problems.length} chỗ thiếu dữ liệu.` : ""}`;
  });
export const sendReviewAction = async (input: unknown) => run(s.runSchema, input, async (u, d) => (await periods.sendToReview(u, d.runId, d.note), "Đã gửi quản lý kiểm tra."));
export const reviewAction = async (input: unknown) => run(s.reviewSchema, input, async (u, d) => (await periods.review(u, d.runId, d.ok, d.note), d.ok ? "Đã xác nhận và báo Chủ." : "Đã gửi ý kiến cho Chủ."));
export const approvePayrollAction = async (input: unknown) => run(s.approveSchema, input, async (u, d) => (await periods.approve(u, d.runId, d.confirmed, d.note), "Đã duyệt và khóa bảng lương."));
export const payAction = async (input: unknown) => run(s.paySchema, input, async (u, d) => `Đã ghi nhận trả lương ${await periods.recordPayment(u, d)} người.`);
