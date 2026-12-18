import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Check, Minus } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can, PERMISSION_LABEL, ROLE_PERMISSIONS, type Permission } from "@/domain/permissions";
import { listAccounts } from "@/server/services/access";
import { salaryViewLog } from "@/server/services/salary";
import { PageHeader, Card, CardHeader } from "@/components/ui/card";
import { ROLE_LABEL } from "@/domain/labels";
import { AccountRow } from "@/components/access/account-row";
import { EmptyState } from "@/components/ui/states";
import type { Role } from "@/domain/types";

export const metadata: Metadata = { title: "Phân quyền" };
const ROLES: Role[] = ["OWNER", "MANAGER", "EMPLOYEE"];

export default async function AccessPage() {
  const user = await requireUser();
  if (!can(user, "access.manage")) notFound();
  const [{ users, stores, log }, salaryLog] = await Promise.all([listAccounts(user), salaryViewLog(user)]);
  return (
    <>
      <PageHeader title="Phân quyền" subtitle="Vai trò và phạm vi cửa hàng. Tạo tài khoản, cấp mã và khóa ở trang Tài khoản." />
      <Card>
        <CardHeader title="Tài khoản" subtitle="Quản lý chỉ thao tác được trên cửa hàng được giao" />
        <div className="divide-y divide-border">
          {users.map((u) => <AccountRow key={u.id} account={u} stores={stores.map((s) => ({ id: s.id, name: s.name }))} isSelf={u.id === user.id} />)}
        </div>
      </Card>

      <Card className="mt-6">
        <CardHeader title="Bảng quyền theo vai trò" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted">
              <tr><th className="px-5 py-2">Quyền</th>{ROLES.map((r) => <th key={r} className="px-5 py-2 text-center">{ROLE_LABEL[r]}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(Object.keys(PERMISSION_LABEL) as Permission[]).map((p) => (
                <tr key={p}>
                  <td className="px-5 py-2">{PERMISSION_LABEL[p]}</td>
                  {ROLES.map((r) => (
                    <td key={r} className="px-5 py-2 text-center">
                      {ROLE_PERMISSIONS[r].includes(p) ? <Check className="mx-auto size-4 text-xp" aria-label="Có" /> : <Minus className="mx-auto size-4 text-muted" aria-label="Không" />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-border px-5 py-3 text-xs text-muted">Nhân viên luôn xem được hồ sơ, kỹ năng, lịch và lương của chính mình. Quản lý xem được mức lương của nhân viên ở mọi cửa hàng nhưng không sửa được; hồ sơ chi tiết vẫn chỉ mở được trong cửa hàng được giao.</p>
      </Card>

      <Card className="mt-6">
        <CardHeader title="Nhật ký thao tác gần đây" subtitle="Ghi lại ai đã thêm, sửa, đánh giá hoặc đổi quyền" />
        {log.length === 0 ? <EmptyState title="Chưa có thao tác nào trong phiên chạy này" /> : (
          <ul className="divide-y divide-border">
            {log.map((l) => (
              <li key={l.id} className="px-5 py-2.5 text-sm">
                <span className="font-medium">{l.actorName}</span> · {l.summary}
                <span className="block text-xs text-muted">{new Date(l.at).toLocaleString("vi-VN")}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="mt-6">
        <CardHeader title="Nhật ký xem lương" subtitle="Ai đã mở xem lương của ai, 100 lượt gần nhất. Không ghi số tiền." />
        {salaryLog.length === 0 ? <EmptyState title="Chưa có lượt xem lương nào" /> : (
          <ul className="max-h-96 divide-y divide-border overflow-auto">
            {salaryLog.map((l) => (
              <li key={l.id} className="px-5 py-2.5 text-sm">
                <span className="font-medium">{l.actorName}</span> · {l.summary}
                <span className="block text-xs text-muted">{new Date(l.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
