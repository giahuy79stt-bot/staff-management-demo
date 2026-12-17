/**
 * EMPLOYEE CARD – thẻ sưu tầm phong cách "premium" của Staff Management.
 * Nhận diện riêng (không dùng logo, hình ảnh hay tài sản có bản quyền của bên thứ ba).
 * Component thuần hiển thị: dùng được ở server lẫn client, kích thước co giãn theo `width`.
 * Chỉ nhận dữ liệu KHÔNG nhạy cảm (xem CardView ở server/services/cards.ts).
 */
import { Clock, Flame, Award, Layers, Users, ShieldCheck, Star, Zap } from "lucide-react";
import { BADGE_BY_ID, type BadgeDef } from "@/domain/cards";
import { levelToRank, RANK_META, type Rank } from "@/domain/ranking";
import { initials } from "@/lib/format";
import type { CardConfig, CardPattern, CardStyle, SkillLevel } from "@/domain/types";

export interface CardFaceData {
  code: string;
  fullName: string;
  profileAvatarDataUrl?: string;
  storeName: string;
  storeColor: string;
  jobTitle: string;
  roleAbbr: string;
  overall: SkillLevel | null;
  stats: { statId: string; code: string; label: string; level: SkillLevel | null }[];
  xp: number;
  level: number;
}

const BADGE_ICON: Record<BadgeDef["icon"], React.ElementType> = {
  clock: Clock,
  flame: Flame,
  award: Award,
  layers: Layers,
  users: Users,
  shield: ShieldCheck,
  star: Star,
  zap: Zap,
};

const TIER_CLASS: Record<Rank, string> = { D: "tier-d", C: "tier-c", B: "tier-b", A: "tier-a", S: "tier-s" };

/** Bậc màu của thẻ: theo hạng tổng thể (AUTO) hoặc bảng màu được chọn. Chưa xếp hạng → Basic. */
export function cardTier(overall: SkillLevel | null, theme: CardConfig["colorTheme"]): Rank {
  if (theme !== "AUTO") return theme;
  return (overall && levelToRank(overall)) || "D";
}

export function EmployeeCardFace({
  data,
  config,
  style = "prism",
  pattern = "holo",
  width = 300,
  className = "",
  id,
}: {
  data: CardFaceData;
  config: CardConfig;
  style?: CardStyle;
  pattern?: CardPattern;
  width?: number;
  className?: string;
  id?: string;
}) {
  const tier = cardTier(data.overall, config.colorTheme);
  const overallRank = data.overall ? levelToRank(data.overall) : null;
  const avatar = config.avatarDataUrl || data.profileAvatarDataUrl;
  const badges = config.showBadges ? config.badgeIds.map((b) => BADGE_BY_ID[b]).filter(Boolean).slice(0, 3) : [];
  const xpInLevel = data.xp % 400; // thanh tiến trình minh họa – quy tắc XP chưa chốt
  const name = config.displayName || data.fullName;
  const label = `Thẻ nhân viên ${data.fullName}, ${data.code}, hạng tổng thể ${overallRank ?? "chưa xếp hạng"}`;

  return (
    <div
      id={id}
      className={`ecard ${TIER_CLASS[tier]} ecard-${style} ecard-pat-${pattern} ${className}`}
      style={{ width, ["--store" as string]: data.storeColor }}
      role="img"
      aria-label={label}
    >
      <div className="ecard-frame">
        <div className="ecard-body">
          <div className="ecard-bg" />
          <div className="ecard-style" />
          <div className="ecard-pattern" />
          {tier === "S" && <div className="ecard-holo-s" />}
          <div className="ecard-glare" />

          {/* Cột trái: hạng tổng thể, vị trí, cửa hàng, level */}
          <div className="ecard-side">
            <span className="ecard-ovr">{overallRank ?? "–"}</span>
            <span className="ecard-ovr-label">{overallRank ? RANK_META[overallRank].tier.toUpperCase() : "UNRANKED"}</span>
            {config.showJobTitle && <span className="ecard-role" title={data.jobTitle}>{data.roleAbbr}</span>}
            {config.showStore && (
              <span className="ecard-store" title={data.storeName}>
                <i style={{ background: data.storeColor }} />
                {data.storeName}
              </span>
            )}
            {config.showLevel && (
              <span className="ecard-lv">
                <small>LV</small>
                {data.level}
              </span>
            )}
          </div>

          {/* Ảnh đại diện lớn */}
          <div className="ecard-avatar">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element -- ảnh data URL do người dùng tải lên
              <img src={avatar} alt="" />
            ) : (
              <span className="ecard-initials">{initials(data.fullName)}</span>
            )}
          </div>

          {/* Tên và chức vụ */}
          <div className="ecard-name">
            <span className="ecard-name-text">{name}</span>
            {config.showJobTitle && <span className="ecard-sub">{data.jobTitle}</span>}
            {config.tagline && <span className="ecard-tagline">“{config.tagline}”</span>}
          </div>

          {/* Bộ chỉ số */}
          <ul className="ecard-stats">
            {data.stats.slice(0, 6).map((s) => {
              const r = s.level ? levelToRank(s.level) : null;
              return (
                <li key={s.statId} title={`${s.label}: ${r ? `${r} · ${RANK_META[r].label}` : "chưa đánh giá"}`}>
                  <b className={r ? `r-${r.toLowerCase()}` : "r-none"}>{r ?? "–"}</b>
                  <span>{s.code}</span>
                </li>
              );
            })}
            {data.stats.length === 0 && <li className="ecard-stats-empty">Chưa có bộ chỉ số</li>}
          </ul>

          {/* Chân thẻ: XP, huy hiệu, mã nhân viên */}
          <div className="ecard-foot">
            {config.showXp && (
              <div className="ecard-xp">
                <span>XP {data.xp.toLocaleString("vi-VN")}</span>
                <i>
                  <em style={{ width: `${Math.round((xpInLevel / 400) * 100)}%` }} />
                </i>
              </div>
            )}
            <div className="ecard-foot-row">
              <span className="ecard-badges">
                {badges.map((b) => {
                  const Icon = BADGE_ICON[b.icon];
                  return (
                    <span key={b.id} className="ecard-badge" title={b.name}>
                      <Icon aria-hidden />
                    </span>
                  );
                })}
              </span>
              <span className="ecard-code">{data.code}</span>
            </div>
            <div className="ecard-brand">
              <span className="ecard-mono">SM</span>
              STAFF MANAGEMENT · EMPLOYEE CARD
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
