import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { createEmployeeAction } from "@/server/actions/employees";
import { PageHeader } from "@/components/ui/card";
import { EmployeeForm } from "@/components/employees/employee-form";
import { getFormOptions } from "../form-options";

export const metadata: Metadata = { title: "Thêm nhân viên" };

export default async function NewEmployeePage() {
  const user = await requireUser();
  if (!can(user, "employee.create")) notFound();
  const o = await getFormOptions(user);
  return (
    <>
      <PageHeader title="Thêm nhân viên" subtitle="Mã nhân viên được tạo tự động sau khi lưu" />
      <EmployeeForm
        action={createEmployeeAction}
        stores={o.primaryStores}
        crossStores={o.crossStores}
        positions={o.positions}
        managers={o.managers}
        canSetSalary={can(user, "employee.editSalary")}
        canNotes={can(user, "employee.viewInternalNotes")}
        cancelHref="/nhan-vien"
      />
    </>
  );
}
