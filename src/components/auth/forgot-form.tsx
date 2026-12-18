"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Result, useAction } from "@/components/scheduling/ui";
import { forgotAction } from "@/server/actions/auth";
import { TextField } from "./fields";

export function ForgotForm() {
  const { pending, result, run } = useAction();
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); const username = String(new FormData(e.currentTarget).get("username")); run(() => forgotAction({ username })); }}>
      {result?.ok ? <Result result={result} /> : (
        <>
          <TextField label="Tên đăng nhập" name="username" required autoFocus autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={60} />
          <Result result={result} />
          <Button className="min-h-12 text-base!" disabled={pending}>{pending ? "Đang gửi…" : "Báo quản lý cấp mã"}</Button>
        </>
      )}
      <p className="flex flex-wrap gap-x-5 text-sm"><Link href="/kich-hoat" className="flex min-h-11 items-center font-medium text-primary hover:underline">Tôi đã có mã</Link><Link href="/dang-nhap" className="flex min-h-11 items-center text-muted hover:underline">Về trang đăng nhập</Link></p>
    </form>
  );
}
