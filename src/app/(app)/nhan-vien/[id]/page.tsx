import { ProfileCard } from "@/components/payroll/profile-card";
import { getProfiles } from "@/server/services/payroll/config";
import { vnNow } from "@/domain/scheduling/time";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, Phone, Mail, MapPin, Cake, CalendarDays, FileText, Award, Layers, ShieldCheck } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { canEdit, getEmployee } from "@/server/services/employees";
import { viewSalary } from "@/server/services/salary";
import { removalImpact } from "@/server/services/employee-removal";
import { getFaces } from "@/server/services/people";
import { RemoveEmployee, RestoreEmployee } from "@/components/employees/remove-employee";
import { TraitsEditor } from "@/components/employees/traits-editor";
import { Chibi } from "@/components/chibi/chibi";
import { getEmployeeSkillSummary } from "@/server/services/skills";
import { repo } from "@/server/repositories";
import { Card, CardHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Badge, StatusBadge, StoreTag } from "@/components/ui/badge";
import { EmptyState, Notice } from "@/components/ui/states";
import { LevelPips } from "@/components/ui/level";
import { RankChip } from "@/components/ui/rank";
import { EmployeeCardFace } from "@/components/cards/employee-card";
import { getCardDetail } from "@/server/services/cards";
import { levelToRank } from "@/domain/ranking";
import { can, canViewSalary } from "@/domain/permissions";
import { CONTRACT_LABEL, GENDER_LABEL, PAY_TYPE_LABEL, WEEKDAY_LABEL } from "@/domain/labels";
import { formatDate, formatVnd, tenure } from "@/lib/format";

export const metadata: Metadata = { title: "Hồ sơ nhân viên" };

function Info({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
      <div>
        <p className="text-xs text-muted">{label}</p>
        <p className="text-sm font-medium">{value || "—"}</p>
      </div>
    </div>
  );
}

export default async function EmployeeDetailPage({ params, searchParams }: PageProps<"/nhan-vien/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const e = await getEmployee(user, id);
  if (!e) notFound();
  const [editable, skills, stores, positions, manager, cardDetail, salary, faces, impact] = await Promise.all([
    canEdit(user, id),
    getEmployeeSkillSummary(id),
    repo.stores.list(),
    repo.positions.list(),
    e.directManagerId ? repo.employees.get(e.directManagerId) : Promise.resolve(undefined),
    can(user, "card.view") ? getCardDetail(user, id) : Promise.resolve(null),
    canViewSalary(user, id) ? viewSalary(user, id) : Promise.resolve(null),
    getFaces([id]),
    can(user, "employee.remove") && !e.removal && user.employeeId !== id ? removalImpact(user, id) : null,
  ]);
  const payProfiles = salary ? await getProfiles(user, e.id) : null;
  const cardTpl = cardDetail?.templates.find((t) => t.id === cardDetail.card.config.templateId);
  const store = (sid: string) => stores.find((s) => s.id === sid);
  const primary = store(e.primaryStoreId);
  const topLevel = skills.current.reduce((m, a) => Math.max(m, a.level), 0);

  return (
    <div className="grid gap-6">
      {sp.moi && <Notice tone="success">Đã thêm nhân viên {e.code} thành công.</Notice>}
      {sp["da-luu"] && <Notice tone="success">Đã lưu thay đổi hồ sơ.</Notice>}

      {e.removal && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-danger/40 bg-danger/10 p-4 text-sm">
          <p className="min-w-0 flex-1 basis-60">Nhân viên này đã bị xóa ngày {formatDate(e.removal.at.slice(0, 10))}. Hồ sơ chỉ để xem. Khôi phục sẽ mở lại hồ sơ và tài khoản, nhưng không xếp lại các ca cũ.</p>
          <RestoreEmployee id={e.id} />
        </div>
      )}
      <Card className="relative overflow-hidden">
        <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-r from-primary/30 via-primary/10 to-xp/20" aria-hidden />
        <div className="relative flex flex-wrap items-end gap-5 p-6 pt-12">
          <Avatar name={e.fullName} src={e.avatarDataUrl} size={96} className="ring-4 ring-surface" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold">{e.fullName}</h1>
              <StatusBadge status={e.status} />
            </div>
            <p className="mt-1 text-sm text-muted">{e.code} · {e.jobTitle} · làm được {tenure(e.startDate)}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {primary && <StoreTag name={primary.name} color={primary.color} />}
              {e.crossStoreIds.map((s) => store(s) && <StoreTag key={s} name={`Làm chéo: ${store(s)!.name}`} color={store(s)!.color} muted />)}
            </div>
          </div>
          {editable && <ButtonLink href={`/nhan-vien/${e.id}/sua`} variant="secondary"><Pencil className="size-4" aria-hidden />Sửa hồ sơ</ButtonLink>}
        </div>
        <div className="relative flex flex-wrap gap-2 border-t border-border px-6 py-3">
          {/* Huy hiệu mô tả – không cộng XP, không ảnh hưởng lương */}
          {e.crossStoreIds.length > 0 && <Badge tone="primary"><Layers className="size-3" aria-hidden />Đa cửa hàng</Badge>}
          {skills.certifications.length > 0 && <Badge tone="gold"><Award className="size-3" aria-hidden />{skills.certifications.length} chứng nhận</Badge>}
          {topLevel >= 4 && <Badge tone="xp"><ShieldCheck className="size-3" aria-hidden />Có kỹ năng hạng {levelToRank(topLevel)}</Badge>}
          <Badge>{skills.eligible.length} vị trí đủ điều kiện</Badge>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Liên hệ và cá nhân" />
          <div className="grid gap-4 p-5">
            <Info icon={Phone} label="Số điện thoại" value={e.phone} />
            <Info icon={Mail} label="Email" value={e.email} />
            {e.address !== undefined && <Info icon={MapPin} label="Địa chỉ" value={e.address} />}
            {e.birthDate !== undefined && <Info icon={Cake} label="Ngày sinh · Giới tính" value={`${formatDate(e.birthDate)} · ${GENDER_LABEL[e.gender]}`} />}
            {e.birthDate === undefined && <p className="text-xs text-muted">Một số thông tin cá nhân được ẩn theo phân quyền.</p>}
          </div>
        </Card>

        <Card>
          <CardHeader title="Công việc" />
          <div className="grid gap-4 p-5">
            <Info icon={CalendarDays} label="Ngày bắt đầu làm việc" value={formatDate(e.startDate)} />
            <Info icon={Layers} label="Vị trí công việc" value={e.positionIds.map((p) => positions.find((x) => x.id === p)?.name).join(", ")} />
            <Info icon={ShieldCheck} label="Quản lý trực tiếp" value={manager?.fullName} />
            <Info icon={CalendarDays} label="Ca làm mong muốn" value={e.preferredShifts} />
          </div>
        </Card>

        <Card>
          <CardHeader title="Hợp đồng và lương" />
          <div className="grid gap-4 p-5">
            <Info icon={FileText} label="Loại hợp đồng" value={CONTRACT_LABEL[e.contractType]} />
            {salary ? (
              <>
              <Info icon={FileText} label="Hình thức trả lương" value={salary.contractSalary ? PAY_TYPE_LABEL[salary.payType] : "Chưa cập nhật"} />
              <Info icon={FileText} label={salary.payType === "HOURLY" ? "Mức lương / giờ" : "Mức lương theo hợp đồng"} value={salary.contractSalary ? formatVnd(salary.contractSalary) : "Chưa cập nhật"} />
              </>
            ) : (
              <p className="text-xs text-muted">Mức lương chỉ chủ doanh nghiệp, quản lý và chính nhân viên xem được.</p>
            )}
            {e.documents && (
              <div>
                <p className="mb-1 text-xs text-muted">Tài liệu hợp đồng</p>
                {e.documents.length === 0 ? <p className="text-sm">Chưa có tài liệu</p> : (
                  <ul className="grid gap-1 text-sm">
                    {e.documents.map((d) => <li key={d.id} className="flex items-center gap-2"><FileText className="size-3.5 text-muted" aria-hidden />{d.name}</li>)}
                  </ul>
                )}
                <p className="mt-1 text-xs text-muted">Tải tài liệu lên sẽ có khi kết nối kho lưu trữ.</p>
              </div>
            )}
          </div>
        </Card>
      </div>

      {payProfiles && (
        <Card>
          <CardHeader title="Hồ sơ lương" subtitle="Dùng để tính bảng lương. Mỗi lần đổi là một phiên bản có ngày hiệu lực." />
          <ProfileCard key={payProfiles.length} employeeId={e.id} profiles={payProfiles} today={vnNow().date} canEdit={can(user, "employee.editSalary") && !e.removal} />
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Kỹ năng hiện tại" subtitle="Theo lần đánh giá gần nhất tại từng cửa hàng" />
          {skills.current.length === 0 ? <EmptyState title="Chưa có đánh giá kỹ năng" /> : (
            <ul className="divide-y divide-border">
              {skills.current.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                  <span className="min-w-40 flex-1 font-medium">{a.skillName}</span>
                  <span className="text-xs text-muted">{a.storeName}</span>
                  <LevelPips level={a.level} />
                  <RankChip level={a.level} size="sm" withLabel className="w-24" />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader title="Nhóm năng lực" subtitle="Quản lý đánh giá, dùng trong Staff Tactics" action={<Chibi config={faces[id].chibi} title={`Chibi của ${e.fullName}`} className="h-16 w-auto" />} />
            <TraitsEditor employeeId={e.id} initial={faces[id].traits} editable={editable && can(user, "skill.assess") && user.employeeId !== e.id} />
          </Card>
          {cardDetail && (
            <Card>
              <CardHeader
                title="Employee Card"
                subtitle={cardDetail.card.savedVersion ? `Phiên bản ${cardDetail.card.savedVersion}` : "Thẻ mặc định"}
                action={<ButtonLink href={`/the-nhan-vien/${e.id}`} variant="ghost" className="px-2 py-1 text-xs">Xem thẻ</ButtonLink>}
              />
              <div className="grid justify-items-center p-5">
                <Link href={`/the-nhan-vien/${e.id}`} aria-label="Xem Employee Card">
                  <EmployeeCardFace data={cardDetail.card} config={cardDetail.card.config} style={cardTpl?.style} pattern={cardTpl?.pattern} width={200} />
                </Link>
              </div>
            </Card>
          )}
          <Card>
            <CardHeader title="Đủ điều kiện đảm nhiệm" />
            {skills.eligible.length === 0 ? <EmptyState title="Chưa đủ điều kiện vị trí nào" /> : (
              <ul className="grid gap-1 p-5 text-sm">
                {skills.eligible.map((x) => <li key={x.storeName + x.positionName}>✓ {x.positionName} <span className="text-muted">· {x.storeName}</span></li>)}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title="Chứng nhận đào tạo" />
            {skills.certifications.length === 0 ? <EmptyState title="Chưa có chứng nhận" /> : (
              <ul className="divide-y divide-border">
                {skills.certifications.map((c) => (
                  <li key={c.id} className="px-5 py-2.5 text-sm">
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-muted">{c.issuer} · cấp {formatDate(c.issuedAt)}{c.expiresAt && ` · hết hạn ${formatDate(c.expiresAt)}`}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title="Lịch rảnh" />
            {e.availability.length === 0 ? <EmptyState title="Chưa đăng ký lịch rảnh" /> : (
              <ul className="grid gap-1 p-5 text-sm">
                {e.availability.map((a) => <li key={a.weekday + a.from}>{WEEKDAY_LABEL[a.weekday]}: {a.from}–{a.to}</li>)}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {e.internalNotes !== undefined && (
        <Card>
          <CardHeader title="Ghi chú nội bộ" subtitle="Nhân viên không nhìn thấy phần này" />
          <p className="whitespace-pre-wrap p-5 text-sm">{e.internalNotes || "Chưa có ghi chú."}</p>
        </Card>
      )}
      {impact && <div className="justify-self-start"><RemoveEmployee id={e.id} name={e.fullName} shifts={impact.shifts} /></div>}
    </div>
  );
}
