import { Sidebar, type NavKey } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { requireUser } from "@/server/auth/session";
import { repo } from "@/server/repositories";
import { can } from "@/domain/permissions";
import { getNotifications } from "@/server/services/scheduling/notifications";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const items: NavKey[] = [];
  if (can(user, "dashboard.view")) items.push("dashboard");
  if (can(user, "schedule.create")) items.push("schedule", "aiSchedule", "tactics", "inbox");
  if (can(user, "attendance.manage")) items.push("attendance", "hours");
  if (user.employeeId) items.push("mySchedule", "myAttendance", "myPay", "declare", "me");
  if (can(user, "employee.viewStore")) items.push("employees");
  if (can(user, "employee.viewSalary")) items.push("salaries");
  if (can(user, "payroll.review")) items.push("payroll", "payConfig");
  if (can(user, "skill.view")) items.push("skills");
  if (can(user, "card.view")) items.push("cards");
  if (can(user, "card.edit")) items.push("studio");
  if (user.employeeId && can(user, "card.view")) items.push("myCard");
  if (user.employeeId) items.push("myChibi");
  if (can(user, "store.view")) items.push("stores");
  if (can(user, "schedule.create")) items.push("schedulePolicy");
  if (can(user, "account.manage")) items.push("accounts");
  if (can(user, "access.manage")) items.push("access");
  if (can(user, "schedule.approve")) items.push("simple");
  items.push("myAccount");
  const [notifications, samples] = await Promise.all([getNotifications(user), repo.auth.demoIds()]);
  const badge = !process.env.DATABASE_URL ? "Bản xem thử, dữ liệu mẫu" : samples.length ? "Dữ liệu mẫu" : "";

  return (
    <div className="flex min-h-screen">
      <Sidebar items={items} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar user={user} notifications={notifications} badge={badge} />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
