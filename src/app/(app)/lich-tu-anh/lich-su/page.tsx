import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { listImports } from "@/server/services/ai-schedule/imports";
import { IMPORT_STATUS_LABEL, type ImportStatus } from "@/domain/ai-schedule/types";
import { plain } from "@/domain/ai-schedule/normalize";
import { PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { ImportList } from "@/components/ai-schedule/import-list";
import { oneParam } from "@/lib/search-params";
import { cn } from "@/lib/format";

export const metadata: Metadata = { title: "Lịch sử lịch từ ảnh" };
const PAGE_SIZE = 10;
const STATUSES = Object.keys(IMPORT_STATUS_LABEL) as ImportStatus[];

export default async function ImportHistoryPage({ searchParams }: PageProps<"/lich-tu-anh/lich-su">) {
  const user = await requireUser();
  if (!can(user, "schedule.create")) notFound();
  const q = await searchParams;
  const search = oneParam(q.q).slice(0, 80);
  const status = STATUSES.find((s) => s === oneParam(q.tt));
  const all = await listImports(user);
  const words = plain(search).split(" ").filter(Boolean);
  const found = all.filter((x) => (!status || x.status === status) && words.every((w) => plain(`${x.createdBy} ${x.confirmedBy} ${x.stores.join(" ")} ${x.dates}`).includes(w)));
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number(oneParam(q.trang)) || 1));
  const link = (p: number) => `?${new URLSearchParams({ ...(search ? { q: search } : {}), ...(status ? { tt: status } : {}), trang: String(p) })}`;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Lịch sử lịch từ ảnh" subtitle="Ảnh đã tải, kết quả AI, người duyệt và trạng thái lịch" actions={<ButtonLink href="/lich-tu-anh">Tải ảnh mới</ButtonLink>} />
      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]" role="search">
        <input name="q" defaultValue={search} placeholder="Tìm theo người tải, cửa hàng, ngày (vd 23/12)" aria-label="Tìm kiếm"
          className="min-h-12 rounded-xl border border-border bg-surface px-3 text-base outline-none focus:border-primary" />
        <select name="tt" defaultValue={status ?? ""} aria-label="Lọc theo trạng thái" className="min-h-12 rounded-xl border border-border bg-surface px-3 text-base">
          <option value="">Mọi trạng thái</option>
          {STATUSES.map((s) => <option key={s} value={s}>{IMPORT_STATUS_LABEL[s]}</option>)}
        </select>
        <button className="min-h-12 rounded-xl bg-primary px-5 font-semibold text-primary-fg">Lọc</button>
      </form>
      {found.length ? (
        <>
          <p className="mb-2 text-sm text-muted">{found.length} lần nhập</p>
          <ImportList items={found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)} />
          {pages > 1 && (
            <nav aria-label="Phân trang" className="mt-4 flex flex-wrap justify-center gap-2">
              {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
                <Link key={p} href={link(p)} aria-current={p === page ? "page" : undefined}
                  className={cn("grid min-h-11 min-w-11 place-items-center rounded-xl border border-border px-3 font-semibold", p === page ? "bg-primary text-primary-fg" : "bg-surface")}>{p}</Link>
              ))}
            </nav>
          )}
        </>
      ) : (
        <EmptyState title={all.length ? "Không có lần nhập nào khớp" : "Chưa có lần nhập nào"} description={all.length ? "Thử bỏ bớt điều kiện lọc." : "Chụp ảnh lịch để bắt đầu."} />
      )}
    </div>
  );
}
