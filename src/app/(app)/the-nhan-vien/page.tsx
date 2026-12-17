import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Wand2 } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { listCards } from "@/server/services/cards";
import { PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { CardGallery } from "@/components/cards/card-gallery";

export const metadata: Metadata = { title: "Employee Cards" };

export default async function EmployeeCardsPage() {
  const user = await requireUser();
  if (!can(user, "card.view")) notFound();
  const data = await listCards(user);
  return (
    <>
      <PageHeader
        title="Employee Cards"
        subtitle="Bộ sưu tập thẻ nhân viên. Hạng D/C/B/A/S do chủ hoặc quản lý đánh giá – XP không tự nâng hạng."
        actions={can(user, "card.edit") && <ButtonLink href="/card-studio"><Wand2 className="size-4" aria-hidden />Card Studio</ButtonLink>}
      />
      <CardGallery {...data} myEmployeeId={user.employeeId} />
    </>
  );
}
