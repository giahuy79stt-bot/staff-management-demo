import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotForm } from "@/components/auth/forgot-form";

export const metadata: Metadata = { title: "Quên mật khẩu" };

export default function ForgotPage() {
  return (
    <AuthShell title="Quên mật khẩu" intro="Quản lý sẽ nhận thông báo và đưa bạn một mã để tự đặt mật khẩu mới.">
      <ForgotForm />
    </AuthShell>
  );
}
