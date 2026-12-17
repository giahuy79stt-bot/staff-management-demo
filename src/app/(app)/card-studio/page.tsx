import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getStudioData } from "@/server/services/cards";
import { PageHeader } from "@/components/ui/card";
import { CardStudio } from "@/components/cards/card-studio";

export const metadata: Metadata = { title: "Card Studio" };

export default async function CardStudioPage({ searchParams }: PageProps<"/card-studio">) {
  const user = await requireUser();
  // Nhân viên chỉ xem thẻ, không vào được xưởng tạo thẻ.
  if (!can(user, "card.edit")) notFound();
  const sp = await searchParams;
  const nv = typeof sp.nv === "string" ? sp.nv : undefined;
  const tab = sp.tab === "rank" || sp.tab === "manage" ? sp.tab : "design";
  const data = await getStudioData(user, nv);
  return (
    <>
      <PageHeader
        title="Card Studio"
        subtitle="Xưởng tạo thẻ nhân viên: cấu hình bên trái, xem trước trực tiếp bên phải. Hạng chỉ đổi qua đánh giá được duyệt."
      />
      <CardStudio data={data} initialTab={tab} />
    </>
  );
}
