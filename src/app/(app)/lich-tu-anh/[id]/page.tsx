import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can, PermissionError } from "@/domain/permissions";
import { getImport } from "@/server/services/ai-schedule/imports";
import { SchedulingError } from "@/server/services/scheduling/core";
import { PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/states";
import { Review } from "@/components/ai-schedule/review";

export const metadata: Metadata = { title: "Kiểm tra lịch" };

export default async function ImportDetailPage({ params }: PageProps<"/lich-tu-anh/[id]">) {
  const user = await requireUser();
  if (!can(user, "schedule.create")) notFound();
  let view;
  try {
    view = await getImport(user, (await params).id);
  } catch (e) {
    if (e instanceof SchedulingError || e instanceof PermissionError) {
      return <ErrorState title="Không mở được" description={e.message} action={<ButtonLink href="/lich-tu-anh/lich-su" variant="secondary">Về lịch sử</ButtonLink>} />;
    }
    throw e;
  }
  const imp = view.import;
  const back = <ButtonLink href="/lich-tu-anh/lich-su" variant="ghost"><ArrowLeft className="size-4" aria-hidden />Lịch sử</ButtonLink>;

  if (imp.status === "ANALYZING" || imp.status === "FAILED") {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Lịch từ ảnh" actions={back} />
        <ErrorState
          title={imp.status === "FAILED" ? "AI chưa đọc được ảnh" : "AI chưa đọc xong"}
          description={imp.error ?? "Lần đọc ảnh này bị gián đoạn. Hãy tải ảnh lên lại."}
          action={<ButtonLink href="/lich-tu-anh">Tải ảnh lại</ButtonLink>}
        />
      </div>
    );
  }
  return (
    <>
      <PageHeader title={imp.source === "manual" ? "Nhập lịch" : "Kiểm tra lịch"} subtitle={imp.source === "manual" ? "Nhìn ảnh bên cạnh, thêm người và giờ làm, rồi tạo lịch nháp." : imp.source === "text" ? "Đối chiếu với chữ đã dán, sửa nếu cần, rồi tạo lịch nháp." : "Đối chiếu từng dòng với ảnh gốc, sửa nếu cần, rồi tạo lịch nháp."} actions={back} />
      {/* Đổi key để nạp lại bản nháp mới nhất sau khi lưu hoặc tạo lịch. */}
      <Review key={`${imp.status}-${imp.revision}`} view={view} />
    </>
  );
}
