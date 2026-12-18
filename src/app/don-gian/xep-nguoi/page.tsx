import type { Metadata } from "next";
import { requireSimpleUser } from "@/app/don-gian/guard";
import { addDays, vnNow } from "@/domain/scheduling/time";
import { getTactics } from "@/server/services/scheduling/tactics";
import { DayView } from "@/components/simple/day-view";
import { dateParam } from "@/lib/search-params";

export const metadata: Metadata = { title: "Xếp người" };

export default async function SimpleAssign({ searchParams }: PageProps<"/don-gian/xep-nguoi">) {
  const now = vnNow();
  const days = Array.from({ length: 14 }, (_, i) => addDays(now.date, i));
  const date = dateParam((await searchParams).ngay, addDays(now.date, 1));
  return <DayView key={date} tactics={await getTactics(await requireSimpleUser(), date)} time={now.time} days={days} />;
}
