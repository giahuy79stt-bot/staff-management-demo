import type { Metadata } from "next";
import Link from "next/link";
import { oneParam } from "@/lib/search-params";
import { AuthShell } from "@/components/auth/auth-shell";
import { RedeemForm } from "@/components/auth/redeem-form";

export const metadata: Metadata = { title: "Đặt mật khẩu" };

export default async function ActivatePage({ searchParams }: PageProps<"/kich-hoat">) {
  return (
    <AuthShell title="Đặt mật khẩu" intro="Dùng khi kích hoạt lần đầu hoặc khi quên mật khẩu. Mã chỉ dùng được một lần.">
      <RedeemForm username={oneParam((await searchParams).tk).slice(0, 60)} />
      <p className="mt-4 flex flex-wrap gap-x-5 text-sm"><Link href="/quen-mat-khau" className="flex min-h-11 items-center font-medium text-primary hover:underline">Tôi chưa có mã</Link><Link href="/dang-nhap" className="flex min-h-11 items-center text-muted hover:underline">Về trang đăng nhập</Link></p>
    </AuthShell>
  );
}
