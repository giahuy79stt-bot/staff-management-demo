import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safeNext } from "@/domain/accounts";
import { oneParam } from "@/lib/search-params";
import { getCurrentUser } from "@/server/auth/session";
import { DEMO_PASSWORD } from "@/server/data/demo";
import { repo } from "@/server/repositories";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Đăng nhập" };

export default async function LoginPage({ searchParams }: PageProps<"/dang-nhap">) {
  const next = safeNext(oneParam((await searchParams).tiep) || "/");
  if (await getCurrentUser()) redirect(next);
  const demo = new Set(await repo.auth.demoIds());
  const accounts = demo.size ? (await repo.users.list()).filter((u) => demo.has(u.id) && u.active).map((u) => ({ username: u.username, name: u.displayName, role: u.role })) : [];
  return (
    <AuthShell title="Đăng nhập" intro="Dùng tài khoản riêng của bạn.">
      <LoginForm next={next} trial={!process.env.DATABASE_URL} demo={accounts.length ? { password: DEMO_PASSWORD, accounts } : null} />
    </AuthShell>
  );
}
