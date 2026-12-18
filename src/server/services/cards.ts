/**
 * Nghiệp vụ EMPLOYEE CARD STUDIO và XẾP HẠNG D/C/B/A/S.
 * - Mọi nhân viên xem được thẻ của nhau, nhưng thẻ CHỈ chứa thông tin không nhạy cảm.
 * - Hạng chỉ thay đổi qua đề xuất của người có quyền và được duyệt. XP không tự nâng hạng.
 */
import "server-only";
import { repo } from "@/server/repositories";
import {
  assertCan,
  can,
  canApproveRank,
  canEditCard,
  canProposeRank,
  PermissionError,
} from "@/domain/permissions";
import { BADGE_BY_ID, defaultCardConfig, MAX_CARD_BADGES, roleAbbr } from "@/domain/cards";
import { OVERALL } from "@/domain/types";
import type {
  CardConfig,
  CardStat,
  CardTemplate,
  Certification,
  Employee,
  EmployeeBadge,
  EmployeeCard,
  RankChange,
  SkillLevel,
  StatProfile,
  Store,
  UserAccount,
} from "@/domain/types";
import type { CardSaveInput, RankProposalInput, RankReviewInput, StatProfileInput, TemplateInput } from "@/domain/schemas";

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

/* ---------------- Hàm thuần (dễ kiểm thử) ---------------- */

const rankKey = (employeeId: string, target: string) => `${employeeId}|${target}`;

/** Hạng hiện tại = lần APPROVED mới nhất của (nhân viên, mục). */
export function currentRanks(changes: RankChange[]): Record<string, RankChange> {
  const out: Record<string, RankChange> = {};
  for (const c of changes) {
    if (c.status !== "APPROVED") continue;
    const k = rankKey(c.employeeId, c.target);
    const at = c.reviewedAt ?? c.proposedAt;
    const prev = out[k];
    const prevAt = prev ? (prev.reviewedAt ?? prev.proposedAt) : "";
    if (!prev || at > prevAt || (at === prevAt && c.id > prev.id)) out[k] = c;
  }
  return out;
}

/** Hạng tổng đã duyệt của từng nhân viên (1–5). Người chưa có hạng thì không có trong kết quả. */
export async function overallLevels(): Promise<Record<string, number>> {
  return Object.fromEntries(Object.values(currentRanks(await repo.rankChanges.list())).filter((c) => c.target === OVERALL).map((c) => [c.employeeId, c.toLevel]));
}

/** Bộ chỉ số của nhân viên: ưu tiên bộ riêng theo vị trí, sau đó bộ mặc định của cửa hàng chính. */
export function statIdsFor(e: Pick<Employee, "primaryStoreId" | "positionIds">, profiles: StatProfile[]): string[] {
  const byPosition = e.positionIds
    .map((pid) => profiles.find((p) => p.storeId === e.primaryStoreId && p.positionId === pid))
    .find(Boolean);
  const profile = byPosition ?? profiles.find((p) => p.storeId === e.primaryStoreId && !p.positionId);
  return profile?.statIds ?? [];
}

/** Huy hiệu đã đạt: dữ liệu mẫu + huy hiệu suy ra từ hồ sơ (chứng nhận, làm chéo). */
export function earnedBadgeIds(e: Pick<Employee, "id" | "crossStoreIds">, badges: EmployeeBadge[], certs: Certification[]): string[] {
  const ids = new Set(badges.filter((b) => b.employeeId === e.id).map((b) => b.badgeId));
  if (certs.some((c) => c.employeeId === e.id)) ids.add("bd-cert");
  if (e.crossStoreIds.length > 0) ids.add("bd-multi");
  return [...ids].filter((id) => BADGE_BY_ID[id]);
}

/* ---------------- Dữ liệu hiển thị thẻ (đã lọc an toàn) ---------------- */

export type CardStatView = { statId: string; code: string; label: string; level: SkillLevel | null };

/** Chỉ các trường KHÔNG nhạy cảm. Không có SĐT, địa chỉ, ngày sinh, lương, hợp đồng. */
export interface CardView {
  employeeId: string;
  code: string;
  fullName: string;
  profileAvatarDataUrl?: string;
  storeId: string;
  storeName: string;
  storeColor: string;
  jobTitle: string;
  roleAbbr: string;
  positionIds: string[];
  overall: SkillLevel | null;
  stats: CardStatView[];
  xp: number;
  level: number;
  earnedBadgeIds: string[];
  config: CardConfig;
  /** null = chưa lưu thẻ, đang dùng cấu hình mặc định */
  savedVersion: number | null;
  updatedAt?: string;
}

type Ctx = {
  stores: Store[];
  stats: CardStat[];
  profiles: StatProfile[];
  ranks: Record<string, RankChange>;
  badges: EmployeeBadge[];
  certs: Certification[];
  progress: Map<string, { xp: number; level: number }>;
  cards: Map<string, EmployeeCard>;
  templates: CardTemplate[];
};

async function loadCtx(): Promise<Ctx> {
  const [stores, stats, profiles, changes, badges, certs, progress, cards, templates] = await Promise.all([
    repo.stores.list(),
    repo.cardStats.list(),
    repo.statProfiles.list(),
    repo.rankChanges.list(),
    repo.badges.list(),
    repo.certifications.list(),
    repo.progress.list(),
    repo.cards.list(),
    repo.cardTemplates.list(),
  ]);
  return {
    stores,
    stats,
    profiles,
    ranks: currentRanks(changes),
    badges,
    certs,
    progress: new Map(progress.map((p) => [p.employeeId, p])),
    cards: new Map(cards.map((c) => [c.employeeId, c])),
    templates,
  };
}

function defaultTemplateId(templates: CardTemplate[]) {
  return (templates.find((t) => t.active) ?? templates[0])?.id ?? "";
}

function toCardView(e: Employee, ctx: Ctx): CardView {
  const store = ctx.stores.find((s) => s.id === e.primaryStoreId);
  const statById = new Map(ctx.stats.map((s) => [s.id, s]));
  const earned = earnedBadgeIds(e, ctx.badges, ctx.certs);
  const saved = ctx.cards.get(e.id);
  const prog = ctx.progress.get(e.id) ?? { xp: 0, level: 1 };
  const config = saved?.config ?? defaultCardConfig(e.fullName, defaultTemplateId(ctx.templates), earned);
  return {
    employeeId: e.id,
    code: e.code,
    fullName: e.fullName,
    profileAvatarDataUrl: e.avatarDataUrl,
    storeId: e.primaryStoreId,
    storeName: store?.name ?? "",
    storeColor: store?.color ?? "#888",
    jobTitle: e.jobTitle,
    roleAbbr: roleAbbr(e.jobTitle),
    positionIds: e.positionIds,
    overall: ctx.ranks[rankKey(e.id, OVERALL)]?.toLevel ?? null,
    stats: statIdsFor(e, ctx.profiles)
      .map((id) => statById.get(id))
      .filter((s): s is CardStat => !!s)
      .map((s) => ({ statId: s.id, code: s.code, label: s.label, level: ctx.ranks[rankKey(e.id, s.id)]?.toLevel ?? null })),
    xp: prog.xp,
    level: prog.level,
    // Chỉ hiển thị huy hiệu thực sự đạt được (lọc lại cấu hình đã lưu).
    earnedBadgeIds: earned,
    config: { ...config, badgeIds: config.badgeIds.filter((b) => earned.includes(b)) },
    savedVersion: saved?.version ?? null,
    updatedAt: saved?.updatedAt,
  };
}

/* ---------------- Gallery ---------------- */

export async function listCards(user: UserAccount) {
  assertCan(user, "card.view");
  const [employees, ctx] = await Promise.all([repo.employees.list(), loadCtx()]);
  const cards = employees.filter((e) => e.status !== "RESIGNED").map((e) => toCardView(e, ctx));
  return {
    cards,
    stores: ctx.stores.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name, color: s.color })),
    jobTitles: [...new Set(cards.map((c) => c.jobTitle))].sort((a, b) => a.localeCompare(b, "vi")),
    templates: ctx.templates,
  };
}

/* ---------------- Chi tiết một thẻ ---------------- */

export async function getCardDetail(user: UserAccount, employeeId: string) {
  assertCan(user, "card.view");
  const [e, ctx, changes, versions, users] = await Promise.all([
    repo.employees.get(employeeId),
    loadCtx(),
    repo.rankChanges.list({ employeeId }),
    repo.cardVersions.list(employeeId),
    repo.users.list(),
  ]);
  if (!e || e.status === "RESIGNED") return null;
  const names = Object.fromEntries(users.map((u) => [u.id, u.displayName]));
  const statLabel = Object.fromEntries(ctx.stats.map((s) => [s.id, s.code]));
  const canEdit = canEditCard(user, e);
  return {
    card: toCardView(e, ctx),
    templates: ctx.templates,
    // Lịch sử hạng đã duyệt là thông tin công khai trên thẻ; đề xuất chờ duyệt/bị từ chối chỉ người quản lý thấy.
    history: changes
      .filter((c) => c.status === "APPROVED" || canEdit)
      .sort((a, b) => (b.reviewedAt ?? b.proposedAt).localeCompare(a.reviewedAt ?? a.proposedAt) || b.id.localeCompare(a.id))
      .map((c) => ({
        ...c,
        targetLabel: c.target === OVERALL ? "TỔNG THỂ" : (statLabel[c.target] ?? c.target),
        proposedByName: names[c.proposedBy] ?? "—",
        reviewedByName: c.reviewedBy ? (names[c.reviewedBy] ?? "—") : undefined,
      })),
    versions: canEdit ? versions.map((v) => ({ ...v, savedByName: names[v.savedBy] ?? "—" })) : [],
    canEdit,
    canPropose: canProposeRank(user, e),
    canApprove: canApproveRank(user, e),
    isMine: user.employeeId === e.id,
  };
}

/* ---------------- Card Studio ---------------- */

export async function getStudioData(user: UserAccount, selectedId?: string) {
  assertCan(user, "card.edit");
  const [employees, ctx, allChanges, users, positions] = await Promise.all([
    repo.employees.list(),
    loadCtx(),
    repo.rankChanges.list(),
    repo.users.list(),
    repo.positions.list(),
  ]);
  const editable = employees.filter((e) => e.status !== "RESIGNED" && canEditCard(user, e));
  const selected = editable.find((e) => e.id === selectedId) ?? null;
  const names = Object.fromEntries(users.map((u) => [u.id, u.displayName]));
  const empById = new Map(employees.map((e) => [e.id, e]));
  const statCode = Object.fromEntries(ctx.stats.map((s) => [s.id, s.code]));
  const describe = (c: RankChange) => ({
    ...c,
    employeeName: empById.get(c.employeeId)?.fullName ?? "—",
    employeeCode: empById.get(c.employeeId)?.code ?? "",
    targetLabel: c.target === OVERALL ? "TỔNG THỂ" : (statCode[c.target] ?? c.target),
    proposedByName: names[c.proposedBy] ?? "—",
    reviewedByName: c.reviewedBy ? names[c.reviewedBy] : undefined,
  });
  const pendingAll = allChanges.filter((c) => c.status === "PENDING");
  const toReview = pendingAll.filter((c) => {
    const e = empById.get(c.employeeId);
    return e && c.proposedBy !== user.id && canApproveRank(user, e);
  });
  const myPending = pendingAll.filter((c) => c.proposedBy === user.id);
  const versions = selected ? await repo.cardVersions.list(selected.id) : [];

  return {
    employees: editable.map((e) => ({ id: e.id, code: e.code, fullName: e.fullName, storeId: e.primaryStoreId, jobTitle: e.jobTitle })),
    selected: selected ? toCardView(selected, ctx) : null,
    selectedRank: selected
      ? {
          canPropose: canProposeRank(user, selected),
          canApprove: canApproveRank(user, selected),
          pending: pendingAll.filter((c) => c.employeeId === selected.id).map(describe),
        }
      : null,
    versions: versions.map((v) => ({ ...v, savedByName: names[v.savedBy] ?? "—" })),
    templates: ctx.templates,
    toReview: toReview.map(describe),
    myPending: myPending.map(describe),
    canManage: can(user, "card.manage"),
    stats: ctx.stats,
    profiles: ctx.profiles,
    stores: ctx.stores.map((s) => ({ id: s.id, name: s.name, color: s.color, positionIds: s.positionIds })),
    positions: positions.map((p) => ({ id: p.id, name: p.name })),
  };
}

export async function saveCard(user: UserAccount, input: CardSaveInput) {
  const e = await repo.employees.get(input.employeeId);
  if (!e || e.status === "RESIGNED") throw new ValidationError("Không tìm thấy nhân viên.");
  if (!canEditCard(user, e)) throw new PermissionError("Bạn chỉ được tạo/sửa thẻ của nhân viên thuộc cửa hàng được giao.");
  const [templates, badges, certs, current] = await Promise.all([
    repo.cardTemplates.list(),
    repo.badges.list({ employeeId: e.id }),
    repo.certifications.list({ employeeId: e.id }),
    repo.cards.get(e.id),
  ]);
  const tpl = templates.find((t) => t.id === input.config.templateId);
  // Mẫu đã ngừng dùng vẫn giữ được cho thẻ đang dùng nó, nhưng không chọn mới được.
  if (!tpl || (!tpl.active && current?.config.templateId !== tpl.id)) throw new ValidationError("Mẫu thẻ không còn được sử dụng.");
  const earned = earnedBadgeIds(e, badges, certs);
  const badgeIds = [...new Set(input.config.badgeIds)].filter((b) => earned.includes(b));
  if (badgeIds.length !== new Set(input.config.badgeIds).size) throw new ValidationError("Chỉ chọn được huy hiệu nhân viên đã đạt.");
  const config: CardConfig = {
    ...input.config,
    avatarDataUrl: input.config.avatarDataUrl || undefined,
    badgeIds: badgeIds.slice(0, MAX_CARD_BADGES),
  };
  const saved = await repo.cards.save({ employeeId: e.id, config, updatedBy: user.id, updatedAt: new Date().toISOString() }, input.note || "Cập nhật thẻ");
  await repo.audit.add({ actorId: user.id, action: "CARD", entity: "employee_card", entityId: e.id, summary: `Lưu Employee Card ${e.code} – phiên bản ${saved.version}` });
  return saved;
}

/* ---------------- Xếp hạng ---------------- */

export async function proposeRank(user: UserAccount, input: RankProposalInput) {
  const e = await repo.employees.get(input.employeeId);
  if (!e || e.status === "RESIGNED") throw new ValidationError("Không tìm thấy nhân viên.");
  if (user.employeeId === e.id) throw new PermissionError("Không được tự đề xuất hạng cho chính mình.");
  if (!canProposeRank(user, e)) throw new PermissionError("Bạn chỉ được đề xuất hạng cho nhân viên thuộc cửa hàng được giao.");
  const [profiles, changes] = await Promise.all([repo.statProfiles.list(), repo.rankChanges.list({ employeeId: e.id })]);
  if (input.target !== OVERALL && !statIdsFor(e, profiles).includes(input.target)) {
    throw new ValidationError("Chỉ số này không thuộc bộ chỉ số của nhân viên.");
  }
  if (changes.some((c) => c.target === input.target && c.status === "PENDING")) {
    throw new ValidationError("Mục này đang có đề xuất chờ duyệt. Hãy duyệt hoặc từ chối đề xuất cũ trước.");
  }
  const current = currentRanks(changes)[rankKey(e.id, input.target)]?.toLevel;
  if (current === input.toLevel) throw new ValidationError("Hạng đề xuất trùng với hạng hiện tại.");

  const now = new Date().toISOString();
  // Người có quyền duyệt thì áp dụng ngay (vẫn ghi rõ ai duyệt). Người chưa được cấp quyền → chờ duyệt.
  const autoApprove = canApproveRank(user, e);
  const created = await repo.rankChanges.create({
    employeeId: e.id,
    target: input.target,
    fromLevel: current,
    toLevel: input.toLevel as SkillLevel,
    note: input.note,
    status: autoApprove ? "APPROVED" : "PENDING",
    proposedBy: user.id,
    proposedAt: now,
    ...(autoApprove ? { reviewedBy: user.id, reviewedAt: now, reviewNote: "Người có quyền duyệt đánh giá trực tiếp" } : {}),
  });
  await repo.audit.add({
    actorId: user.id,
    action: autoApprove ? "RANK_APPROVE" : "RANK_PROPOSE",
    entity: "rank_change",
    entityId: created.id,
    summary: `${autoApprove ? "Đánh giá" : "Đề xuất"} hạng ${e.code} (${input.target === OVERALL ? "tổng thể" : input.target}): ${current ?? "—"} → ${input.toLevel}`,
  });
  return created;
}

export async function reviewRank(user: UserAccount, input: RankReviewInput) {
  const change = await repo.rankChanges.get(input.changeId);
  if (!change || change.status !== "PENDING") throw new ValidationError("Đề xuất không còn ở trạng thái chờ duyệt.");
  const e = await repo.employees.get(change.employeeId);
  if (!e) throw new ValidationError("Không tìm thấy nhân viên.");
  if (change.proposedBy === user.id) throw new PermissionError("Không được tự duyệt đề xuất của chính mình.");
  if (!canApproveRank(user, e)) throw new PermissionError("Bạn chưa được cấp quyền duyệt hạng cho nhân viên này.");
  if (input.decision === "REJECTED" && input.reviewNote.length < 3) throw new ValidationError("Vui lòng ghi lý do từ chối.");
  const updated = await repo.rankChanges.update(change.id, {
    status: input.decision,
    reviewedBy: user.id,
    reviewedAt: new Date().toISOString(),
    reviewNote: input.reviewNote,
  });
  await repo.audit.add({
    actorId: user.id,
    action: input.decision === "APPROVED" ? "RANK_APPROVE" : "RANK_REJECT",
    entity: "rank_change",
    entityId: change.id,
    summary: `${input.decision === "APPROVED" ? "Duyệt" : "Từ chối"} hạng ${e.code}: → ${change.toLevel}`,
  });
  return updated;
}

/* ---------------- Mẫu thẻ và bộ chỉ số (chỉ Chủ) ---------------- */

export async function saveTemplate(user: UserAccount, input: TemplateInput) {
  assertCan(user, "card.manage");
  const templates = await repo.cardTemplates.list();
  if (input.id) {
    const existing = templates.find((t) => t.id === input.id);
    if (!existing) throw new ValidationError("Không tìm thấy mẫu thẻ.");
    if (existing.active && !input.active && templates.filter((t) => t.active).length <= 1) {
      throw new ValidationError("Phải còn ít nhất một mẫu thẻ đang dùng.");
    }
    const { id, ...data } = input;
    const updated = await repo.cardTemplates.update(id, data);
    await repo.audit.add({ actorId: user.id, action: "CARD_TEMPLATE", entity: "card_template", entityId: id, summary: `Sửa mẫu thẻ ${updated.name}` });
    return updated;
  }
  if (templates.some((t) => t.name.toLowerCase() === input.name.toLowerCase())) throw new ValidationError("Đã có mẫu thẻ cùng tên.");
  const { id: _omit, ...data } = input;
  void _omit;
  const created = await repo.cardTemplates.create(data);
  await repo.audit.add({ actorId: user.id, action: "CARD_TEMPLATE", entity: "card_template", entityId: created.id, summary: `Thêm mẫu thẻ ${created.name}` });
  return created;
}

export async function saveStatProfile(user: UserAccount, input: StatProfileInput) {
  assertCan(user, "card.manage");
  const [stores, stats] = await Promise.all([repo.stores.list(), repo.cardStats.list()]);
  const store = stores.find((s) => s.id === input.storeId);
  if (!store) throw new ValidationError("Không tìm thấy cửa hàng.");
  if (input.positionId && !store.positionIds.includes(input.positionId)) throw new ValidationError("Vị trí không thuộc cửa hàng này.");
  const valid = new Set(stats.filter((s) => s.active).map((s) => s.id));
  const statIds = [...new Set(input.statIds)];
  if (statIds.some((id) => !valid.has(id))) throw new ValidationError("Có chỉ số không hợp lệ.");
  const saved = await repo.statProfiles.upsert({ storeId: input.storeId, positionId: input.positionId || undefined, statIds });
  await repo.audit.add({ actorId: user.id, action: "CARD_STATS", entity: "stat_profile", entityId: saved.id, summary: `Cập nhật bộ chỉ số ${store.name}${input.positionId ? ` – vị trí ${input.positionId}` : ""}` });
  return saved;
}

export async function removeStatProfile(user: UserAccount, id: string) {
  assertCan(user, "card.manage");
  const profiles = await repo.statProfiles.list();
  const p = profiles.find((x) => x.id === id);
  if (!p) throw new ValidationError("Không tìm thấy bộ chỉ số.");
  if (!p.positionId) throw new ValidationError("Không xóa được bộ chỉ số mặc định của cửa hàng.");
  await repo.statProfiles.remove(id);
  // Lịch sử đánh giá các chỉ số cũ vẫn được giữ nguyên.
  await repo.audit.add({ actorId: user.id, action: "CARD_STATS", entity: "stat_profile", entityId: id, summary: `Bỏ bộ chỉ số riêng cho vị trí ${p.positionId}` });
}
