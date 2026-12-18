"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Result, useAction } from "@/components/scheduling/ui";
import { ROLE_LABEL } from "@/domain/labels";
import type { Role } from "@/domain/types";
import { loginAction } from "@/server/actions/auth";
import { PasswordField, TextField } from "./fields";

export function LoginForm({ next, demo, trial }: { next: string; trial: boolean; demo: { password: string; accounts: { username: string; name: string; role: Role }[] } | null }) {
  const { pending, result, run } = useAction();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  return (
    <>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const remember = new FormData(e.currentTarget).get("remember") === "on";
          run(() => loginAction({ username, password, remember }, next));
        }}
      >
        <TextField label="Tên đăng nhập" name="username" required autoFocus autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={60} value={username} onChange={(e) => setUsername(e.target.value)} hint="Thường là mã nhân viên hoặc số điện thoại" />
        <PasswordField label="Mật khẩu" name="password" required autoComplete="current-password" maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="remember" className="size-5 accent-[var(--primary)]" />Ghi nhớ trên máy này</label>
          <Link href="/quen-mat-khau" className="flex min-h-11 items-center font-medium text-primary hover:underline">Quên mật khẩu?</Link>
        </div>
        <Result result={result?.ok ? null : result} />
        <Button className="min-h-12 text-base!" disabled={pending}>{pending ? "Đang đăng nhập…" : "Đăng nhập"}</Button>
      </form>
      <p className="mt-5 text-sm text-muted">Lần đầu sử dụng? <Link href="/kich-hoat" className="font-medium text-primary hover:underline">Kích hoạt tài khoản</Link></p>
      {demo && demo.accounts.length > 0 && (
        <details open={trial} className="mt-6 rounded-xl border border-border p-4 text-sm">
          <summary className="cursor-pointer font-semibold">Dùng thử bằng tài khoản mẫu</summary>
          <p className="my-3 text-muted">{trial ? "Đây là bản xem thử công khai: ai cũng vào được và dữ liệu có thể tự trở về ban đầu. Đừng nhập thông tin thật. " : "Dữ liệu ở đây là dữ liệu mẫu. "}Bấm một tài khoản để điền sẵn, rồi bấm Đăng nhập. Mật khẩu mẫu: <b className="text-text">{demo.password}</b></p>
          <ul className="grid gap-1.5">
            {demo.accounts.map((a) => (
              <li key={a.username}>
                <button type="button" onClick={() => { setUsername(a.username); setPassword(demo.password); }} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-border px-3 text-left hover:border-primary">
                  <span className="min-w-0 truncate font-medium">{a.name}</span><span className="shrink-0 text-xs text-muted">{ROLE_LABEL[a.role]}, {a.username}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
