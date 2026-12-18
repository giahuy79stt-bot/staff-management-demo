import type { Metadata } from "next";
import { requireUser, sessionToken } from "@/server/auth/session";
import { mySessions } from "@/server/services/sign-in";
import { ROLE_LABEL } from "@/domain/labels";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChangePassword, LogoutOthers } from "@/components/auth/my-account";
import { signOut } from "@/server/actions/auth";

export const metadata: Metadata = { title: "Tài khoản của tôi" };

export default async function MyAccountPage() {
  const user = await requireUser();
  const sessions = await mySessions(user, await sessionToken());
  return (
    <>
      <PageHeader title="Tài khoản của tôi" subtitle={`${user.displayName}, ${ROLE_LABEL[user.role].toLowerCase()}. Tên đăng nhập: ${user.username}`} actions={<form action={signOut}><Button variant="secondary" className="min-h-11">Đăng xuất</Button></form>} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Đổi mật khẩu" subtitle="Đổi xong, các thiết bị khác phải đăng nhập lại" /><ChangePassword username={user.username} /></Card>
        <Card>
          <CardHeader title="Thiết bị đang đăng nhập" subtitle="Thấy thiết bị lạ thì đăng xuất chúng và đổi mật khẩu" />
          <ul className="divide-y divide-border">
            {sessions.map((s) => <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm"><span><b className="block">{s.device}</b><span className="text-xs text-muted">Đăng nhập {new Date(s.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</span></span>{s.current && <Badge tone="xp">Máy này</Badge>}</li>)}
          </ul>
          {sessions.length > 1 && <div className="border-t border-border p-5"><LogoutOthers /></div>}
        </Card>
      </div>
    </>
  );
}
