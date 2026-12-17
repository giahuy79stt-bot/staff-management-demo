import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { repo } from "@/server/repositories";
import { getCurrentUser } from "@/server/auth/session";
import { signInDemo } from "@/server/actions/auth";
import { ROLE_LABEL } from "@/domain/labels";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/states";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export const metadata: Metadata = { title: "Đăng nhập" };

export default async function LoginPage({ searchParams }: PageProps<"/dang-nhap">) {
  if (await getCurrentUser()) redirect("/");
  const { loi } = await searchParams;
  const [users, stores] = await Promise.all([repo.users.list(), repo.stores.list()]);
  const storeName = Object.fromEntries(stores.map((s) => [s.id, s.name]));

  return (
    <main className="relative grid min-h-screen place-items-center p-4">
      <div className="absolute right-4 top-4"><ThemeToggle /></div>
      <div className="w-full max-w-lg animate-fade-up">
        <div className="mb-6 text-center">
          <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-primary font-display text-2xl font-bold text-primary-fg">S</span>
          <h1 className="font-display text-2xl font-bold tracking-wider">STAFF MANAGEMENT SYSTEM</h1>
          <p className="mt-1 text-sm text-muted">Chicken Talk · Lean Talk · Net Talk</p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <h2 className="font-semibold">Chọn tài khoản demo</h2>
          <p className="mb-4 mt-1 text-sm text-muted">
            Giai đoạn 1 chưa có database nên chưa có mật khẩu. Chọn một tài khoản mẫu để xem hệ thống theo từng vai trò.
          </p>
          {loi && <div className="mb-3"><Notice tone="error">Tài khoản không hợp lệ hoặc đã bị khóa.</Notice></div>}
          <div className="grid gap-2">
            {users.filter((u) => u.active).map((u) => (
              <form key={u.id} action={signInDemo}>
                <input type="hidden" name="userId" value={u.id} />
                <button className="flex w-full items-center gap-3 rounded-xl border border-border p-3 text-left transition hover:border-primary hover:bg-surface-2">
                  <Avatar name={u.displayName} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{u.displayName}</span>
                    <span className="block truncate text-xs text-muted">
                      {u.role === "MANAGER" ? u.storeIds.map((s) => storeName[s]).join(", ") : u.role === "OWNER" ? "Tất cả cửa hàng" : "Tài khoản cá nhân"}
                    </span>
                  </span>
                  <Badge tone={u.role === "OWNER" ? "gold" : u.role === "MANAGER" ? "primary" : "xp"}>{ROLE_LABEL[u.role]}</Badge>
                </button>
              </form>
            ))}
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-muted">Toàn bộ tên và số liệu là dữ liệu mẫu, không phải nhân viên thật.</p>
      </div>
    </main>
  );
}
