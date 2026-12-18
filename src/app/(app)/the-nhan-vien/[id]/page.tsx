import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, Wand2, Info } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getCardDetail } from "@/server/services/cards";
import { Card, CardHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Badge, StoreTag } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { RankChip } from "@/components/ui/rank";
import { EmployeeCardFace } from "@/components/cards/employee-card";
import { CardTilt } from "@/components/cards/card-tilt";
import { ExportPngButton } from "@/components/cards/export-png-button";
import { BADGE_BY_ID } from "@/domain/cards";
import { RANK_META, levelToRank } from "@/domain/ranking";
import { RANK_CHANGE_STATUS_LABEL } from "@/domain/labels";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Employee Card" };

const STATUS_TONE = { APPROVED: "xp", PENDING: "gold", REJECTED: "danger" } as const;

export default async function CardDetailPage({ params }: PageProps<"/the-nhan-vien/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  if (!can(user, "card.view")) notFound();
  const detail = await getCardDetail(user, id);
  if (!detail) notFound();
  const { card, templates, history, versions, canEdit, isMine } = detail;
  const tpl = templates.find((t) => t.id === card.config.templateId);
  const overallRank = card.overall ? levelToRank(card.overall) : null;

  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ButtonLink href="/the-nhan-vien" variant="ghost"><ArrowLeft className="size-4" aria-hidden />Tất cả thẻ</ButtonLink>
        <div className="flex flex-wrap gap-2">
          {canEdit && <ButtonLink href={`/card-studio?nv=${card.employeeId}`} variant="secondary"><Wand2 className="size-4" aria-hidden />Chỉnh trong Card Studio</ButtonLink>}
          <ExportPngButton targetId="card-detail" fileName={`the-${card.code}`} variant="primary" label="Xuất PNG" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[380px_1fr]">
        <div className="grid content-start justify-items-center gap-3">
          <CardTilt>
            <EmployeeCardFace id="card-detail" data={card} config={card.config} style={tpl?.style} pattern={tpl?.pattern} width={340} />
          </CardTilt>
          <p className="text-center text-xs text-muted">
            {card.savedVersion ? `Phiên bản ${card.savedVersion} · cập nhật ${formatDate(card.updatedAt)}` : "Thẻ mặc định – chưa được lưu trong Card Studio"}
          </p>
        </div>

        <div className="grid min-w-0 grid-cols-1 content-start gap-6">
          <Card>
            <CardHeader
              title={<span className="flex flex-wrap items-center gap-2">{card.fullName}{isMine && <Badge tone="primary">Thẻ của tôi</Badge>}</span>}
              subtitle={`${card.code} · ${card.jobTitle}`}
              action={<StoreTag name={card.storeName} color={card.storeColor} />}
            />
            <div className="grid gap-5 p-5 sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted">Hạng tổng thể</p>
                <div className="mt-1 flex items-center gap-2">
                  <RankChip level={card.overall} size="lg" />
                  <span className="text-sm">{overallRank ? `${RANK_META[overallRank].tier} · ${RANK_META[overallRank].label}` : "Chưa xếp hạng"}</span>
                </div>
              </div>
              <div>
                <p className="text-xs text-muted">Level</p>
                <p className="font-display text-2xl font-bold">{card.level}</p>
              </div>
              <div>
                <p className="text-xs text-muted">XP</p>
                <p className="font-display text-2xl font-bold text-xp">{card.xp.toLocaleString("vi-VN")}</p>
              </div>
            </div>
            <p className="flex items-start gap-2 border-t border-border px-5 py-3 text-xs text-muted">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              XP và Level là số liệu mẫu, chờ chốt quy tắc XP. XP không tự nâng hạng; hạng chỉ đổi khi người có quyền đánh giá và duyệt.
            </p>
          </Card>

          <Card>
            <CardHeader title="Bộ chỉ số" subtitle="Hạng từng chỉ số theo bộ chỉ số của cửa hàng/vị trí" />
            {card.stats.length === 0 ? <EmptyState title="Chưa thiết lập bộ chỉ số" /> : (
              <ul className="grid gap-x-6 gap-y-3 p-5 sm:grid-cols-2">
                {card.stats.map((s) => (
                  <li key={s.statId} className="flex items-center gap-3">
                    <RankChip level={s.level} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-sm font-semibold tracking-wide">{s.code}</span>
                      <span className="block text-xs text-muted">{s.label}</span>
                    </span>
                    <span className="text-xs text-muted">{s.level ? RANK_META[levelToRank(s.level)!].label : "Chưa đánh giá"}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Huy hiệu thành tích" subtitle="Chỉ mang tính ghi nhận – không cộng XP, không ảnh hưởng hạng hay lương" />
            {card.earnedBadgeIds.length === 0 ? <EmptyState title="Chưa có huy hiệu" /> : (
              <ul className="flex flex-wrap gap-2 p-5">
                {card.earnedBadgeIds.map((b) => (
                  <li key={b}><Badge tone={card.config.badgeIds.includes(b) ? "gold" : "neutral"}>{BADGE_BY_ID[b]?.name}</Badge></li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Lịch sử đánh giá hạng" subtitle="Mỗi lần đánh giá là một dòng mới, không ghi đè" />
            {history.length === 0 ? <EmptyState title="Chưa có lịch sử đánh giá" /> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-sm">
                  <thead className="text-left text-xs uppercase tracking-wider text-muted">
                    <tr>
                      <th className="px-4 py-2">Ngày</th>
                      <th className="px-4 py-2">Mục</th>
                      <th className="px-4 py-2">Thay đổi</th>
                      <th className="px-4 py-2">Người đánh giá</th>
                      <th className="px-4 py-2">Người duyệt</th>
                      <th className="px-4 py-2">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {history.map((h) => (
                      <tr key={h.id} className="align-top">
                        <td className="px-4 py-2 tabular-nums">{formatDate(h.reviewedAt ?? h.proposedAt)}</td>
                        <td className="px-4 py-2 font-display text-xs font-semibold tracking-wide">{h.targetLabel}</td>
                        <td className="px-4 py-2">
                          <span className="flex items-center gap-1.5">
                            <RankChip level={h.fromLevel} size="sm" />→<RankChip level={h.toLevel} size="sm" />
                          </span>
                          {h.note && <span className="mt-1 block text-xs text-muted">{h.note}</span>}
                        </td>
                        <td className="px-4 py-2">{h.proposedByName}<span className="block text-xs text-muted">{formatDate(h.proposedAt)}</span></td>
                        <td className="px-4 py-2">{h.reviewedByName ?? "—"}{h.reviewNote && <span className="block text-xs text-muted">{h.reviewNote}</span>}</td>
                        <td className="px-4 py-2"><Badge tone={STATUS_TONE[h.status]}>{RANK_CHANGE_STATUS_LABEL[h.status]}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {canEdit && (
            <Card>
              <CardHeader title="Lịch sử phiên bản thẻ" subtitle="Chỉ người được sửa thẻ nhìn thấy" />
              {versions.length === 0 ? <EmptyState title="Chưa có phiên bản nào" description="Lưu thẻ trong Card Studio để tạo phiên bản đầu tiên." /> : (
                <ul className="divide-y divide-border">
                  {versions.map((v) => (
                    <li key={v.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                      <Badge tone="primary">v{v.version}</Badge>
                      <span className="flex-1">{v.note}</span>
                      <span className="text-xs text-muted">{v.savedByName} · {formatDate(v.savedAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
