import type { Metadata } from "next";
import { requireSimpleUser } from "@/app/don-gian/guard";
import { listRemoved } from "@/server/services/employee-removal";
import { listEmployees } from "@/server/services/employees";
import { repo } from "@/server/repositories";
import Link from "next/link";
import { listManagedAccounts } from "@/server/services/accounts";
import { PeopleList } from "@/components/simple/people-list";

export const metadata: Metadata = { title: "Nhân viên" };

export default async function SimplePeople() {
  const user = await requireSimpleUser();
  const [list, stores, removed, { accounts }] = await Promise.all([listEmployees(user), repo.stores.list(), listRemoved(user), listManagedAccounts(user)]);
  const waiting = accounts.filter((a) => a.waiting && a.employeeId);
  const name = Object.fromEntries(stores.map((s) => [s.id, s.name]));
  return (
    <>
      {waiting.map((a) => <Link key={a.id} href={`/don-gian/nhan-vien/${a.employeeId}`} className="rounded-2xl bg-warning/10 p-4"><b>{a.name}</b> quên mật khẩu. <span className="underline">Bấm để cấp mã</span></Link>)}
      <PeopleList people={list.filter((e) => e.status !== "RESIGNED").map((e) => ({ id: e.id, name: e.fullName, phone: e.phone, jobTitle: e.jobTitle, store: name[e.primaryStoreId] }))} removed={removed} />
    </>
  );
}
