import { redirect, notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";

export default async function MyProfile() {
  const user = await requireUser();
  if (!user.employeeId) notFound();
  redirect(`/nhan-vien/${user.employeeId}`);
}
