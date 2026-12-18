/**
 * DỮ LIỆU MẪU CHO TÍNH LƯƠNG. Tên và số tiền giả, gắn chữ "MẪU".
 * Hệ số mẫu lấy theo mức tối thiểu của Điều 98 Bộ luật Lao động chỉ để thử màn hình; Chủ phải tự đặt trước khi dùng thật.
 */
import "server-only";
import type { PayHoliday, PayProfile, PayrollApproval, PayrollEntry, PayrollPayment, PayrollPeriod, PayrollPolicy, PayrollRun, RateConfig } from "@/domain/payroll/types";
import { addDays, dayMonth, vnNow, weekStartOf } from "@/domain/scheduling/time";
import type { Employee } from "@/domain/types";

export interface PayrollData {
  rates: RateConfig[]; holidays: PayHoliday[]; policies: PayrollPolicy[]; profiles: PayProfile[]; periods: PayrollPeriod[]; entries: PayrollEntry[]; runs: PayrollRun[]; approvals: PayrollApproval[]; payments: PayrollPayment[];
}

export function createPayrollSeed(employees: Employee[]): PayrollData {
  const by = { createdBy: "u-owner", createdAt: new Date().toISOString() };
  const last = addDays(weekStartOf(vnNow().date), -7);
  return {
    rates: [{ id: "rc-mau", name: "Hệ số MẪU", from: "2026-01-01", overtimeBasis: "OVER_DAILY_MINUTES", overtimeAfter: 480, restWeekdays: [], nightPercent: 30, nightFrom: "22:00", nightTo: "06:00", values: { NORMAL: 100, OVERTIME: 150, REST_DAY: 200, REST_DAY_OVERTIME: 200, HOLIDAY: 300, HOLIDAY_OVERTIME: 300 }, reason: "Dữ liệu mẫu để thử", ...by }],
    holidays: [{ id: "hd-mau", date: "2027-01-01", name: "Tết Dương lịch", paidMinutes: 0, ...by }],
    policies: [{ id: "pp-mau", version: 1, proration: "CALENDAR_DAYS", standardHours: 208, roundTo: 1, breakMinutes: 0, breakOver: 0, ...by }],
    profiles: employees.filter((e) => e.contractSalary).map((e, i) => ({
      id: `cp-${i + 1}`, employeeId: e.id, version: 1, payType: e.payType, from: e.startDate, note: "Dữ liệu mẫu", ...by,
      ...(e.payType === "HOURLY" ? { hourlyRate: e.contractSalary } : { monthlySalary: e.contractSalary, ...(e.payType === "MIXED" ? { hourlyRate: 35_000, includedHours: 40 } : {}) }),
      components: i % 4 === 0 ? [{ kind: "ALLOWANCE" as const, name: "Gửi xe", basis: "PER_SHIFT" as const, amount: 5_000 }] : [],
    })),
    periods: [{ id: "pe-mau", name: `Kỳ MẪU tuần ${dayMonth(last)}`, from: last, to: addDays(last, 6), status: "DRAFT", ...by }],
    entries: [], runs: [], approvals: [], payments: [],
  };
}
