"use client";
import { useState } from "react";
import Link from "next/link";
import { Phone, UserPlus } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { inputClass, Toast, useAction } from "@/components/scheduling/ui";
import { cn, formatDate } from "@/lib/format";
import { restoreEmployeeAction } from "@/server/actions/people";

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
const PAGE = 20;

export function PeopleList({ people, removed }: { people: { id: string; name: string; phone: string; jobTitle: string; store: string }[]; removed: { id: string; name: string; at: string }[] }) {
  const act = useAction();
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const list = people.filter((p) => plain(p.name).includes(plain(q.trim())) || (/\d{3}/.test(q) && p.phone.includes(q.trim())));
  return (
    <>
      <h1 className="font-display text-3xl font-bold">Nhân viên</h1>
      <ButtonLink href="/don-gian/nhan-vien/moi" className="min-h-14 text-lg!"><UserPlus className="size-6" aria-hidden />Thêm nhân viên mới</ButtonLink>
      <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} aria-label="Tìm tên hoặc số điện thoại" placeholder="Tìm tên hoặc số điện thoại" className={cn(inputClass, "min-h-14 text-lg!")} />
      {list.length === 0 && <p className="text-muted">Không tìm thấy ai.</p>}
      <ul className="grid gap-3">
        {list.slice(0, shown).map((p) => (
          <li key={p.id} className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3">
            <Link href={`/don-gian/nhan-vien/${p.id}`} className="min-w-0 flex-1 py-1"><b className="block leading-tight">{p.name}</b><span className="block text-base text-muted">{p.store}, {p.jobTitle}</span><span className="text-base font-semibold text-primary">Sửa hoặc xóa</span></Link>
            <a href={`tel:${p.phone}`} aria-label={`Gọi ${p.name}`} className="grid size-14 shrink-0 place-items-center rounded-full bg-xp text-black"><Phone className="size-6" aria-hidden /></a>
          </li>
        ))}
      </ul>
      {list.length > shown && <Button variant="secondary" className="min-h-14 text-lg!" onClick={() => setShown(shown + PAGE)}>Xem thêm</Button>}
      {removed.length > 0 && (
        <details>
          <summary className="cursor-pointer py-3 text-muted">Nhân viên đã xóa ({removed.length})</summary>
          <ul className="grid gap-3">
            {removed.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-2xl border border-border p-3"><span className="min-w-0 flex-1"><b className="block">{p.name}</b><span className="text-base text-muted">Xóa ngày {formatDate(p.at.slice(0, 10))}</span></span><Button variant="secondary" className="min-h-12 text-base!" disabled={act.pending} onClick={() => act.run(() => restoreEmployeeAction({ id: p.id }))}>Khôi phục</Button></li>
            ))}
          </ul>
        </details>
      )}
      <Toast result={act.result} onClose={act.clear} />
    </>
  );
}
