"use client";
/** Cấp mã, khóa, mở khóa, đổi tên đăng nhập cho một tài khoản; hoặc tạo tài khoản cho một nhân viên. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Lock, LockOpen, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputClass, NETWORK_ERROR, Result, useAction } from "@/components/scheduling/ui";
import type { AccountStatus } from "@/domain/accounts";
import { createAccountsAction, issueCodeAction, lockAccountAction, renameAccountAction } from "@/server/actions/accounts";
import type { ActionResult } from "@/server/actions/scheduling";
import type { IssuedCode } from "@/server/services/accounts";
import { IssuedCodes } from "./codes";

/** Thao tác trả về mã: giữ mã trên màn hình và tải lại dữ liệu phía sau. */
export function useIssue() {
  const router = useRouter();
  const [codes, setCodes] = useState<IssuedCode[]>([]);
  const action = useAction();
  const issue = <T,>(work: () => Promise<ActionResult<T>>, pick: (data: T) => { codes: IssuedCode[]; note?: string }) =>
    action.run(async () => {
      const r = await work().catch(() => ({ ok: false, message: NETWORK_ERROR }) as ActionResult<T>);
      if (!r.ok) return { ok: false, message: r.message };
      const p = pick(r.data!);
      setCodes(p.codes);
      router.refresh();
      return { ok: !p.note, message: p.note ?? "" };
    });
  return { ...action, codes, issue };
}

export interface ControlAccount { id: string; username: string; status: AccountStatus }

export function AccountControls({ account: a, removed }: { account: ControlAccount; removed?: boolean }) {
  const { pending, result, codes, issue, run } = useIssue();
  const [confirm, setConfirm] = useState(false);
  const [rename, setRename] = useState(false);
  const locked = a.status === "LOCKED";
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        {!locked && <Button type="button" className="min-h-11" disabled={pending} onClick={() => issue(() => issueCodeAction({ accountId: a.id }), (c) => ({ codes: [c] }))}><KeyRound className="size-4" aria-hidden />{a.status === "PENDING" ? "Cấp mã kích hoạt" : "Cấp mã đặt lại mật khẩu"}</Button>}
        {locked
          ? !removed && <Button type="button" variant="secondary" className="min-h-11" disabled={pending} onClick={() => run(() => lockAccountAction({ accountId: a.id, locked: false }))}><LockOpen className="size-4" aria-hidden />Mở khóa</Button>
          : <Button type="button" variant="secondary" className="min-h-11" disabled={pending} onClick={() => setConfirm(true)}><Lock className="size-4" aria-hidden />Khóa tài khoản</Button>}
        {!locked && <Button type="button" variant="ghost" className="min-h-11" onClick={() => setRename(!rename)}>Đổi tên đăng nhập</Button>}
      </div>
      {removed && <p className="text-sm text-muted">Nhân viên đã bị xóa. Khôi phục hồ sơ để mở lại tài khoản.</p>}
      {confirm && !locked && (
        <div className="grid gap-2 rounded-xl bg-danger/10 p-3 text-sm">
          <p>Khóa tài khoản này? Người đó bị đăng xuất khỏi mọi thiết bị ngay.</p>
          <div className="flex gap-2"><Button type="button" variant="danger" className="min-h-11" disabled={pending} onClick={() => run(() => lockAccountAction({ accountId: a.id, locked: true }), () => setConfirm(false))}>Khóa</Button><Button type="button" variant="ghost" className="min-h-11" onClick={() => setConfirm(false)}>Không khóa</Button></div>
        </div>
      )}
      {rename && !locked && (
        <form className="flex flex-wrap items-end gap-2 text-sm" onSubmit={(e) => { e.preventDefault(); const username = String(new FormData(e.currentTarget).get("username")); run(() => renameAccountAction({ accountId: a.id, username }), () => setRename(false)); }}>
          <label className="grid flex-1 gap-1">Tên đăng nhập mới<input name="username" required defaultValue={a.username} maxLength={30} autoCapitalize="none" className={inputClass} /></label>
          <Button className="min-h-10" disabled={pending}>Lưu tên</Button>
        </form>
      )}
      <Result result={result} />
      <IssuedCodes codes={codes} />
    </div>
  );
}

/** Dùng trong hồ sơ nhân viên của bản đơn giản. */
export function CreateForEmployee({ employeeId }: { employeeId: string }) {
  const { pending, result, codes, issue } = useIssue();
  return (
    <div className="grid gap-3">
      {!codes.length && <Button type="button" className="min-h-12" disabled={pending} onClick={() => issue(() => createAccountsAction({ employeeIds: [employeeId], by: "phone" }), (d) => ({ codes: d.issued, note: d.failed[0]?.reason }))}><UserPlus className="size-4" aria-hidden />Tạo tài khoản bằng số điện thoại</Button>}
      <Result result={result} />
      <IssuedCodes codes={codes} />
    </div>
  );
}
