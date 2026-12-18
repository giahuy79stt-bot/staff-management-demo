"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Result, useAction } from "@/components/scheduling/ui";
import { MIN_PASSWORD, normalizeUsername, passwordProblem } from "@/domain/accounts";
import { redeemAction } from "@/server/actions/auth";
import { PasswordField, TextField } from "./fields";

/** Nhập mã một lần và tự đặt mật khẩu. Dùng cho cả kích hoạt lần đầu và đặt lại mật khẩu. */
export function RedeemForm({ username: initial }: { username: string }) {
  const { pending, result, run } = useAction();
  const [problem, setProblem] = useState("");
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const [username, code, password] = ["username", "code", "password"].map((k) => String(f.get(k)));
        const wrong = password !== f.get("again") ? "Hai lần nhập mật khẩu chưa giống nhau." : passwordProblem(password, normalizeUsername(username));
        setProblem(wrong ?? "");
        if (!wrong) run(() => redeemAction({ username, code, password }));
      }}
    >
      <TextField label="Tên đăng nhập" name="username" required defaultValue={initial} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={60} />
      <TextField label="Mã do quản lý cấp" name="code" required placeholder="VD: K7MP-3XQA" autoComplete="one-time-code" autoCapitalize="characters" autoCorrect="off" spellCheck={false} maxLength={30} className="font-display tracking-widest uppercase placeholder:normal-case placeholder:tracking-normal" />
      <PasswordField label="Mật khẩu mới" name="password" required autoComplete="new-password" maxLength={128} hint={`Ít nhất ${MIN_PASSWORD} ký tự. Một câu ngắn dễ nhớ là tốt nhất.`} />
      <PasswordField label="Nhập lại mật khẩu mới" name="again" required autoComplete="new-password" maxLength={128} />
      <Result result={problem ? { ok: false, message: problem } : result?.ok ? null : result} />
      <Button className="min-h-12 text-base!" disabled={pending}>{pending ? "Đang lưu…" : "Đặt mật khẩu và đăng nhập"}</Button>
    </form>
  );
}
