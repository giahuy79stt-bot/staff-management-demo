"use client";
import { useActionState, useState } from "react";
import { Check, X, Info } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Notice } from "@/components/ui/states";
import { RankChip } from "@/components/ui/rank";
import { RANKS, RANK_META, levelToRank } from "@/domain/ranking";
import { OVERALL } from "@/domain/types";
import { proposeRankAction, reviewRankAction } from "@/server/actions/cards";
import { formatDate } from "@/lib/format";
import type { StudioData } from "./card-studio";

type Pending = StudioData["toReview"][number];

export function RankPanel({ data }: { data: StudioData }) {
  const card = data.selected;
  const rank = data.selectedRank;
  const rated = card?.stats.filter((s) => s.level) ?? [];
  // Giữ lại các đề xuất vừa xử lý để người duyệt thấy kết quả (danh sách từ máy chủ sẽ không còn chúng).
  const [initial] = useState(data.toReview);
  const currentIds = new Set(data.toReview.map((c) => c.id));
  const handled = initial.filter((c) => !currentIds.has(c.id));
  const handledIds = new Set(handled.map((c) => c.id));
  const reviewList = [...data.toReview, ...handled];
  const avg = rated.length ? Math.round(rated.reduce((a, s) => a + (s.level ?? 0), 0) / rated.length) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="grid content-start gap-6">
        {!card || !rank ? (
          <Card><EmptyState title="Chọn nhân viên để xem và đề xuất hạng" /></Card>
        ) : (
          <>
            <Card>
              <CardHeader title={`Hạng hiện tại – ${card.fullName}`} subtitle="Chỉ tính các đánh giá đã được duyệt" />
              <ul className="divide-y divide-border">
                <li className="flex items-center gap-3 px-5 py-3">
                  <RankChip level={card.overall} size="lg" />
                  <span className="flex-1 font-display font-semibold tracking-wide">TỔNG THỂ</span>
                  <span className="text-sm text-muted">{card.overall ? RANK_META[levelToRank(card.overall)!].label : "Chưa xếp hạng"}</span>
                </li>
                {card.stats.map((s) => (
                  <li key={s.statId} className="flex items-center gap-3 px-5 py-2.5">
                    <RankChip level={s.level} />
                    <span className="flex-1"><span className="font-display text-sm font-semibold tracking-wide">{s.code}</span><span className="block text-xs text-muted">{s.label}</span></span>
                  </li>
                ))}
              </ul>
              {avg && (
                <p className="flex items-start gap-2 border-t border-border px-5 py-3 text-xs text-muted">
                  <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  Tham khảo: trung bình các chỉ số ≈ {levelToRank(avg)}. Hệ thống không tự xếp hạng tổng thể – người đánh giá quyết định.
                </p>
              )}
            </Card>
            {rank.canPropose ? (
              <ProposeForm key={card.employeeId} employeeId={card.employeeId} stats={card.stats} canApprove={rank.canApprove} pending={rank.pending} />
            ) : (
              <Notice tone="info">Bạn không thể đề xuất hạng cho nhân viên này (không ai được tự đánh giá hạng của chính mình).</Notice>
            )}
          </>
        )}
      </div>

      <div className="grid content-start gap-6">
        <Card>
          <CardHeader title="Chờ bạn duyệt" subtitle="Đề xuất thay đổi hạng trong phạm vi quyền của bạn" action={<Badge tone={data.toReview.length ? "gold" : "neutral"}>{data.toReview.length}</Badge>} />
          {reviewList.length === 0 ? (
            <EmptyState title="Không có đề xuất nào cần duyệt" description="Chủ doanh nghiệp, hoặc quản lý được cấp quyền “Duyệt hạng”, sẽ thấy đề xuất ở đây." />
          ) : (
            <ul className="divide-y divide-border">{reviewList.map((c) => (handledIds.has(c.id) ? <li key={c.id} className="px-5 py-3"><Notice tone="success">Đã xử lý đề xuất của {c.employeeName} ({c.targetLabel}). Xem kết quả ở lịch sử đánh giá trên thẻ.</Notice></li> : <ReviewItem key={c.id} change={c} />))}</ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Đề xuất của tôi đang chờ" />
          {data.myPending.length === 0 ? <EmptyState title="Không có đề xuất đang chờ" /> : (
            <ul className="divide-y divide-border">
              {data.myPending.map((c) => (
                <li key={c.id} className="px-5 py-3 text-sm">
                  <ChangeLine change={c} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function ChangeLine({ change: c }: { change: Pending }) {
  return (
    <div className="grid gap-1">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{c.employeeName}</span>
        <span className="text-xs text-muted">{c.employeeCode}</span>
        <Badge>{c.targetLabel}</Badge>
        <span className="flex items-center gap-1"><RankChip level={c.fromLevel} size="sm" />→<RankChip level={c.toLevel} size="sm" /></span>
      </p>
      <p className="text-xs text-muted">Đề xuất bởi {c.proposedByName} · {formatDate(c.proposedAt)}</p>
      {c.note && <p className="text-sm">“{c.note}”</p>}
    </div>
  );
}

function ReviewItem({ change }: { change: Pending }) {
  const [state, action, pending] = useActionState(reviewRankAction, { ok: false });
  if (state.ok) return <li className="px-5 py-3"><Notice tone="success">{state.message}</Notice></li>;
  return (
    <li className="grid gap-3 px-5 py-4 text-sm">
      <ChangeLine change={change} />
      <form action={action} className="grid gap-2">
        <input type="hidden" name="changeId" value={change.id} />
        <input name="reviewNote" maxLength={300} placeholder="Ghi chú duyệt (bắt buộc khi từ chối)" className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm" aria-label="Ghi chú duyệt" />
        {state.message && <Notice tone="error">{state.message}</Notice>}
        <div className="flex gap-2">
          <Button name="decision" value="APPROVED" disabled={pending}><Check className="size-4" aria-hidden />Duyệt</Button>
          <Button name="decision" value="REJECTED" variant="secondary" disabled={pending}><X className="size-4" aria-hidden />Từ chối</Button>
        </div>
      </form>
    </li>
  );
}

function ProposeForm({ employeeId, stats, canApprove, pending }: {
  employeeId: string;
  stats: NonNullable<StudioData["selected"]>["stats"];
  canApprove: boolean;
  pending: Pending[];
}) {
  const [state, action, busy] = useActionState(proposeRankAction, { ok: false });
  const pendingTargets = new Set(pending.map((p) => p.target));
  const input = "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm";
  return (
    <Card>
      <CardHeader
        title={canApprove ? "Đánh giá hạng" : "Đề xuất thay đổi hạng"}
        subtitle={canApprove ? "Bạn có quyền duyệt – thay đổi được áp dụng ngay và ghi vào lịch sử." : "Đề xuất sẽ chờ chủ doanh nghiệp (hoặc người được cấp quyền) duyệt."}
      />
      <form action={action} className="grid gap-3 p-5" key={state.ts}>
        {state.message && <Notice tone={state.ok ? "success" : "error"}>{state.message}</Notice>}
        <input type="hidden" name="employeeId" value={employeeId} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">Mục
            <select name="target" className={input} defaultValue={OVERALL}>
              <option value={OVERALL} disabled={pendingTargets.has(OVERALL)}>TỔNG THỂ{pendingTargets.has(OVERALL) ? " (đang chờ duyệt)" : ""}</option>
              {stats.map((s) => <option key={s.statId} value={s.statId} disabled={pendingTargets.has(s.statId)}>{s.code} – {s.label}{pendingTargets.has(s.statId) ? " (đang chờ duyệt)" : ""}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">Hạng mới
            <select name="toLevel" className={input} defaultValue="3">
              {RANKS.map((r) => <option key={r} value={RANK_META[r].level}>{r} – {RANK_META[r].label} ({RANK_META[r].tier})</option>)}
            </select>
          </label>
        </div>
        <label className="grid gap-1 text-sm">Lý do / nhận xét
          <textarea name="note" required minLength={3} maxLength={300} rows={2} className={input} placeholder="VD: Đứng bếp chính ổn định 3 tháng" />
        </label>
        {state.errors && Object.values(state.errors).map((m) => <p key={m} className="text-xs text-danger">{m}</p>)}
        <Button disabled={busy}>{busy ? "Đang gửi…" : canApprove ? "Lưu đánh giá" : "Gửi đề xuất"}</Button>
      </form>
    </Card>
  );
}
