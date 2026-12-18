import type { Metadata } from "next";
import { requireSimpleUser } from "@/app/don-gian/guard";
import { getApprovals } from "@/server/services/scheduling/simple";
import { ApprovalList } from "@/components/simple/approvals";

export const metadata: Metadata = { title: "Cần duyệt" };

export default async function SimpleApprovals() {
  return <ApprovalList data={await getApprovals(await requireSimpleUser())} />;
}
