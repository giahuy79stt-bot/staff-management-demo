import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UserPlus } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { listEmployees } from "@/server/services/employees";
import { repo } from "@/server/repositories";
import { PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { EmployeeTable } from "@/components/employees/employee-table";

export const metadata: Metadata = { title: "Nhân viên" };

export default async function EmployeesPage() {
  const user = await requireUser();
  if (!can(user, "employee.viewStore")) notFound();
  const [employees, stores, positions] = await Promise.all([listEmployees(user), repo.stores.list(), repo.positions.list()]);
  return (
    <>
      <PageHeader
        title="Nhân viên"
        subtitle={`${employees.length} hồ sơ ${user.role === "OWNER" ? "trên tất cả cửa hàng" : "thuộc cửa hàng được giao"}`}
        actions={can(user, "employee.create") && <ButtonLink href="/nhan-vien/moi"><UserPlus className="size-4" aria-hidden />Thêm nhân viên</ButtonLink>}
      />
      <EmployeeTable
        employees={employees.map((e) => ({ id: e.id, code: e.code, fullName: e.fullName, avatarDataUrl: e.avatarDataUrl, phone: e.phone, jobTitle: e.jobTitle, primaryStoreId: e.primaryStoreId, crossStoreIds: e.crossStoreIds, positionIds: e.positionIds, contractType: e.contractType, startDate: e.startDate, status: e.status }))}
        stores={stores.map((s) => ({ id: s.id, name: s.name, color: s.color }))}
        positions={positions.map((p) => ({ id: p.id, name: p.name }))}
      />
    </>
  );
}
