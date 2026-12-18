/** Quy trình trạng thái lịch. Không có đường tắt nào bỏ qua bước duyệt của chủ. */
import type { Permission } from "@/domain/permissions";
import type { ScheduleStatus } from "./types";

export type ScheduleAction = "SUBMIT" | "WITHDRAW" | "REJECT" | "APPROVE" | "PUBLISH" | "REOPEN";

interface Transition {
  from: ScheduleStatus[];
  to: ScheduleStatus;
  permission: Permission;
  label: string;
  needsReason?: boolean;
  /** Phải qua lại toàn bộ điều kiện bắt buộc. */
  validates?: boolean;
  /** Nếu có cảnh báo theo luật lao động thì người thao tác phải xác nhận đã rà soát. */
  needsLaborReview?: boolean;
}

export const TRANSITIONS: Record<ScheduleAction, Transition> = {
  SUBMIT: { from: ["DRAFT", "PROPOSED"], to: "PENDING_APPROVAL", permission: "schedule.create", label: "Gửi duyệt", validates: true, needsLaborReview: true },
  WITHDRAW: { from: ["PENDING_APPROVAL"], to: "DRAFT", permission: "schedule.create", label: "Rút lại để sửa" },
  REJECT: { from: ["PENDING_APPROVAL"], to: "DRAFT", permission: "schedule.approve", label: "Trả lại", needsReason: true },
  APPROVE: { from: ["PENDING_APPROVAL"], to: "APPROVED", permission: "schedule.approve", label: "Duyệt", validates: true, needsLaborReview: true },
  PUBLISH: { from: ["APPROVED"], to: "PUBLISHED", permission: "schedule.approve", label: "Công bố", validates: true },
  REOPEN: { from: ["APPROVED", "PUBLISHED"], to: "DRAFT", permission: "schedule.create", label: "Mở lại để sửa", needsReason: true },
};
export const SCHEDULE_ACTIONS = Object.keys(TRANSITIONS) as ScheduleAction[];

export const isEditable = (status: ScheduleStatus) => status === "DRAFT" || status === "PROPOSED";
