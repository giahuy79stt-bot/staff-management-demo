/** Chi phí nhân sự DỰ KIẾN – chỉ để cân đối lịch, không phải bảng lương. */
import type { Employee } from "@/domain/types";
import { shiftHours } from "./time";
import type { SchedulingRules, Shift } from "./types";

export type BudgetStatus = "NONE" | "WITHIN" | "NEAR" | "OVER";

/** null = chưa có mức lương trong hồ sơ. */
export function hourlyRate(e: Pick<Employee, "payType" | "contractSalary">, rules: Pick<SchedulingRules, "monthlyHours">): number | null {
  if (!e.contractSalary) return null;
  return e.payType === "HOURLY" ? e.contractSalary : e.contractSalary / rules.monthlyHours;
}

export const shiftCost = (e: Employee, s: Pick<Shift, "start" | "end">, rules: SchedulingRules) =>
  Math.round((hourlyRate(e, rules) ?? 0) * shiftHours(s));

export function budgetStatus(cost: number, budget: number | undefined, warnPercent: number): BudgetStatus {
  if (!budget) return "NONE";
  if (cost > budget) return "OVER";
  return cost >= (budget * warnPercent) / 100 ? "NEAR" : "WITHIN";
}
