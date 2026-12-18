import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireSimpleUser } from "@/app/don-gian/guard";
import { removalImpact } from "@/server/services/employee-removal";
import { getEmployee } from "@/server/services/employees";
import { viewSalary } from "@/server/services/salary";
import { cn } from "@/lib/format";
import { repo } from "@/server/repositories";
import { AccountControls, CreateForEmployee } from "@/components/accounts/account-controls";
import { ACCOUNT_STATUS } from "@/domain/accounts";
import { listManagedAccounts } from "@/server/services/accounts";
import { QuickEmployeeForm } from "@/components/simple/quick-employee-form";

export const metadata: Metadata = { title: "Hồ sơ nhân viên" };

/** /don-gian/nhan-vien/moi = thêm người mới. */
export default async function SimpleEmployee({ params }: PageProps<"/don-gian/nhan-vien/[id]">) {
  const { id } = await params;
  const user = await requireSimpleUser();
  const isNew = id === "moi";
  const e = isNew ? null : await getEmployee(user, id);
  if (!isNew && (!e || e.removal)) notFound();
  const [stores, positions, salary, impact] = await Promise.all([repo.stores.list(), repo.positions.list(), e ? viewSalary(user, e.id) : null, e ? removalImpact(user, e.id) : null]);
  const account = e ? (await listManagedAccounts(user)).accounts.find((a) => a.employeeId === e.id) : undefined;
  return (
    <>
    <QuickEmployeeForm
      stores={stores.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name, positions: positions.filter((p) => p.active && s.positionIds.includes(p.id)).map((p) => ({ id: p.id, name: p.name })) }))}
      employee={e && { id: e.id, fullName: e.fullName, phone: e.phone, birthDate: e.birthDate ?? "", gender: e.gender, primaryStoreId: e.primaryStoreId, crossStoreIds: e.crossStoreIds, positionIds: e.positionIds, contractType: e.contractType, payType: salary?.payType ?? "HOURLY", contractSalary: salary?.contractSalary ?? 0 }}
      shifts={impact?.shifts ?? 0}
      canRemove={!!e && user.employeeId !== e.id}
    />
    {e && !account?.isMe && (
      <section className={cn("grid gap-3 rounded-2xl border border-border bg-surface p-4", account?.waiting && "order-first")}>
        <h2 className="font-display text-xl font-bold">Tài khoản đăng nhập</h2>
        {account ? <><p className="text-base text-muted">{ACCOUNT_STATUS[account.status].label}. Tên đăng nhập: <b className="text-text">{account.username}</b></p>{account.waiting && <p className="text-base font-semibold text-warning">Người này báo quên mật khẩu. Hãy gọi hỏi đúng người rồi cấp mã.</p>}<AccountControls key={account.id} account={account} /></> : <><p className="text-base text-muted">Chưa có tài khoản.</p><CreateForEmployee employeeId={e.id} /></>}
      </section>
    )}
    </>
  );
}
