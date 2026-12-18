import { requireSimpleUser } from "@/app/don-gian/guard";
import { vnNow } from "@/domain/scheduling/time";
import { getTactics } from "@/server/services/scheduling/tactics";
import { DayView } from "@/components/simple/day-view";

export default async function SimpleToday() {
  const now = vnNow();
  return <DayView tactics={await getTactics(await requireSimpleUser(), now.date)} time={now.time} />;
}
