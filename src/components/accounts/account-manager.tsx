"use client";
import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, UserPlus, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { Drawer, inputClass, Result } from "@/components/scheduling/ui";
import { ACCOUNT_STATUS, type AccountStatus } from "@/domain/accounts";
import { ROLE_LABEL } from "@/domain/labels";
import type { Role } from "@/domain/types";
import { createAccountAction, createAccountsAction } from "@/server/actions/accounts";
import type { ManagedAccounts } from "@/server/services/accounts";
import { AccountControls, useIssue } from "./account-controls";
import { IssuedCodes } from "./codes";

const PAGE = 12;
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
const when = (iso: string) => (iso ? new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" }) : "Chưa đăng nhập");
type Account = ManagedAccounts["accounts"][number];

export function AccountManager({ data, isOwner }: { data: ManagedAccounts; isOwner: boolean }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<AccountStatus | "WAITING" | "">("");
  const [role, setRole] = useState<Role | "">("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState("");
  const [form, setForm] = useState<"one" | "many" | null>(null);
  const change = (f: () => void) => { f(); setPage(1); };
  const list = data.accounts.filter((a) => fold(`${a.name} ${a.username} ${a.code} ${a.phone}`).includes(fold(q.trim())) && (!role || a.role === role) && (!status || (status === "WAITING" ? a.waiting : a.status === status)));
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const at = Math.min(page, pages);
  const open = data.accounts.find((a) => a.id === openId);
  const waiting = data.accounts.filter((a) => a.waiting).length;
  return (
    <div className="grid gap-5">
      {waiting > 0 && <button type="button" onClick={() => change(() => setStatus("WAITING"))} className="rounded-xl bg-warning/10 p-4 text-left text-sm"><b>{waiting} người đang chờ mã đặt lại mật khẩu.</b> Bấm để xem.</button>}
      <div className="flex flex-wrap gap-2">
        <Button className="min-h-11" onClick={() => setForm("one")}><UserPlus className="size-4" aria-hidden />Tạo tài khoản</Button>
        {data.without.length > 0 && <Button variant="secondary" className="min-h-11" onClick={() => setForm("many")}><Users className="size-4" aria-hidden />Tạo cho {data.without.length} nhân viên chưa có</Button>}
      </div>
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-border p-4">
          <input type="search" value={q} onChange={(e) => change(() => setQ(e.target.value))} placeholder="Tìm tên, mã, số điện thoại" aria-label="Tìm tài khoản" className={`${inputClass} sm:w-64`} />
          <select value={status} onChange={(e) => change(() => setStatus(e.target.value as typeof status))} aria-label="Trạng thái" className={`${inputClass} sm:w-48`}><option value="">Mọi trạng thái</option>{(Object.keys(ACCOUNT_STATUS) as AccountStatus[]).map((s) => <option key={s} value={s}>{ACCOUNT_STATUS[s].label}</option>)}<option value="WAITING">Quên mật khẩu</option></select>
          {isOwner && <select value={role} onChange={(e) => change(() => setRole(e.target.value as Role | ""))} aria-label="Vai trò" className={`${inputClass} sm:w-48`}><option value="">Mọi vai trò</option>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>}
        </div>
        {!list.length ? <EmptyState title="Không có tài khoản nào khớp" /> : (
          <ul className="divide-y divide-border">
            {list.slice((at - 1) * PAGE, at * PAGE).map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => setOpenId(a.id)} className="grid w-full gap-x-4 gap-y-1 px-4 py-3 text-left text-sm hover:bg-surface-2/60 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-center">
                  <span><b className="block">{a.name}{a.isMe && " (bạn)"}</b><span className="text-xs text-muted">{a.username}{a.code && `, ${a.code}`}</span></span>
                  <span>{ROLE_LABEL[a.role]}<span className="block text-xs text-muted">{a.stores.join(", ") || "Mọi cửa hàng"}</span></span>
                  <span className="text-xs text-muted">{when(a.lastLoginAt)}</span>
                  <StatusBadges a={a} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm text-muted">
          <span>{list.length} tài khoản</span>
          {pages > 1 && <span className="flex items-center gap-2"><button type="button" className="rounded-lg border border-border p-2 disabled:opacity-40" disabled={at <= 1} onClick={() => setPage(at - 1)} aria-label="Trang trước"><ChevronLeft className="size-4" /></button>{at}/{pages}<button type="button" className="rounded-lg border border-border p-2 disabled:opacity-40" disabled={at >= pages} onClick={() => setPage(at + 1)} aria-label="Trang sau"><ChevronRight className="size-4" /></button></span>}
        </div>
      </Card>

      {open && (
        <Drawer title={open.name} subtitle={`${ROLE_LABEL[open.role]}, ${open.username}`} onClose={() => setOpenId("")}>
          <StatusBadges a={open} />
          <p className="text-sm text-muted">Đăng nhập gần nhất: {when(open.lastLoginAt)}</p>
          {open.isMe ? <p className="text-sm">Đây là tài khoản của bạn. <Link href="/tai-khoan-cua-toi" className="font-medium text-primary underline">Đổi mật khẩu</Link></p> : <AccountControls key={open.id} account={open} removed={open.removed} />}
          {open.employeeId && <Link href={`/nhan-vien/${open.employeeId}`} className="text-sm font-medium text-primary underline">Mở hồ sơ nhân viên</Link>}
          {isOwner && !open.isMe && <Link href="/phan-quyen" className="text-sm font-medium text-primary underline">Đổi vai trò, cửa hàng</Link>}
        </Drawer>
      )}
      {form === "one" && <Drawer title="Tạo tài khoản" onClose={() => setForm(null)}><CreateOne data={data} isOwner={isOwner} /></Drawer>}
      {form === "many" && <Drawer title="Tạo nhiều tài khoản" subtitle="Cho nhân viên chưa có tài khoản" onClose={() => setForm(null)}><CreateMany people={data.without} /></Drawer>}
    </div>
  );
}

const StatusBadges = ({ a }: { a: Account }) => <span className="flex flex-wrap gap-1"><Badge tone={ACCOUNT_STATUS[a.status].tone}>{ACCOUNT_STATUS[a.status].label}</Badge>{a.waiting && <Badge tone="warning">Quên mật khẩu</Badge>}</span>;

function CreateOne({ data, isOwner }: { data: ManagedAccounts; isOwner: boolean }) {
  const { pending, result, codes, issue } = useIssue();
  const [people] = useState(data.without);
  const [employeeId, setEmployeeId] = useState("");
  const [role, setRole] = useState<Role>("EMPLOYEE");
  const [username, setUsername] = useState("");
  const person = people.find((p) => p.id === employeeId);
  if (codes.length) return <IssuedCodes codes={codes} />;
  return (
    <form
      className="grid gap-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        issue(() => createAccountAction({ employeeId: employeeId || undefined, displayName: String(f.get("displayName") ?? ""), username, role, storeIds: f.getAll("storeIds").map(String) }), (c) => ({ codes: [c] }));
      }}
    >
      {isOwner && <label className="grid gap-1">Vai trò<select value={role} onChange={(e) => setRole(e.target.value as Role)} className={inputClass}>{(["EMPLOYEE", "MANAGER", "OWNER"] as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></label>}
      <label className="grid gap-1">Nhân viên
        <select value={employeeId} required={role !== "OWNER"} onChange={(e) => { setEmployeeId(e.target.value); setUsername(people.find((p) => p.id === e.target.value)?.code.toLowerCase() ?? ""); }} className={inputClass}>
          <option value="">{role === "OWNER" ? "Không gắn hồ sơ nhân viên" : "Chọn nhân viên"}</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.code}, {p.storeName})</option>)}
        </select>
      </label>
      {!people.length && role !== "OWNER" && <p className="text-muted">Mọi nhân viên đều đã có tài khoản. Hãy thêm hồ sơ nhân viên trước.</p>}
      {role === "OWNER" && !employeeId && <label className="grid gap-1">Tên hiển thị<input name="displayName" required minLength={2} maxLength={80} className={inputClass} /></label>}
      {role === "MANAGER" && <fieldset className="grid gap-2"><legend className="mb-1">Cửa hàng được giao</legend>{data.stores.map((s) => <label key={s.id} className="flex min-h-9 items-center gap-2"><input type="checkbox" name="storeIds" value={s.id} className="size-4 accent-[var(--primary)]" />{s.name}</label>)}</fieldset>}
      <label className="grid gap-1">Tên đăng nhập<input value={username} onChange={(e) => setUsername(e.target.value)} required maxLength={30} autoCapitalize="none" className={inputClass} /></label>
      {person && <div className="flex flex-wrap gap-2"><Button type="button" variant="secondary" onClick={() => setUsername(person.code.toLowerCase())}>Dùng mã nhân viên</Button><Button type="button" variant="secondary" onClick={() => setUsername(person.phone)}>Dùng số điện thoại</Button></div>}
      {role === "OWNER" && <p className="rounded-xl bg-warning/10 p-3">Người này sẽ có toàn quyền, kể cả lương và phân quyền.</p>}
      <Result result={result} />
      <Button className="min-h-11" disabled={pending}>{pending ? "Đang tạo…" : "Tạo và lấy mã kích hoạt"}</Button>
    </form>
  );
}

function CreateMany({ people: initial }: { people: ManagedAccounts["without"] }) {
  const { pending, result, codes, issue } = useIssue();
  const [people] = useState(initial);
  const [picked, setPicked] = useState(() => people.map((p) => p.id));
  const [by, setBy] = useState<"code" | "phone">("code");
  return (
    <div className="grid gap-4 text-sm">
      {!codes.length && (
        <>
          <label className="grid gap-1">Tên đăng nhập là<select value={by} onChange={(e) => setBy(e.target.value as "code" | "phone")} className={inputClass}><option value="code">Mã nhân viên</option><option value="phone">Số điện thoại</option></select></label>
          <ul className="grid max-h-[50vh] gap-1 overflow-y-auto">
            {people.map((p) => <li key={p.id}><label className="flex min-h-11 items-center gap-3 rounded-lg border border-border px-3"><input type="checkbox" checked={picked.includes(p.id)} onChange={() => setPicked(picked.includes(p.id) ? picked.filter((x) => x !== p.id) : [...picked, p.id])} className="size-4 accent-[var(--primary)]" /><span className="flex-1">{p.name}</span><span className="text-xs text-muted">{by === "code" ? p.code.toLowerCase() : p.phone}</span></label></li>)}
          </ul>
          <Button className="min-h-11" disabled={pending || !picked.length} onClick={() => issue(() => createAccountsAction({ employeeIds: picked, by }), (d) => ({ codes: d.issued, note: d.failed.length ? `Chưa tạo được: ${d.failed.map((f) => `${f.name} (${f.reason})`).join("; ")}` : undefined }))}>{pending ? "Đang tạo…" : `Tạo ${picked.length} tài khoản`}</Button>
        </>
      )}
      <Result result={result} />
      <IssuedCodes codes={codes} />
    </div>
  );
}
