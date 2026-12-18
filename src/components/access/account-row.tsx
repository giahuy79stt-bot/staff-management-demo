"use client";
import { useActionState, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ROLE_LABEL } from "@/domain/labels";
import { updateAccountAction } from "@/server/actions/access";
import type { Role, UserAccount } from "@/domain/types";

export function AccountRow({ account, stores, isSelf }: { account: UserAccount; stores: { id: string; name: string }[]; isSelf: boolean }) {
  const [state, action, pending] = useActionState(updateAccountAction, { ok: false });
  const [role, setRole] = useState<Role>(account.role);
  return (
    <form action={action} className="flex flex-wrap items-center gap-4 px-5 py-4">
      <input type="hidden" name="userId" value={account.id} />
      <div className="flex min-w-56 flex-1 items-center gap-3">
        <Avatar name={account.displayName} size={36} />
        <div>
          <p className="font-medium">{account.displayName}{isSelf && <span className="ml-1 text-xs text-muted">(bạn)</span>}</p>
          <p className="text-xs text-muted">{account.username}</p>
          {state.message && <p className={`text-xs ${state.ok ? "text-xp" : "text-danger"}`} role="status">{state.message}</p>}
        </div>
      </div>
      <select name="role" value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={isSelf} aria-label="Vai trò" className="rounded-xl border border-border bg-surface px-3 py-2 text-sm">
        {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
      </select>
      {isSelf && <input type="hidden" name="role" value={role} />}
      <fieldset className="flex flex-wrap gap-3" disabled={role !== "MANAGER"} aria-label="Cửa hàng được giao">
        {stores.map((s) => (
          <label key={s.id} className="flex items-center gap-1.5 text-sm has-[:disabled]:opacity-40">
            <input type="checkbox" name="storeIds" value={s.id} defaultChecked={account.storeIds.includes(s.id)} className="size-4 accent-[var(--primary)]" />
            {s.name}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-1.5 text-sm has-[:disabled]:opacity-40" title="Cho phép quản lý tự duyệt thay đổi hạng D/C/B/A/S trong cửa hàng được giao">
        <input type="checkbox" name="canApproveRanks" defaultChecked={!!account.canApproveRanks} disabled={role !== "MANAGER"} className="size-4 accent-[var(--primary)]" />
        Duyệt hạng
      </label>
      {role === "OWNER" && (
        <label className="flex items-center gap-1.5 text-sm" title="Mở thẳng giao diện chữ to, ít nút, dành cho điện thoại. Quyền không thay đổi.">
          <input type="checkbox" name="simpleMode" defaultChecked={!!account.simpleMode} className="size-4 accent-[var(--primary)]" />
          Giao diện đơn giản
        </label>
      )}
      <label className="flex items-center gap-1.5 text-sm">
        <input type="checkbox" name="active" defaultChecked={account.active} disabled={isSelf} className="size-4 accent-[var(--primary)]" />
        Hoạt động
      </label>
      {isSelf && <input type="hidden" name="active" value="on" />}
      <Button variant="secondary" disabled={pending}>{pending ? "Đang lưu…" : "Lưu"}</Button>
    </form>
  );
}
