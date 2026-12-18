/** Quy tắc đổi ca: sau khi đổi, CẢ HAI người vẫn phải qua mọi điều kiện bắt buộc. */
import type { Employee } from "@/domain/types";
import { checkHard, type EngineContext } from "./constraints";
import type { Shift } from "./types";

export interface SwapPlan {
  requester: Employee;
  peer: Employee;
  shift: Shift;
  /** Ca đồng nghiệp trả lại cho người gửi (không có = chỉ nhờ làm thay). */
  returnShift?: Shift;
}

const inShift = (ctx: EngineContext, e: Employee, s: Shift) => (ctx.workload.get(e.id) ?? []).some((x) => x.id === s.id);

/** Danh sách lý do không đổi được; rỗng = đổi được. */
export function swapProblems(ctx: EngineContext, { requester, peer, shift, returnShift }: SwapPlan): string[] {
  if (requester.id === peer.id) return ["Không thể đổi ca với chính mình"];
  if (!inShift(ctx, requester, shift)) return [`${requester.fullName} không còn trong ca này`];
  if (inShift(ctx, peer, shift)) return [`${peer.fullName} đã có trong ca này`];
  if (returnShift) {
    if (!inShift(ctx, peer, returnShift)) return [`${peer.fullName} không còn trong ca đổi lại`];
    if (inShift(ctx, requester, returnShift)) return [`${requester.fullName} đã có trong ca đổi lại`];
  }
  return [
    ...checkHard(ctx, peer, shift, returnShift ? [returnShift.id] : []).map((v) => `${peer.fullName}: ${v.message}`),
    ...(returnShift ? checkHard(ctx, requester, returnShift, [shift.id]).map((v) => `${requester.fullName}: ${v.message}`) : []),
  ];
}

/** Các ca của đồng nghiệp có thể đổi lại hợp lệ. */
export const returnOptions = (ctx: EngineContext, plan: Omit<SwapPlan, "returnShift">, peerShifts: Shift[]) =>
  peerShifts.filter((r) => r.id !== plan.shift.id && swapProblems(ctx, { ...plan, returnShift: r }).length === 0);
