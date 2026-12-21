/**
 * LỊCH TỪ ẢNH – nghiệp vụ. Mọi hàm tự kiểm tra quyền (schedule.create) và ghi nhật ký (entity "schedule_import").
 *
 * - Ảnh → AI chép lại → bản nháp → quản lý sửa → kiểm tra → ghi vào lịch HIỆN CÓ dưới dạng ca NHÁP.
 * - Không tự công bố: ca tạo ra đi tiếp theo quy trình Gửi duyệt → Duyệt → Công bố của Lịch làm việc.
 * - Không tạo nhân viên mới, không ghi đè ca đã gửi duyệt hoặc đã công bố.
 * - Ảnh gốc chỉ giữ đến imagesExpireAt rồi bị xóa nội dung (xem RETENTION).
 */
import "server-only";
import { createHash } from "node:crypto";
import { repo } from "@/server/repositories";
import { assertCan, PermissionError } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";
import { buildDraft, draftId, planDraft, validateDraft } from "@/domain/ai-schedule/draft";
import { parseScheduleText, TEXT_LIMIT } from "@/domain/ai-schedule/text-parse";
import { isIsoDate } from "@/domain/ai-schedule/normalize";
import type { DraftIssue, ImportDraft, ImportImage, ScheduleImport } from "@/domain/ai-schedule/types";
import { canEditShift, inScope, isWorking, loadContext, logSchedule, SchedulingError, shiftLabel } from "@/server/services/scheduling/core";
import { addAssignment, requireEligible } from "@/server/services/scheduling/schedules";
import { createWorkShift, ensureSchedule } from "@/server/services/scheduling/work-shifts";
import { sameSlot } from "@/domain/scheduling/work-shift";
import { addDays, dayMonth, vnNow, weekStartOf } from "@/domain/scheduling/time";
import type { ScheduleStatus } from "@/domain/scheduling/types";
import { MODEL, ReaderError, scheduleReader } from "./reader";

/** Nguồn của lần nhập, lưu ở cột "model": tên mô hình AI, hoặc một trong hai giá trị dưới đây (không cần AI, không tốn phí). */
export const SOURCE = { text: "text", manual: "manual" } as const;
export type ImportSource = "ai" | "text" | "manual";
export const sourceOf = (model: string): ImportSource => (model === SOURCE.text ? "text" : model === SOURCE.manual ? "manual" : "ai");

const ai = repo.aiImports;
const s = repo.scheduling;
const nowIso = () => new Date().toISOString();
const DAY_MS = 86_400_000;

/** Chính sách lưu ảnh gốc. Đổi bằng biến môi trường, mặc định: chưa xử lý giữ 30 ngày, đã tạo lịch hoặc đã bỏ giữ thêm 7 ngày. */
export const RETENTION = {
  pendingDays: Math.max(1, Number(process.env.AI_IMAGE_RETENTION_DAYS) || 30),
  doneDays: Math.max(0, Number(process.env.AI_IMAGE_KEEP_AFTER_CONFIRM_DAYS ?? 7) || 0),
};
const after = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();

export const LIMITS = { images: 6, bytesPerImage: 5 * 1024 * 1024 };
type ImageMime = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

/** Nhận diện loại ảnh theo nội dung thật, không tin phần đuôi tên file. */
export function sniffImage(bytes: Uint8Array): ImageMime | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => bytes[i + k] === x);
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return "image/gif";
  return null;
}

async function log(user: UserAccount, id: string, action: string, summary: string, before?: unknown, after?: unknown) {
  await repo.audit.add({ actorId: user.id, action, entity: "schedule_import", entityId: id, summary, before, after });
}

/** Chủ xem mọi lần nhập; quản lý xem lần nhập của chính mình. */
async function getOwn(user: UserAccount, id: string): Promise<ScheduleImport> {
  assertCan(user, "schedule.create");
  const imp = await ai.imports.get(id);
  if (!imp) throw new SchedulingError("Không tìm thấy lần nhập lịch này.");
  if (user.role !== "OWNER" && imp.createdBy !== user.id) throw new PermissionError("Bạn chỉ xem được lịch do chính mình tải lên.");
  return imp;
}

async function getEditable(user: UserAccount, id: string, revision: number) {
  const imp = await getOwn(user, id);
  if (imp.status !== "NEEDS_REVIEW") throw new SchedulingError(imp.status === "CONFIRMED" ? "Lịch này đã được tạo. Hãy sửa tiếp trong Lịch làm việc." : "Lần nhập này không còn sửa được.");
  if (imp.revision !== revision) throw new SchedulingError("Bản nháp vừa được lưu ở nơi khác. Hãy tải lại trang để xem bản mới nhất.");
  return imp;
}

/* ---------------- Tải ảnh và phân tích ---------------- */

export interface UploadedImage {
  name: string;
  bytes: Uint8Array;
}

/**
 * Bước 1: kiểm tra và lưu ảnh. Chạy trong giao dịch ngắn.
 * mode "manual": không gửi AI – mở ngay màn hình kiểm tra trống để quản lý tự nhập, ảnh gốc hiện bên cạnh.
 */
export async function startImport(user: UserAccount, files: UploadedImage[], mode: "ai" | "manual" = "ai"): Promise<string> {
  assertCan(user, "schedule.create");
  if (!files.length) throw new SchedulingError("Hãy chọn ít nhất một ảnh.");
  if (files.length > LIMITS.images) throw new SchedulingError(`Mỗi lần chỉ tải tối đa ${LIMITS.images} ảnh.`);
  const checked = files.map((f, i) => {
    const mimeType = sniffImage(f.bytes);
    if (!mimeType) throw new SchedulingError(`Ảnh ${i + 1} không phải JPG, PNG, WEBP hoặc GIF.`);
    if (f.bytes.byteLength > LIMITS.bytesPerImage) throw new SchedulingError(`Ảnh ${i + 1} lớn hơn 5 MB. Hãy chụp lại hoặc chọn ảnh nhỏ hơn.`);
    return { ...f, mimeType };
  });
  await purgeExpired();
  const at = nowIso();
  const manual = mode === "manual";
  const imp = await ai.imports.create({
    createdBy: user.id, createdAt: at, updatedAt: at, status: manual ? "NEEDS_REVIEW" : "ANALYZING", model: manual ? SOURCE.manual : MODEL,
    draft: manual ? await emptyDraft(user) : { days: [], unreadable: [], quality: [] }, revision: 0,
    workShiftIds: [], assignmentIds: [], imagesExpireAt: after(RETENTION.pendingDays),
  });
  for (const [i, f] of checked.entries()) {
    await ai.images.create({
      importId: imp.id, position: i + 1, name: f.name.slice(0, 120) || `Ảnh ${i + 1}`, mimeType: f.mimeType, size: f.bytes.byteLength,
      sha256: createHash("sha256").update(f.bytes).digest("hex"), createdAt: at, data: Buffer.from(f.bytes).toString("base64"),
    });
  }
  await log(user, imp.id, "UPLOAD", manual ? `Tải lên ${checked.length} ảnh lịch để tự nhập (không dùng AI)` : `Tải lên ${checked.length} ảnh lịch để AI đọc`);
  return imp.id;
}

/** Lựa chọn cho màn hình nhập: cửa hàng mình phụ trách và ngày mặc định (ngày mai). */
export async function uploadOptions(user: UserAccount) {
  assertCan(user, "schedule.create");
  const stores = (await repo.stores.list()).filter((x) => x.active && inScope(user, x.id));
  return { stores: stores.map((x) => ({ id: x.id, name: x.name })), tomorrow: addDays(vnNow().date, 1) };
}

/** Bản nháp trống cho cách tự nhập: một ngày (ngày mai), chọn sẵn cửa hàng nếu quản lý chỉ phụ trách một nơi. */
async function emptyDraft(user: UserAccount): Promise<ImportDraft> {
  const stores = (await repo.stores.list()).filter((x) => x.active && inScope(user, x.id));
  return {
    days: [{ id: draftId(), date: addDays(vnNow().date, 1), dateText: "", storeId: stores.length === 1 ? stores[0].id : undefined, storeText: "", image: 1,
      rows: [{ id: draftId(), nameText: "", match: "manual", candidateIds: [], skillText: "", shifts: [{ id: draftId(), start: "", end: "", raw: "" }], confidence: 1, needsReview: false, reviewed: false, notes: [], rawText: "", location: "" }] }],
    unreadable: [], quality: [],
  };
}

/**
 * Dán chữ (chép từ Notes hoặc chép chữ trong ảnh bằng Live Text): đọc theo quy tắc ngay trên máy chủ, không dùng AI.
 * Không lưu ảnh nào. Chữ gốc được giữ trong kết quả đọc để đối chiếu.
 */
export async function startTextImport(user: UserAccount, input: { text: string; date?: string; storeId?: string }): Promise<string> {
  assertCan(user, "schedule.create");
  const text = input.text.trim();
  if (!text) throw new SchedulingError("Hãy dán lịch vào ô chữ.");
  if (text.length > TEXT_LIMIT) throw new SchedulingError(`Chữ dài quá ${TEXT_LIMIT.toLocaleString("vi-VN")} ký tự. Hãy chia làm nhiều lần.`);
  if (input.storeId && !inScope(user, input.storeId)) throw new PermissionError("Bạn không phụ trách cửa hàng này.");
  const today = vnNow().date;
  const [employees, stores, positions] = await Promise.all([repo.employees.list(), repo.stores.list(), repo.positions.list()]);
  const started = Date.now();
  const reading = parseScheduleText(text, { today, defaultDate: input.date, defaultStoreId: input.storeId, stores });
  const rows = reading.groups.reduce((n, g) => n + g.assignments.length, 0);
  if (!rows) {
    throw new SchedulingError("Không tìm thấy dòng nào có tên và giờ làm. Mỗi dòng nên có dạng “Khoa 10h-14h, 17h-22h” hoặc “10h-14h: Khoa, Linh”.");
  }
  const draft = buildDraft(reading, { employees, stores, positions });
  await purgeExpired();
  const at = nowIso();
  const imp = await ai.imports.create({
    createdBy: user.id, createdAt: at, updatedAt: at, status: "NEEDS_REVIEW", model: SOURCE.text, aiResult: { ...reading, text }, draft, revision: 0,
    analyzedAt: at, durationMs: Date.now() - started, workShiftIds: [], assignmentIds: [], imagesExpireAt: at, imagesPurgedAt: at,
  });
  const review = draft.days.reduce((n, d) => n + d.rows.filter((r) => r.needsReview).length, 0);
  await log(user, imp.id, "IMPORT_TEXT", `Dán chữ lịch: đọc được ${draft.days.length} ngày, ${rows} dòng; ${review} dòng cần xác nhận; ${reading.unreadable.length} dòng không hiểu`);
  return imp.id;
}

/** Bước 2: gửi ảnh cho AI. Chạy NGOÀI giao dịch vì có thể mất cả phút. */
export async function readImages(user: UserAccount, id: string) {
  const imp = await getOwn(user, id);
  if (imp.status !== "ANALYZING") throw new SchedulingError("Lần nhập này đã được phân tích.");
  const [list, stores, positions] = await Promise.all([ai.images.list(id), repo.stores.list(), repo.positions.list()]);
  const images = (await Promise.all(list.map((x) => ai.images.get(x.id)))).filter((x): x is ImportImage => !!x?.data);
  const started = Date.now();
  try {
    const result = await scheduleReader().read({
      images: images.map((x) => ({ mimeType: x.mimeType, base64: x.data! })),
      today: vnNow().date,
      stores: stores.filter((x) => x.active).map((x) => ({ name: x.name, code: x.code })),
      positions: positions.filter((p) => p.active).map((p) => p.name),
    });
    return { ok: true as const, ...result, durationMs: Date.now() - started };
  } catch (e) {
    if (e instanceof ReaderError) return { ok: false as const, error: e.message, durationMs: Date.now() - started };
    console.error("Lỗi khi AI đọc ảnh", e);
    return { ok: false as const, error: "Có lỗi khi AI đọc ảnh. Hãy thử lại.", durationMs: Date.now() - started };
  }
}

/** Bước 3: lưu kết quả và dựng bản nháp (đối chiếu tên, cửa hàng, vị trí). Chạy trong giao dịch ngắn. */
export async function finishImport(user: UserAccount, id: string, result: Awaited<ReturnType<typeof readImages>>) {
  const imp = await getOwn(user, id);
  if (imp.status !== "ANALYZING") throw new SchedulingError("Lần nhập này đã được phân tích.");
  const at = nowIso();
  if (!result.ok) {
    await ai.imports.update(id, { status: "FAILED", error: result.error, analyzedAt: at, durationMs: result.durationMs, updatedAt: at, imagesExpireAt: after(RETENTION.doneDays) });
    await log(user, id, "ANALYZE_FAILED", `AI không đọc được ảnh: ${result.error}`);
    return;
  }
  const [employees, stores, positions] = await Promise.all([repo.employees.list(), repo.stores.list(), repo.positions.list()]);
  const draft = buildDraft(result.reading, { employees, stores, positions });
  await ai.imports.update(id, { status: "NEEDS_REVIEW", model: result.model, aiResult: result.reading, draft, analyzedAt: at, durationMs: result.durationMs, updatedAt: at });
  const rows = draft.days.reduce((n, d) => n + d.rows.length, 0);
  const review = draft.days.reduce((n, d) => n + d.rows.filter((r) => r.needsReview).length, 0);
  await log(user, id, "ANALYZE", `AI đọc được ${draft.days.length} ngày, ${rows} dòng; ${review} dòng cần xác nhận (${Math.round(result.durationMs / 1000)} giây)`);
}

/* ---------------- Xem, kiểm tra, lưu nháp ---------------- */

/** Danh sách nhân viên, cửa hàng, vị trí để chọn khi sửa. Quản lý chỉ thấy người của cửa hàng được giao. */
async function pickers(user: UserAccount) {
  const [employees, stores, positions] = await Promise.all([repo.employees.list(), repo.stores.list(), repo.positions.list()]);
  const mine = (ids: string[]) => ids.some((x) => inScope(user, x));
  return {
    employees: employees
      .filter((e) => !e.removal && e.status !== "RESIGNED" && mine([e.primaryStoreId, ...e.crossStoreIds]))
      .map((e) => ({ id: e.id, code: e.code, name: e.fullName, storeIds: [e.primaryStoreId, ...e.crossStoreIds], positionIds: e.positionIds, working: isWorking(e) })),
    stores: stores.filter((x) => x.active && inScope(user, x.id)).map((x) => ({ id: x.id, name: x.name, color: x.color, positionIds: x.positionIds })),
    positions: positions.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name })),
  };
}
export type ImportPickers = Awaited<ReturnType<typeof pickers>>;

/** Kiểm tra bản nháp với dữ liệu lịch hiện tại. Không ghi gì. */
export async function checkDraft(user: UserAccount, draft: ImportDraft): Promise<DraftIssue[]> {
  assertCan(user, "schedule.create");
  const today = vnNow().date;
  const dates = draft.days.map((d) => d.date).filter((d) => isIsoDate(d)).sort();
  const { ctx } = await loadContext(dates[0] ?? today, dates.at(-1) ?? today);
  return validateDraft(draft, { ctx, stores: await repo.stores.list(), today, inScope: (id) => inScope(user, id) });
}

/** Trạng thái hiện tại của các ca đã tạo từ lần nhập này. */
async function shiftState(imp: ScheduleImport) {
  const works = (await Promise.all(imp.workShiftIds.map((id) => s.workShifts.get(id)))).filter((w) => !!w);
  const count = (...st: ScheduleStatus[]) => works.filter((w) => st.includes(w.status)).length;
  const label = !imp.workShiftIds.length ? "" : !works.length ? "Ca đã bị xóa" : count("PUBLISHED") === works.length ? "Đã công bố" : count("PUBLISHED") ? "Công bố một phần" : count("PENDING_APPROVAL", "APPROVED") ? "Chờ duyệt" : "Nháp";
  return { label, total: works.length, published: count("PUBLISHED"), weeks: [...new Set(works.map((w) => `${w.storeId}|${weekStartOf(w.date)}`))].map((k) => ({ storeId: k.split("|")[0], weekStart: k.split("|")[1] })) };
}

export async function getImport(user: UserAccount, id: string) {
  const imp = await getOwn(user, id);
  const [images, refs, history, users, state] = await Promise.all([ai.images.list(id), pickers(user), repo.audit.listFor("schedule_import", id), repo.users.list(), shiftState(imp)]);
  const issues = imp.status === "NEEDS_REVIEW" ? await checkDraft(user, imp.draft) : [];
  const nameOf = (uid?: string) => users.find((u) => u.id === uid)?.displayName ?? "";
  return {
    import: { ...imp, aiResult: undefined, source: sourceOf(imp.model), createdByName: nameOf(imp.createdBy), confirmedByName: nameOf(imp.confirmedBy) },
    aiResult: imp.aiResult,
    images: images.map(({ id: imageId, position, name, mimeType, size, purgedAt }) => ({ id: imageId, position, name, mimeType, size, purgedAt })),
    refs,
    issues,
    state,
    history: history.map((h) => ({ id: h.id, at: h.at, action: h.action, summary: h.summary, by: nameOf(h.actorId) })),
  };
}
export type ImportView = Awaited<ReturnType<typeof getImport>>;

export async function saveDraft(user: UserAccount, id: string, revision: number, draft: ImportDraft) {
  const imp = await getEditable(user, id, revision);
  await ai.imports.update(id, { draft, revision: imp.revision + 1, updatedAt: nowIso() });
  await log(user, id, "EDIT", "Sửa bản nháp lịch", imp.draft, draft);
  return imp.revision + 1;
}

/* ---------------- Tạo lịch nháp ---------------- */

/**
 * Kiểm tra toàn bộ rồi mới ghi. Mỗi khung giờ là một phân công riêng trong ca làm có đúng giờ đó,
 * nên giờ nghỉ giữa hai khung không bao giờ được tính là giờ làm. Ca tạo ra luôn ở trạng thái Nháp.
 * Phải chạy trong repo.atomic: lỗi giữa chừng thì không có gì được ghi.
 */
export async function confirmImport(user: UserAccount, id: string, revision: number, draft: ImportDraft) {
  const imp = await getEditable(user, id, revision);
  const issues = (await checkDraft(user, draft)).filter((x) => x.level === "error");
  if (issues.length) {
    throw new SchedulingError(`Còn ${issues.length} lỗi cần sửa trước khi tạo lịch: ${issues.slice(0, 3).map((x) => x.message).join(" ")}${issues.length > 3 ? " …" : ""}`);
  }
  const plan = planDraft(draft).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  if (!plan.length) throw new SchedulingError("Chưa có khung giờ nào để tạo lịch.");
  const { ctx } = await loadContext(plan[0].date, plan.at(-1)!.date);
  const workIds = new Set<string>();
  const assignmentIds: string[] = [];
  const perSchedule = new Map<string, number>();

  for (const p of plan) {
    const schedule = await ensureSchedule(user, p.storeId, weekStartOf(p.date));
    const sameDay = await s.workShifts.list({ storeId: p.storeId, date: p.date });
    // Dùng lại ca nháp có đúng giờ; ca đã gửi duyệt hoặc đã công bố thì không đụng tới, tạo ca nháp mới bên cạnh.
    let work = sameDay.find((w) => w.start === p.start && w.end === p.end && canEditShift(w));
    if (!work) {
      let name = `Ca ${p.start}–${p.end}`;
      for (let n = 2; sameDay.some((w) => sameSlot(w, { name, date: p.date, start: p.start, end: p.end })); n++) name = `Ca ${p.start}–${p.end} (${n})`;
      work = await createWorkShift(schedule, { name, date: p.date, start: p.start, end: p.end, templateId: undefined }, []);
    }
    let [row] = await s.shifts.list({ workShiftId: work.id, positionId: p.positionId });
    if (!row) row = await s.shifts.create({ workShiftId: work.id, positionId: p.positionId, headcount: 1 });
    else {
      const taken = (await s.assignments.list({ shiftId: row.id })).length;
      if (taken >= row.headcount) row = await s.shifts.update(row.id, { headcount: taken + 1 });
    }
    const e = requireEligible(ctx, row, p.employeeId);
    const a = await addAssignment(user, ctx, row, e.id, "MANUAL");
    assignmentIds.push(a.id);
    workIds.add(work.id);
    perSchedule.set(schedule.id, (perSchedule.get(schedule.id) ?? 0) + 1);
  }

  for (const [scheduleId, n] of perSchedule) await logSchedule(user, scheduleId, "AI_IMPORT", `Nhập ${n} lượt từ ảnh lịch (lần nhập ${id}). Ca ở trạng thái Nháp, chưa công bố.`);
  const at = nowIso();
  await ai.imports.update(id, {
    status: "CONFIRMED", draft, revision: imp.revision + 1, confirmedBy: user.id, confirmedAt: at, updatedAt: at,
    workShiftIds: [...workIds], assignmentIds, imagesExpireAt: after(RETENTION.doneDays),
  });
  await log(user, id, "CONFIRM", `Tạo ${assignmentIds.length} lượt làm việc (${workIds.size} ca nháp): ${plan.slice(0, 5).map((p) => shiftLabel({ name: "", date: p.date, start: p.start, end: p.end }).trim()).join(", ")}${plan.length > 5 ? "…" : ""}`, imp.draft, draft);
  return { assignments: assignmentIds.length, workShifts: workIds.size, first: plan[0] };
}

export async function discardImport(user: UserAccount, id: string) {
  const imp = await getOwn(user, id);
  if (imp.status === "CONFIRMED") throw new SchedulingError("Lịch đã được tạo. Muốn bỏ thì xóa ca trong Lịch làm việc.");
  if (imp.status === "DISCARDED") return;
  await ai.imports.update(id, { status: "DISCARDED", updatedAt: nowIso(), imagesExpireAt: after(RETENTION.doneDays) });
  await log(user, id, "DISCARD", "Bỏ lần nhập lịch này");
}

/* ---------------- Ảnh gốc và chính sách lưu trữ ---------------- */

/** Ảnh gốc để xem bên cạnh dữ liệu. Trả về undefined nếu đã bị xóa theo chính sách lưu trữ. */
export async function getImage(user: UserAccount, imageId: string) {
  const image = await ai.images.get(imageId);
  if (!image) return undefined;
  await getOwn(user, image.importId);
  return image.data ? image : undefined;
}

export async function purgeImages(user: UserAccount, id: string) {
  const imp = await getOwn(user, id);
  if (imp.status === "ANALYZING") throw new SchedulingError("AI đang đọc ảnh, hãy chờ xong rồi xóa.");
  const at = nowIso();
  const n = await ai.images.purge(id, at);
  await ai.imports.update(id, { imagesPurgedAt: at, updatedAt: at });
  await log(user, id, "PURGE_IMAGES", `Xóa ${n} ảnh gốc theo yêu cầu`);
}

/** Xóa nội dung ảnh đã hết hạn lưu. Gọi mỗi khi có người tải ảnh hoặc mở lịch sử, nên không cần chạy nền. */
export async function purgeExpired(now = nowIso()) {
  let n = 0;
  for (const imp of await ai.imports.list()) {
    if (imp.imagesPurgedAt || imp.imagesExpireAt > now || imp.status === "ANALYZING") continue;
    n += await ai.images.purge(imp.id, now);
    await ai.imports.update(imp.id, { imagesPurgedAt: now, updatedAt: now });
    await repo.audit.add({ actorId: imp.createdBy, action: "PURGE_IMAGES", entity: "schedule_import", entityId: imp.id, summary: "Tự xóa ảnh gốc khi hết hạn lưu trữ" });
  }
  return n;
}

/* ---------------- Lịch sử ---------------- */

export async function listImports(user: UserAccount) {
  assertCan(user, "schedule.create");
  await purgeExpired();
  const [all, users, stores] = await Promise.all([ai.imports.list(), repo.users.list(), repo.stores.list()]);
  const mine = all.filter((x) => user.role === "OWNER" || x.createdBy === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return Promise.all(mine.map(async (x) => {
    const dates = [...new Set(x.draft.days.map((d) => d.date).filter(Boolean))].sort();
    return {
      id: x.id, createdAt: x.createdAt, status: x.status, error: x.error, source: sourceOf(x.model),
      createdBy: users.find((u) => u.id === x.createdBy)?.displayName ?? "",
      confirmedBy: users.find((u) => u.id === x.confirmedBy)?.displayName ?? "",
      confirmedAt: x.confirmedAt, durationMs: x.durationMs,
      stores: [...new Set(x.draft.days.map((d) => stores.find((st) => st.id === d.storeId)?.name ?? "").filter(Boolean))],
      dates: dates.length ? `${dayMonth(dates[0])}${dates.length > 1 ? ` – ${dayMonth(dates.at(-1)!)}` : ""}` : "",
      rows: x.draft.days.reduce((n, d) => n + d.rows.length, 0),
      review: x.draft.days.reduce((n, d) => n + d.rows.filter((r) => r.needsReview && !r.reviewed).length, 0),
      imagesGone: !!x.imagesPurgedAt,
      shifts: (await shiftState(x)).label,
    };
  }));
}
export type ImportListItem = Awaited<ReturnType<typeof listImports>>[number];

