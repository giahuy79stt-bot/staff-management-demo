"use client";
import { useActionState, useState } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Notice } from "@/components/ui/states";
import { CONTRACT_LABEL, GENDER_LABEL, PAY_TYPE_LABEL, STATUS_LABEL } from "@/domain/labels";
import type { FormState } from "@/server/actions/employees";
import type { EmployeeView } from "@/server/services/employees";
import type { PayType } from "@/domain/types";

type Option = { id: string; name: string };
const input = "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm aria-[invalid=true]:border-danger";

function Field({ label, name, error, children, hint, required }: { label: string; name: string; error?: string; children: React.ReactNode; hint?: string; required?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-sm font-medium">{label}{required && <span className="text-danger"> *</span>}</label>
      {children}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && <p id={`${name}-error`} className="text-xs text-danger">{error}</p>}
    </div>
  );
}

/** Thu nhỏ ảnh về 160px trước khi lưu để nhẹ dữ liệu. */
async function resizeImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const size = 160;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const s = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function EmployeeForm({
  action,
  employee,
  stores,
  crossStores,
  positions,
  managers,
  canSetSalary,
  salary,
  canNotes,
  cancelHref,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  employee?: EmployeeView;
  /** Chỉ truyền khi người dùng được sửa lương. */
  salary?: { payType: PayType; contractSalary: number } | null;
  stores: Option[];
  crossStores: Option[];
  positions: Option[];
  managers: Option[];
  canSetSalary: boolean;
  canNotes: boolean;
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, { ok: false });
  const [avatar, setAvatar] = useState(employee?.avatarDataUrl ?? "");
  const [avatarError, setAvatarError] = useState("");
  const [name, setName] = useState(employee?.fullName ?? "");
  const err = (k: string) => state.errors?.[k];
  /** Giá trị mặc định: ưu tiên dữ liệu vừa nhập (khi có lỗi), sau đó tới hồ sơ hiện có. */
  const val = (k: string, fallback?: string | number) => {
    const v = state.values?.[k];
    return typeof v === "string" ? v : fallback === undefined ? undefined : String(fallback);
  };
  const checked = (k: string, id: string, fallback?: string[]) => {
    const v = state.values?.[k];
    return Array.isArray(v) ? v.includes(id) : !!fallback?.includes(id);
  };
  const aria = (k: string) => ({ "aria-invalid": !!err(k), "aria-describedby": err(k) ? `${k}-error` : undefined });

  async function onAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setAvatarError("");
    if (!file) return;
    if (!file.type.startsWith("image/")) return setAvatarError("Vui lòng chọn file ảnh.");
    if (file.size > 5 * 1024 * 1024) return setAvatarError("Ảnh tối đa 5MB.");
    try {
      setAvatar(await resizeImage(file));
    } catch {
      setAvatarError("Không đọc được ảnh này.");
    }
  }

  return (
    <form key={state.ts ?? 0} action={formAction} className="grid gap-6" noValidate>
      {state.message && !state.ok && <Notice tone="error">{state.message}</Notice>}

      <Card>
        <CardHeader title="Thông tin cá nhân" />
        <div className="grid gap-4 p-5 md:grid-cols-2">
          <div className="flex items-center gap-4 md:col-span-2">
            <Avatar name={name || "?"} src={avatar || undefined} size={72} />
            <div className="flex flex-col gap-1">
              <label className="cursor-pointer text-sm font-semibold text-primary">
                Chọn ảnh đại diện
                <input type="file" accept="image/*" className="sr-only" onChange={onAvatar} />
              </label>
              {avatar && <button type="button" className="text-left text-xs text-muted hover:text-danger" onClick={() => setAvatar("")}>Xóa ảnh</button>}
              {(avatarError || err("avatarDataUrl")) && <p className="text-xs text-danger">{avatarError || err("avatarDataUrl")}</p>}
            </div>
            <input type="hidden" name="avatarDataUrl" value={avatar} />
          </div>
          <Field label="Họ và tên" name="fullName" error={err("fullName")} required>
            <input id="fullName" name="fullName" className={input} defaultValue={val("fullName", employee?.fullName)} onChange={(e) => setName(e.target.value)} {...aria("fullName")} />
          </Field>
          <Field label="Giới tính" name="gender" error={err("gender")} required>
            <select id="gender" name="gender" className={input} defaultValue={val("gender", employee?.gender ?? "")} {...aria("gender")}>
              <option value="" disabled>Chọn giới tính</option>
              {Object.entries(GENDER_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Ngày sinh" name="birthDate" error={err("birthDate")} required>
            <input id="birthDate" name="birthDate" type="date" className={input} defaultValue={val("birthDate", employee?.birthDate)} {...aria("birthDate")} />
          </Field>
          <Field label="Số điện thoại" name="phone" error={err("phone")} required>
            <input id="phone" name="phone" inputMode="tel" className={input} defaultValue={val("phone", employee?.phone)} placeholder="09xxxxxxxx" {...aria("phone")} />
          </Field>
          <Field label="Email" name="email" error={err("email")}>
            <input id="email" name="email" type="email" className={input} defaultValue={val("email", employee?.email)} {...aria("email")} />
          </Field>
          <Field label="Địa chỉ" name="address" error={err("address")}>
            <input id="address" name="address" className={input} defaultValue={val("address", employee?.address)} {...aria("address")} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Công việc" />
        <div className="grid gap-4 p-5 md:grid-cols-2">
          <Field label="Ngày bắt đầu làm việc" name="startDate" error={err("startDate")} required>
            <input id="startDate" name="startDate" type="date" className={input} defaultValue={val("startDate", employee?.startDate)} {...aria("startDate")} />
          </Field>
          <Field label="Trạng thái" name="status" error={err("status")} required>
            <select id="status" name="status" className={input} defaultValue={val("status", employee?.status ?? "PROBATION")} {...aria("status")}>
              {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Cửa hàng chính" name="primaryStoreId" error={err("primaryStoreId")} required>
            <select id="primaryStoreId" name="primaryStoreId" className={input} defaultValue={val("primaryStoreId", employee?.primaryStoreId ?? "")} {...aria("primaryStoreId")}>
              <option value="" disabled>Chọn cửa hàng</option>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">Có thể làm chéo tại</legend>
            <div className="flex flex-wrap gap-3">
              {crossStores.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="crossStoreIds" value={s.id} defaultChecked={checked("crossStoreIds", s.id, employee?.crossStoreIds)} className="size-4 accent-[var(--primary)]" />
                  {s.name}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted">Cửa hàng chính sẽ tự bỏ khỏi danh sách làm chéo.</p>
          </fieldset>
          <Field label="Chức vụ" name="jobTitle" error={err("jobTitle")} required>
            <input id="jobTitle" name="jobTitle" className={input} defaultValue={val("jobTitle", employee?.jobTitle)} placeholder="Ví dụ: Nhân viên phục vụ" {...aria("jobTitle")} />
          </Field>
          <Field label="Quản lý trực tiếp" name="directManagerId">
            <select id="directManagerId" name="directManagerId" className={input} defaultValue={val("directManagerId", employee?.directManagerId ?? "")}>
              <option value="">Chưa chọn</option>
              {managers.filter((m) => m.id !== employee?.id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
          <fieldset className="md:col-span-2">
            <legend className="mb-1.5 text-sm font-medium">Vị trí công việc <span className="text-danger">*</span></legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {positions.map((p) => (
                <label key={p.id} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                  <input type="checkbox" name="positionIds" value={p.id} defaultChecked={checked("positionIds", p.id, employee?.positionIds)} className="size-4 accent-[var(--primary)]" />
                  {p.name}
                </label>
              ))}
            </div>
            {err("positionIds") && <p className="mt-1 text-xs text-danger">{err("positionIds")}</p>}
          </fieldset>
          <Field label="Ca làm mong muốn" name="preferredShifts" hint="Nhân viên tự khai báo lịch rảnh chi tiết ở mục Đăng ký lịch.">
            <input id="preferredShifts" name="preferredShifts" className={input} defaultValue={val("preferredShifts", employee?.preferredShifts)} placeholder="Ví dụ: Ưu tiên ca tối" />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Hợp đồng và lương" subtitle={canSetSalary ? "Chỉ chủ doanh nghiệp sửa được phần lương" : "Hình thức trả lương và mức lương do Chủ doanh nghiệp cập nhật"} />
        <div className="grid gap-4 p-5 md:grid-cols-3">
          <Field label="Loại hợp đồng" name="contractType" error={err("contractType")} required>
            <select id="contractType" name="contractType" className={input} defaultValue={val("contractType", employee?.contractType ?? "")} {...aria("contractType")}>
              <option value="" disabled>Chọn loại hợp đồng</option>
              {Object.entries(CONTRACT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          {canSetSalary && <Field label="Hình thức trả lương" name="payType" error={err("payType")} required>
            <select id="payType" name="payType" className={input} defaultValue={val("payType", salary?.contractSalary ? salary.payType : "")} {...aria("payType")}>
              <option value="" disabled>Chọn hình thức</option>
              {Object.entries(PAY_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>}
          {canSetSalary && (
            <Field label="Mức lương theo hợp đồng (VND)" name="contractSalary" error={err("contractSalary")} hint="Lương giờ: số tiền/giờ. Lương tháng: số tiền/tháng.">
              <input id="contractSalary" name="contractSalary" inputMode="numeric" className={input} defaultValue={val("contractSalary", salary?.contractSalary)} {...aria("contractSalary")} />
            </Field>
          )}
        </div>
      </Card>

      {canNotes && (
        <Card>
          <CardHeader title="Ghi chú nội bộ" subtitle="Nhân viên không nhìn thấy phần này" />
          <div className="p-5">
            <textarea name="internalNotes" rows={3} className={input} defaultValue={val("internalNotes", employee?.internalNotes)} aria-label="Ghi chú nội bộ" />
          </div>
        </Card>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <ButtonLink href={cancelHref} variant="secondary">Hủy</ButtonLink>
        <Button type="submit" disabled={pending}>{pending ? "Đang lưu…" : employee ? "Lưu thay đổi" : "Thêm nhân viên"}</Button>
      </div>
    </form>
  );
}
