import type { Metadata } from "next";
import Link from "next/link";
import { requireSimpleUser } from "@/app/don-gian/guard";
import { getApprovals } from "@/server/services/scheduling/simple";
import { signOut } from "@/server/actions/auth";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { SimpleNav } from "@/components/simple/simple-nav";

export const metadata: Metadata = { title: { default: "Bản đơn giản", template: "%s · Staff Management" } };

/** Giao diện đơn giản cho điện thoại: chữ to, bốn nút ở dưới. Quyền giống hệt bản đầy đủ và vẫn kiểm tra ở máy chủ. */
export default async function SimpleLayout({ children }: LayoutProps<"/don-gian">) {
  const user = await requireSimpleUser();
  const a = await getApprovals(user);
  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-28 text-lg">
      <main className="grid grid-cols-1 gap-5 px-4 py-5">{children}</main>
      <footer className="flex flex-wrap items-center justify-center gap-x-6 px-4 text-base text-muted">
        <ThemeToggle />
        <Link href="/?ban=day-du" className="py-3 underline">Dùng bản đầy đủ</Link>
        <Link href="/tai-khoan-cua-toi" className="py-3 underline">Đổi mật khẩu</Link>
        <form action={signOut}><button className="py-3 underline">Đăng xuất</button></form>
      </footer>
      <SimpleNav waiting={a.leaves.length + a.swaps.length + a.requests.length + a.groups.length} />
    </div>
  );
}
