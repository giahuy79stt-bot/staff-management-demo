import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { UserPlus } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { listEmployees } from "@/server/services/employees";
import { listRemoved } from "@/server/services/employee-removal";
import { RestoreEmployee } from "@/components/employees/remove-employee";
import { formatDate } from "@/lib/format";
import { repo } from "@/server/repositories";
import { Card, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { EmployeeTable } from "@/components/employees/employee-table";

export const metadata: Metadata = { title: "Nhân viên" };

export default async function EmployeesPage() {
  const user = await requireUser();
  if (!can(user, "employee.viewStore")) notFound();
  const [employees, stores, positions, removed] = await Promise.all([listEmployees(user), repo.stores.list(), repo.positions.list(), can(user, "employee.remove") ? listRemoved(user) : []]);
  return (
    <>
      <PageHeader
        title="Nhân viên"
        subtitle={`${employees.length} hồ sơ ${user.role === "OWNER" ? "trên tất cả cửa hàng" : "thuộc cửa hàng được giao"}`}
        actions={can(user, "employee.create") && <><ButtonLink href="/nhan-vien/nhap-excel" variant="secondary">Nhập từ Excel</ButtonLink><ButtonLink href="/nhan-vien/moi"><UserPlus className="size-4" aria-hidden />Thêm nhân viên</ButtonLink></>}
      />
      <EmployeeTable
        employees={employees.map((e) => ({ id: e.id, code: e.code, fullName: e.fullName, avatarDataUrl: e.avatarDataUrl, phone: e.phone, jobTitle: e.jobTitle, primaryStoreId: e.primaryStoreId, crossStoreIds: e.crossStoreIds, positionIds: e.positionIds, contractType: e.contractType, startDate: e.startDate, status: e.status }))}
        stores={stores.map((s) => ({ id: s.id, name: s.name, color: s.color }))}
        positions={positions.map((p) => ({ id: p.id, name: p.name }))}
      />
      {removed.length > 0 && (
        <Card className="mt-6 p-5">
          <details>
            <summary className="cursor-pointer font-semibold">Nhân viên đã xóa ({removed.length})</summary>
            <ul className="mt-3 divide-y divide-border">
              {removed.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1"><Link href={`/nhan-vien/${r.id}`} className="font-medium hover:text-primary">{r.name}</Link><span className="block text-xs text-muted">{r.code}, {r.jobTitle}, xóa ngày {formatDate(r.at.slice(0, 10))}</span></span>
                  <RestoreEmployee id={r.id} />
                </li>
              ))}
            </ul>
          </details>
        </Card>
      )}
    </>
  );
}
