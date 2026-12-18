"use client";
import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/states";
import { inputClass, NETWORK_ERROR, Result } from "@/components/scheduling/ui";
import { IssuedCodes } from "@/components/accounts/codes";
import { useIssue } from "@/components/accounts/account-controls";
import { importEmployeesAction, readImportAction } from "@/server/actions/accounts";

type Rows = NonNullable<Awaited<ReturnType<typeof readImportAction>>["data"]>;

export function ImportEmployees() {
  const { pending, result, codes, issue, clear } = useIssue();
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<Rows | null>(null);
  const [problem, setProblem] = useState("");
  const [reading, setReading] = useState(false);
  const [accounts, setAccounts] = useState<"code" | "phone" | "none">("code");
  const [done, setDone] = useState(0);
  const form = (f: File) => { const d = new FormData(); d.set("file", f); d.set("accounts", accounts); return d; };
  const choose = async (f: File | undefined) => {
    clear(); setRows(null); setProblem(""); setFile(f ?? null);
    if (!f) return;
    setReading(true);
    const r = await readImportAction(form(f)).catch(() => ({ ok: false, message: NETWORK_ERROR, data: undefined }));
    setReading(false);
    if (r.ok) setRows(r.data!); else setProblem(r.message);
  };
  const good = rows?.filter((r) => r.ok).length ?? 0;
  if (done) {
    return (
      <div className="grid max-w-2xl gap-4">
        <Notice tone="success">Đã nhập {done} nhân viên{codes.length ? ` và tạo ${codes.length} tài khoản` : ""}.</Notice>
        <Result result={result} />
        <IssuedCodes codes={codes} />
        <ButtonLink href="/nhan-vien" variant="secondary" className="min-h-11 justify-self-start">Xem danh sách nhân viên</ButtonLink>
      </div>
    );
  }
  return (
    <div className="grid gap-5">
      <Card className="grid gap-4 p-5 text-sm">
        <div className="grid gap-2"><b>1. Tải file mẫu và điền</b><p className="text-muted">Mỗi dòng một người. Trang tính thứ hai có hướng dẫn. Không ghi mật khẩu hay mức lương vào file.</p><a href="/mau-nhap-nhan-vien.xlsx" download className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-xl border border-border px-4 font-semibold hover:bg-surface-2"><Download className="size-4" aria-hidden />Tải file mẫu</a></div>
        <div className="grid gap-2"><b>2. Chọn file đã điền</b><label className="flex min-h-11 cursor-pointer items-center gap-2 justify-self-start rounded-xl border border-border px-4 font-semibold focus-within:outline-2 focus-within:outline-primary hover:bg-surface-2"><Upload className="size-4" aria-hidden />{file?.name ?? "Chọn file Excel"}<input type="file" accept=".xlsx" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} onClick={(e) => { e.currentTarget.value = ""; }} /></label></div>
        {reading && <p role="status" className="text-muted">Đang đọc file…</p>}
        {problem && <Notice tone="error">{problem}</Notice>}
      </Card>
      {rows && (
        <Card>
          <p className="border-b border-border p-4 text-sm"><b>3. Kiểm tra.</b> {good} dòng nhập được{good < rows.length && <span className="text-danger">, {rows.length - good} dòng có lỗi sẽ bị bỏ qua</span>}.</p>
          <ul className="max-h-[28rem] divide-y divide-border overflow-y-auto text-sm">
            {rows.map((r) => <li key={r.row} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3"><span><b>{r.name || "(chưa có tên)"}</b> <span className="text-muted">dòng {r.row}{r.phone && `, ${r.phone}`}{r.storeName && `, ${r.storeName}`}</span>{r.errors.map((e) => <span key={e} className="block text-danger">{e}</span>)}</span><Badge tone={r.ok ? "xp" : "danger"}>{r.ok ? "Hợp lệ" : "Có lỗi"}</Badge></li>)}
          </ul>
          <div className="grid gap-3 border-t border-border p-4 text-sm">
            <label className="grid max-w-sm gap-1">Tài khoản đăng nhập<select value={accounts} onChange={(e) => setAccounts(e.target.value as typeof accounts)} className={inputClass}><option value="code">Tạo luôn, tên đăng nhập là mã nhân viên</option><option value="phone">Tạo luôn, tên đăng nhập là số điện thoại</option><option value="none">Chưa tạo tài khoản</option></select></label>
            <Result result={result} />
            <Button className="min-h-11 justify-self-start" disabled={pending || !good} onClick={() => issue(() => importEmployeesAction(form(file!)), (d) => { setDone(d.count); return { codes: d.issued, note: d.failed.length ? `Chưa tạo được tài khoản cho: ${d.failed.map((f) => `${f.name} (${f.reason})`).join("; ")}` : undefined }; })}>{pending ? "Đang nhập…" : `Nhập ${good} nhân viên`}</Button>
          </div>
        </Card>
      )}
    </div>
  );
}
