import { Skeleton } from "@/components/ui/states";

export default function Loading() {
  return (
    <div className="grid gap-5" aria-busy="true" aria-label="Đang tải thẻ nhân viên">
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-16" />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] justify-items-center gap-6">
        {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-[300px] w-[200px] rounded-3xl" />)}
      </div>
    </div>
  );
}
