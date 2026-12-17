import { cn, initials } from "@/lib/format";

const palette = ["#8B6CFF", "#3DDBA4", "#FF8A3D", "#FF5FA2", "#3BC4FF", "#FFC94D"];

export function Avatar({ name, src, size = 40, className }: { name: string; src?: string; size?: number; className?: string }) {
  const color = palette[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % palette.length];
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl font-display font-bold text-white", className)}
      style={{ width: size, height: size, background: src ? undefined : color, fontSize: size * 0.36 }}
      aria-hidden
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- ảnh dạng data URL do người dùng tải lên
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        initials(name)
      )}
    </span>
  );
}
