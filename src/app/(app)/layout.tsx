import { Sidebar, type NavKey } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const items: NavKey[] = [];
  if (can(user, "dashboard.view")) items.push("dashboard");
  if (user.employeeId) items.push("me");
  if (can(user, "employee.viewStore")) items.push("employees");
  if (can(user, "skill.view")) items.push("skills");
  if (can(user, "card.view")) items.push("cards");
  if (can(user, "card.edit")) items.push("studio");
  if (user.employeeId && can(user, "card.view")) items.push("myCard");
  if (can(user, "store.view")) items.push("stores");
  if (can(user, "access.manage")) items.push("access");

  return (
    <div className="flex min-h-screen">
      <Sidebar items={items} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar user={user} />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
