import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { getMyChibi } from "@/server/services/people";
import { PageHeader } from "@/components/ui/card";
import { ChibiEditor } from "@/components/chibi/chibi-editor";

export const metadata: Metadata = { title: "Chibi của tôi" };

export default async function MyChibiPage() {
  const me = await getMyChibi(await requireUser());
  if (!me) notFound();
  return (
    <>
      <PageHeader title="Chibi của tôi" subtitle="Một Chibi dùng chung ở mọi cửa hàng. Không ảnh hưởng tới hạng, lương hay xếp ca." />
      <ChibiEditor name={me.name} level={me.level} initial={me.config} allowed={me.allowed} />
    </>
  );
}
