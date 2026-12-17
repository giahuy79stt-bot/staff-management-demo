import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { canEdit, getEmployee } from "@/server/services/employees";
import { updateEmployeeAction } from "@/server/actions/employees";
import { PageHeader } from "@/components/ui/card";
import { EmployeeForm } from "@/components/employees/employee-form";
import { getFormOptions } from "../../form-options";

export const metadata: Metadata = { title: "Sửa hồ sơ" };

export default async function EditEmployeePage({ params }: PageProps<"/nhan-vien/[id]/sua">) {
  const { id } = await params;
  const user = await requireUser();
  const employee = await getEmployee(user, id);
  if (!employee || !(await canEdit(user, id))) notFound();
  const o = await getFormOptions(user);
  return (
    <>
      <PageHeader title={`Sửa hồ sơ ${employee.code}`} subtitle={employee.fullName} />
      <EmployeeForm
        action={updateEmployeeAction.bind(null, id)}
        employee={employee}
        stores={o.primaryStores}
        crossStores={o.crossStores}
        positions={o.positions}
        managers={o.managers}
        canSetSalary={can(user, "employee.viewSalary")}
        canNotes={can(user, "employee.viewInternalNotes")}
        cancelHref={`/nhan-vien/${id}`}
      />
    </>
  );
}
