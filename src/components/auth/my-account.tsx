"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Result, useAction } from "@/components/scheduling/ui";
import { MIN_PASSWORD, passwordProblem } from "@/domain/accounts";
import { changePasswordAction, logoutOthersAction } from "@/server/actions/auth";
import { PasswordField } from "./fields";

export function ChangePassword({ username }: { username: string }) {
  const { pending, result, run } = useAction();
  const [problem, setProblem] = useState("");
  const [round, setRound] = useState(0);
  return (
    <form
      key={round}
      className="grid max-w-sm gap-4 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const password = String(f.get("password"));
        const wrong = password !== f.get("again") ? "Hai lần nhập mật khẩu chưa giống nhau." : passwordProblem(password, username);
        setProblem(wrong ?? "");
        if (!wrong) run(() => changePasswordAction({ current: String(f.get("current")), password }), () => setRound(round + 1));
      }}
    >
      <input type="text" name="username" value={username} readOnly hidden autoComplete="username" />
      <PasswordField label="Mật khẩu hiện tại" name="current" required autoComplete="current-password" maxLength={200} />
      <PasswordField label="Mật khẩu mới" name="password" required autoComplete="new-password" maxLength={128} hint={`Ít nhất ${MIN_PASSWORD} ký tự.`} />
      <PasswordField label="Nhập lại mật khẩu mới" name="again" required autoComplete="new-password" maxLength={128} />
      <Result result={problem ? { ok: false, message: problem } : result} />
      <Button className="min-h-11 justify-self-start" disabled={pending}>{pending ? "Đang lưu…" : "Đổi mật khẩu"}</Button>
    </form>
  );
}

export function LogoutOthers() {
  const { pending, result, run } = useAction();
  return <div className="grid gap-3"><Result result={result} /><Button variant="secondary" className="min-h-11 justify-self-start" disabled={pending} onClick={() => run(() => logoutOthersAction())}>Đăng xuất các thiết bị khác</Button></div>;
}
