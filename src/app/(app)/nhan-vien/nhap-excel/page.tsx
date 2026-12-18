import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { PageHeader } from "@/components/ui/card";
import { ImportEmployees } from "@/components/employees/import-employees";

export const metadata: Metadata = { title: "Nhập từ Excel" };

export default async function ImportPage() {
  const user = await requireUser();
  if (!can(user, "employee.create")) notFound();
  return (
    <>
      <PageHeader title="Nhập nhân viên từ Excel" subtitle="Thêm nhiều người một lần và tạo tài khoản cho họ" />
      <ImportEmployees />
    </>
  );
}
