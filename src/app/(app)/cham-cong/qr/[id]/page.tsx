import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can, storeScope } from "@/domain/permissions";
import { repo } from "@/server/repositories";
import { activeSession } from "@/server/services/attendance/qr";
import { QrScreen } from "@/components/attendance/qr-screen";

export const metadata: Metadata = { title: "Màn hình QR" };

export default async function QrPage({ params }: PageProps<"/cham-cong/qr/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  const scope = storeScope(user);
  const store = await repo.stores.get(id);
  if (!store || !can(user, "attendance.manage") || (scope && !scope.includes(id))) notFound();
  return <QrScreen storeId={store.id} storeName={store.name} color={store.color} sessionId={(await activeSession(user, id))?.id ?? null} />;
}
