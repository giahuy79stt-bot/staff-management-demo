import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { listSalaries } from "@/server/services/salary";
import { repo } from "@/server/repositories";
import { PageHeader } from "@/components/ui/card";
import { SalaryTable } from "@/components/employees/salary-table";

export const metadata: Metadata = { title: "Mức lương" };

export default async function SalaryPage() {
  const user = await requireUser();
  if (!can(user, "employee.viewSalary")) notFound();
  const [rows, stores] = await Promise.all([listSalaries(user), repo.stores.list()]);
  return (
    <>
      <PageHeader
        title="Mức lương"
        subtitle={`Mức lương hợp đồng của nhân viên ở cả ${stores.length} cửa hàng. Mỗi lần mở trang này đều được ghi nhật ký.${can(user, "employee.editSalary") ? "" : " Chỉ chủ doanh nghiệp sửa được mức lương."}`}
      />
      <SalaryTable rows={rows} stores={stores.map((s) => ({ id: s.id, name: s.name, color: s.color }))} />
    </>
  );
}
