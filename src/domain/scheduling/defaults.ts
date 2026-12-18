import type { SchedulingRules } from "./types";

/** Giá trị khởi đầu – chủ doanh nghiệp chỉnh trong "Cấu hình xếp ca". Không có giới hạn giờ làm mặc định. */
export const DEFAULT_RULES: SchedulingRules = {
  weights: { skill: 35, availability: 20, balance: 15, cost: 15, continuity: 10, preference: 5 },
  limits: [],
  hoursGapPercent: 30,
  monthlyHours: 208,
  weeklyBudget: {},
  budgetWarnPercent: 90,
  reminders: {
    enabled: true,
    openWeekday: 3,
    openTime: "09:00",
    deadlineWeekday: 4,
    deadlineTime: "20:00",
    lastCallHours: 3,
    managerDeadlineWeekday: 5,
    managerDeadlineTime: "20:00",
  },
};
