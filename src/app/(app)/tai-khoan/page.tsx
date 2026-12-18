import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { listManagedAccounts } from "@/server/services/accounts";
import { PageHeader } from "@/components/ui/card";
import { AccountManager } from "@/components/accounts/account-manager";

export const metadata: Metadata = { title: "Tài khoản" };

export default async function AccountsPage() {
  const user = await requireUser();
  if (!can(user, "account.manage")) notFound();
  return (
    <>
      <PageHeader title="Tài khoản" subtitle="Mỗi người một tài khoản và tự đặt mật khẩu bằng mã bạn cấp. Không ai xem được mật khẩu của người khác." />
      <AccountManager data={await listManagedAccounts(user)} isOwner={user.role === "OWNER"} />
    </>
  );
}
