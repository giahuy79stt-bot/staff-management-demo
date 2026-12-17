"use client";
import { ErrorState } from "@/components/ui/states";
import { Button } from "@/components/ui/button";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorState
      description="Trang này chưa tải được. Anh/chị thử lại, nếu vẫn lỗi hãy báo cho bộ phận kỹ thuật."
      action={<Button onClick={reset} className="mt-2">Thử lại</Button>}
    />
  );
}
