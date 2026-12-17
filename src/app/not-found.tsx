import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <p className="font-display text-6xl font-bold text-primary">404</p>
        <p className="mt-2 font-semibold">Không tìm thấy trang hoặc bạn không có quyền xem.</p>
        <ButtonLink href="/" className="mt-4">Về trang chủ</ButtonLink>
      </div>
    </div>
  );
}
