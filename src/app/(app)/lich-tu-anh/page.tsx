import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { History } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { aiConfigured } from "@/server/services/ai-schedule/reader";
import { listImports } from "@/server/services/ai-schedule/imports";
import { PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Uploader } from "@/components/ai-schedule/uploader";
import { ImportList } from "@/components/ai-schedule/import-list";

export const metadata: Metadata = { title: "Lịch từ ảnh" };

export default async function ScheduleFromPhotoPage() {
  const user = await requireUser();
  if (!can(user, "schedule.create")) notFound();
  const recent = (await listImports(user)).slice(0, 5);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Lịch từ ảnh"
        subtitle="Chụp lịch trong Notes hoặc giấy viết tay, AI đọc giúp. Bạn kiểm tra lại rồi mới tạo lịch nháp – không có gì được công bố tự động."
        actions={<ButtonLink href="/lich-tu-anh/lich-su" variant="secondary"><History className="size-4" aria-hidden />Lịch sử</ButtonLink>}
      />
      <Uploader configured={aiConfigured()} />
      {recent.length > 0 && (
        <section className="mt-8 grid gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">Gần đây</h2>
            <Link href="/lich-tu-anh/lich-su" className="text-sm font-semibold text-primary">Xem tất cả</Link>
          </div>
          <ImportList items={recent} />
        </section>
      )}
    </div>
  );
}
