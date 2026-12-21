/**
 * LỊCH TỪ ẢNH (AI). Dùng bộ đọc ảnh GIẢ trả về đúng dữ liệu mỗi tình huống, nên không gọi AI thật và không tốn phí.
 * Chất lượng đọc chữ viết tay / chữ đánh máy của AI thật được kiểm tra bằng tay theo docs/HUONG-DAN-LICH-TU-ANH.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { repo } from "@/server/repositories";
import * as imports from "@/server/services/ai-schedule/imports";
import { setScheduleReader, type ScheduleReader } from "@/server/services/ai-schedule/reader";
import * as works from "@/server/services/scheduling/work-shifts";
import * as flow from "@/server/services/scheduling/transitions";
import * as req from "@/server/services/scheduling/requests";
import { matchEmployee, matchPosition, matchStore } from "@/domain/ai-schedule/match";
import { parseTime } from "@/domain/ai-schedule/normalize";
import { shiftHours } from "@/domain/scheduling/time";
import type { AiAssignment, AiGroup, AiReading, ImportDraft } from "@/domain/ai-schedule/types";
import type { Employee } from "@/domain/types";
import { CT, ct, denied, emp, LT, ln, NT, owner, refused, user } from "./helpers";

/** Thứ 3 của tuần sau nữa: chưa có lịch nào, không vướng nghỉ phép mẫu. */
const D = "2026-12-29";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

const shift = (start_at: string | null, end_at: string | null, raw_text = `${start_at ?? "?"}-${end_at ?? "?"}`) => ({ start_at, end_at, raw_text });
const person = (employee_name: string, skill: string | null, shifts: ReturnType<typeof shift>[], over: Partial<AiAssignment> = {}): AiAssignment => ({
  employee_name, skill, shifts, confidence: 0.97, needs_review: false, review_reasons: [], raw_text: employee_name, location: "dòng 1", ...over,
});
const group = (store_name: string | null, assignments: AiAssignment[], over: Partial<AiGroup> = {}): AiGroup => ({
  image: 1, work_date: D, date_text: "T3 29/12", store_name, store_text: store_name ?? "", assignments, ...over,
});
const reading = (groups: AiGroup[], over: Partial<AiReading> = {}): AiReading => ({ groups, unreadable: [], image_quality: [{ image: 1, quality: "good", note: "" }], ...over });

const fake = (r: AiReading): ScheduleReader => ({ read: async () => ({ reading: r, model: "ai-gia" }) });
async function analyze(u: Awaited<ReturnType<typeof owner>>, r: AiReading, images = 1) {
  setScheduleReader(fake(r));
  const id = await imports.startImport(u, Array.from({ length: images }, (_, i) => ({ name: `anh-${i + 1}.png`, bytes: PNG })));
  await imports.finishImport(u, id, await imports.readImages(u, id));
  return id;
}
const load = async (id: string) => (await repo.aiImports.imports.get(id))!;
const rows = (d: ImportDraft) => d.days.flatMap((x) => x.rows);
const errors = async (u: Awaited<ReturnType<typeof owner>>, d: ImportDraft) => (await imports.checkDraft(u, d)).filter((x) => x.level === "error").map((x) => x.message);
/** Đánh dấu mọi dòng đã được quản lý kiểm tra. */
const reviewAll = (d: ImportDraft): ImportDraft => ({ ...d, days: d.days.map((x) => ({ ...x, rows: x.rows.map((r) => ({ ...r, reviewed: true })) })) });

/* ---------------- Đọc giờ, ghép tên ---------------- */

test("đọc giờ theo nhiều cách viết và sửa lỗi OCR hay gặp; không đọc được thì để trống", () => {
  const cases: [string, string | null][] = [
    ["10:00", "10:00"], ["10h", "10:00"], ["10h30", "10:30"], ["10g30", "10:30"], ["16.00", "16:00"], ["1030", "10:30"], ["9", "09:00"],
    ["4pm", "16:00"], ["21H", "21:00"], ["1O:3O", "10:30"], ["l0h", "10:00"], ["24:00", "00:00"], ["25:00", null], ["2x:00", null], ["", null],
  ];
  for (const [raw, want] of cases) assert.equal(parseTime(raw), want, raw);
});

test("ghép tên: đúng họ tên, tên gọi, viết tắt, sai chính tả nhẹ; trùng tên thì không tự ghép; không có thì không tạo mới", async () => {
  const all = await repo.employees.list();
  assert.deepEqual(matchEmployee("Lê Hải Khoa", all, CT), { status: "exact", employeeId: "emp-007", candidateIds: ["emp-007"] });
  assert.equal(matchEmployee("le hai khoa", all).employeeId, "emp-007");
  assert.equal(matchEmployee("Khoa", all, CT).status, "short");
  assert.equal(matchEmployee("H. Khoa", all, CT).employeeId, "emp-007");
  assert.equal(matchEmployee("LH Khoa", all, CT).employeeId, "emp-007");
  assert.equal(matchEmployee("Khoa L.", all, CT).employeeId, "emp-007");
  assert.deepEqual([matchEmployee("Kboa", all, CT).status, matchEmployee("Kboa", all, CT).employeeId], ["fuzzy", "emp-007"]);
  assert.equal(matchEmployee("NV0007", all).employeeId, "emp-007");
  assert.equal(matchEmployee("Zorro", all).status, "none");
  // Người đã nghỉ việc không được ghép.
  assert.equal(matchEmployee("Đặng Gia Mai", all).status, "none");

  const twin: Employee = { ...all.find((e) => e.id === "emp-008")!, id: "emp-x", code: "NV9999", fullName: "Phạm Thùy Linh", primaryStoreId: NT, crossStoreIds: [] };
  const twins = [...all, twin];
  const m = matchEmployee("Linh", twins);
  assert.equal(m.status, "ambiguous");
  assert.equal(m.employeeId, undefined);
  // Hai người trùng tên đứng đầu danh sách gợi ý; tên gần giống (Bình) chỉ đứng sau để quản lý tham khảo.
  assert.deepEqual([...m.candidateIds.slice(0, 2)].sort(), ["emp-008", "emp-x"]);
  // Biết cửa hàng thì chỉ còn một người được làm ở đó.
  assert.equal(matchEmployee("Linh", twins, CT).employeeId, "emp-008");
});

test("ghép cửa hàng và vị trí: chỉ chọn khi rõ ràng", async () => {
  const [stores, positions] = [await repo.stores.list(), await repo.positions.list()];
  assert.equal(matchStore(["Chicken Talk"], stores), CT);
  assert.equal(matchStore([null, "chicken"], stores), CT);
  assert.equal(matchStore(["NT"], stores), NT);
  assert.equal(matchStore(["Talk"], stores), undefined);
  assert.equal(matchStore(["Quán mới"], stores), undefined);
  const ctPos = stores.find((s) => s.id === CT)!.positionIds;
  assert.equal(matchPosition("Bếp", positions, ctPos).positionId, "pos-kitchen");
  assert.equal(matchPosition("PV", positions, ctPos).positionId, "pos-server");
  assert.equal(matchPosition("thu ngân", positions, ctPos).positionId, "pos-cashier");
  assert.equal(matchPosition("Gaming", positions, ctPos).positionId, undefined);
  assert.deepEqual(matchPosition("", positions, ctPos, { positionIds: ["pos-server"] }), { positionId: "pos-server", fromProfile: true });
});

/* ---------------- Từ ảnh đến lịch nháp ---------------- */

test("một ảnh ba cửa hàng, một người 2 khung giờ, một người 3 khung giờ: tạo lịch NHÁP, mỗi khung một bản ghi, không tính giờ nghỉ", async () => {
  const boss = await owner();
  const id = await analyze(boss, reading([
    group("Chicken Talk", [
      person("Khoa", "PV", [shift("10:00", "13:00"), shift("16:00", "21:00")]),
      person("Duy", "Bếp", [shift("08:00", "10:00"), shift("11:00", "14:00"), shift("17:00", "21:00")]),
    ]),
    group("Lean Talk", [person("Tâm", "Photobooth", [shift("09:00", "12:00")])]),
    group(null, [person("Ngân", "Gaming", [shift("18:00", "22:00")])], { store_text: "NT" }),
  ]));
  const imp = await load(id);
  assert.equal(imp.status, "NEEDS_REVIEW");
  assert.deepEqual(imp.draft.days.map((d) => d.storeId), [CT, LT, NT]);
  assert.deepEqual(rows(imp.draft).map((r) => [r.employeeId, r.positionId, r.shifts.length, r.needsReview]), [
    ["emp-007", "pos-server", 2, false], ["emp-004", "pos-kitchen", 3, false], ["emp-013", "pos-photobooth", 1, false], ["emp-018", "pos-gaming", 1, false],
  ]);
  assert.deepEqual(await errors(boss, imp.draft), []);

  const before = (await repo.scheduling.publications.list()).length;
  const r = await imports.confirmImport(boss, id, imp.revision, imp.draft);
  assert.equal(r.assignments, 7);
  const done = await load(id);
  assert.equal(done.status, "CONFIRMED");
  assert.equal(done.confirmedBy, boss.id);
  const created = await Promise.all(done.workShiftIds.map((w) => repo.scheduling.workShifts.get(w)));
  assert.ok(created.every((w) => w?.status === "DRAFT"), "mọi ca phải là Nháp");
  assert.equal((await repo.scheduling.publications.list()).length, before, "không được tự công bố");
  // Mỗi khung giờ là một phân công riêng; tổng giờ của Khoa = 3 + 5, không tính 3 giờ nghỉ ở giữa.
  const all = await repo.scheduling.shifts.listBetween(D, D);
  const mine = (await repo.scheduling.assignments.list({ employeeId: "emp-007" })).map((a) => all.find((x) => x.id === a.shiftId)).filter((x) => !!x);
  assert.deepEqual(mine.map((x) => `${x.start}-${x.end}`).sort(), ["10:00-13:00", "16:00-21:00"]);
  assert.equal(mine.reduce((n, x) => n + shiftHours(x), 0), 8);
  assert.equal((await repo.scheduling.assignments.list({ employeeId: "emp-004" })).filter((a) => all.some((x) => x.id === a.shiftId)).length, 3);
  // Lịch sử ghi người nhập, người duyệt và thao tác.
  const view = await imports.getImport(boss, id);
  assert.deepEqual(view.history.map((h) => h.action).sort(), ["ANALYZE", "CONFIRM", "UPLOAD"]);
  assert.equal(view.state.label, "Nháp");
  await assert.rejects(imports.confirmImport(boss, id, done.revision, done.draft), refused);
});

test("tên không có trong hệ thống: cần chọn người, không tạo nhân viên mới", async () => {
  const boss = await owner();
  const count = (await repo.employees.list()).length;
  const id = await analyze(boss, reading([group("Chicken Talk", [person("Zorro", "PV", [shift("10:00", "14:00")])])]));
  const imp = await load(id);
  const [row] = rows(imp.draft);
  assert.deepEqual([row.match, row.employeeId, row.needsReview], ["none", undefined, true]);
  assert.ok((await errors(boss, imp.draft)).some((m) => /chưa chọn nhân viên/.test(m)));
  await assert.rejects(imports.confirmImport(boss, id, imp.revision, imp.draft), /lỗi cần sửa/);
  assert.equal((await repo.employees.list()).length, count);
  // Quản lý chọn người, đánh dấu đã kiểm tra → tạo được.
  const fixed = reviewAll({ ...imp.draft, days: imp.draft.days.map((d) => ({ ...d, rows: d.rows.map((r) => ({ ...r, employeeId: "emp-011", match: "manual" as const })) })) });
  assert.deepEqual(await errors(boss, fixed), []);
  await imports.confirmImport(boss, id, imp.revision, fixed);
});

test("giờ OCR sai, thiếu giờ kết thúc, chữ viết tay độ tin cậy thấp: phải sửa hoặc xác nhận trước khi tạo", async () => {
  const boss = await owner();
  const id = await analyze(boss, reading([group("Chicken Talk", [
    person("Khoa", "PV", [shift("1O:OO", "14h", "1O-14h")]),
    person("Duy", "Bếp", [shift("10:00", null, "từ 10h")]),
    person("Phúc", "PV", [shift("2x:00", "22:00")], { confidence: 0.55, needs_review: true, review_reasons: ["Chữ viết tay khó đọc"] }),
  ])], { image_quality: [{ image: 1, quality: "poor", note: "Ảnh mờ" }], unreadable: [{ image: 1, location: "dòng cuối", raw_text: "???" }] }));
  const imp = await load(id);
  const [khoa, duy, phuc] = rows(imp.draft);
  assert.deepEqual([khoa.shifts[0].start, khoa.shifts[0].end, khoa.needsReview], ["10:00", "14:00", false]);
  assert.deepEqual([duy.shifts[0].start, duy.shifts[0].end, duy.needsReview], ["10:00", "", true]);
  assert.ok(duy.notes.some((n) => /giờ kết thúc/.test(n)));
  assert.deepEqual([phuc.shifts[0].start, phuc.needsReview], ["", true]);
  assert.ok(phuc.notes.includes("Chữ viết tay khó đọc"));

  const issues = await imports.checkDraft(boss, imp.draft);
  const msg = issues.filter((x) => x.level === "error").map((x) => x.message).join("\n");
  assert.match(msg, /Duy.*giờ kết thúc/);
  assert.match(msg, /Phúc.*giờ bắt đầu/);
  assert.match(msg, /cần quản lý kiểm tra/);
  assert.ok(issues.some((x) => x.level === "warning" && /chất lượng thấp/.test(x.message)));
  assert.ok(issues.some((x) => x.level === "warning" && /không đọc được/.test(x.message)));
  // Lỗi gắn đúng dòng để giao diện tô đỏ.
  assert.ok(issues.some((x) => x.rowId === duy.id && x.shiftId === duy.shifts[0].id));

  const fixed = reviewAll({ ...imp.draft, days: imp.draft.days.map((d) => ({ ...d, rows: d.rows.map((r) => ({ ...r, shifts: r.shifts.map((s) => ({ ...s, start: s.start || "18:00", end: s.end || "14:00" })) })) })) });
  assert.deepEqual(await errors(boss, fixed), []);
  await imports.confirmImport(boss, id, imp.revision, fixed);
});

test("trùng giờ: trong cùng bản nháp và với ca đã có đều bị chặn, không ghi gì", async () => {
  const boss = await owner();
  const id = await analyze(boss, reading([group("Chicken Talk", [person("Khoa", "PV", [shift("10:00", "14:00"), shift("13:00", "17:00")])])]));
  const imp = await load(id);
  assert.ok((await errors(boss, imp.draft)).some((m) => /Trùng giờ/.test(m)));
  const shiftsBefore = (await repo.scheduling.workShifts.list()).length;
  await assert.rejects(imports.confirmImport(boss, id, imp.revision, imp.draft), refused);
  assert.equal((await repo.scheduling.workShifts.list()).length, shiftsBefore);

  // Tạo một ca trước, rồi nhập ảnh có giờ đè lên.
  const ok = await analyze(boss, reading([group("Chicken Talk", [person("Khoa", "PV", [shift("10:00", "14:00")])])]));
  await imports.confirmImport(boss, ok, (await load(ok)).revision, (await load(ok)).draft);
  const again = await analyze(boss, reading([group("Chicken Talk", [person("Khoa", "PV", [shift("12:00", "15:00")])])]));
  assert.ok((await errors(boss, (await load(again)).draft)).some((m) => /Trùng giờ với ca 10:00–14:00/.test(m)));
});

test("kỹ năng và cửa hàng được phép làm được đối chiếu; ngày đã qua và nghỉ phép bị chặn", async () => {
  const boss = await owner();
  const id = await analyze(boss, reading([
    group("Chicken Talk", [person("Khoa", "Bếp", [shift("10:00", "14:00")])]),
    group("Net Talk", [person("Duy", "Gaming", [shift("10:00", "14:00")])]),
    group("Chicken Talk", [person("Linh", "PV", [shift("10:00", "14:00")])], { work_date: "2026-12-24" }),
    group("Chicken Talk", [person("Nam", "Đóng gói", [shift("10:00", "14:00")])], { work_date: "2026-12-10" }),
  ]));
  const msg = (await errors(boss, (await load(id)).draft)).join("\n");
  assert.match(msg, /Khoa.*Không phụ trách vị trí Bếp/);
  assert.match(msg, /Duy.*Chưa được phép làm tại cửa hàng này/);
  assert.match(msg, /Linh.*nghỉ phép/);
  assert.match(msg, /10\/12 đã qua/);
});

test("không xác định được ngày hoặc cửa hàng thì quản lý phải chọn", async () => {
  const boss = await owner();
  const id = await analyze(boss, reading([group(null, [person("Khoa", "PV", [shift("10:00", "14:00")])], { work_date: null, date_text: "Thứ 4", store_text: "quán" })]));
  const imp = await load(id);
  assert.deepEqual([imp.draft.days[0].date, imp.draft.days[0].storeId, rows(imp.draft)[0].positionId], ["", undefined, undefined]);
  const msg = (await errors(boss, imp.draft)).join("\n");
  assert.match(msg, /Chưa có ngày làm việc \(ảnh ghi “Thứ 4”\)/);
  assert.match(msg, /Chưa xác định cửa hàng \(ảnh ghi “quán”\)/);
  // Thêm ngày mới bằng tay cũng đi qua cùng bộ kiểm tra.
  const fixed: ImportDraft = reviewAll({ ...imp.draft, days: [{ ...imp.draft.days[0], date: D, storeId: CT, rows: imp.draft.days[0].rows.map((r) => ({ ...r, positionId: "pos-server" })) }, { id: "ngay-moi", date: "2026-12-30", dateText: "", storeId: CT, storeText: "", image: 0, rows: [] }] });
  assert.deepEqual(await errors(boss, fixed), []);
});

test("tải nhiều ảnh: giữ thứ tự; quá số ảnh hoặc không phải ảnh thì từ chối", async () => {
  const boss = await owner();
  const id = await analyze(boss, reading([group("Chicken Talk", [person("Khoa", "PV", [shift("10:00", "14:00")])]), group("Chicken Talk", [person("Duy", "Bếp", [shift("10:00", "14:00")])], { image: 3 })]), 3);
  assert.deepEqual((await repo.aiImports.images.list(id)).map((x) => [x.position, x.mimeType]), [[1, "image/png"], [2, "image/png"], [3, "image/png"]]);
  assert.deepEqual((await load(id)).draft.days.map((d) => d.image), [1, 3]);
  await assert.rejects(imports.startImport(boss, Array.from({ length: 7 }, () => ({ name: "a.png", bytes: PNG }))), /tối đa 6 ảnh/);
  await assert.rejects(imports.startImport(boss, [{ name: "a.png", bytes: new TextEncoder().encode("<html>") }]), /không phải JPG/);
});

test("AI lỗi: lưu trạng thái lỗi và lý do, không tạo gì", async () => {
  const boss = await owner();
  const { ReaderError } = await import("@/server/services/ai-schedule/reader");
  setScheduleReader({ read: async () => { throw new ReaderError("Khóa AI không hợp lệ."); } });
  const id = await imports.startImport(boss, [{ name: "a.png", bytes: PNG }]);
  await imports.finishImport(boss, id, await imports.readImages(boss, id));
  const imp = await load(id);
  assert.deepEqual([imp.status, imp.error], ["FAILED", "Khóa AI không hợp lệ."]);
});

test("sửa bản nháp có lịch sử; hai nơi cùng sửa thì không ghi đè; sau khi tạo vẫn sửa được ca trước khi công bố", async () => {
  const boss = await owner();
  const id = await analyze(boss, reading([group("Chicken Talk", [person("Khoa", "PV", [shift("10:00", "14:00")])])]));
  const imp = await load(id);
  const edited = { ...imp.draft, days: imp.draft.days.map((d) => ({ ...d, rows: d.rows.map((r) => ({ ...r, shifts: [...r.shifts, { id: "them", start: "17:00", end: "20:00", raw: "" }] })) })) };
  const rev = await imports.saveDraft(boss, id, imp.revision, edited);
  await assert.rejects(imports.saveDraft(boss, id, imp.revision, imp.draft), /vừa được lưu ở nơi khác/);
  const edit = (await repo.audit.listFor("schedule_import", id)).find((x) => x.action === "EDIT")!;
  assert.ok(edit.before && edit.after);
  await imports.confirmImport(boss, id, rev, edited);

  // Ca nháp sửa được trong Lịch làm việc, nhân viên chưa thấy cho tới khi chủ công bố.
  const done = await load(id);
  const late = (await Promise.all(done.workShiftIds.map((w) => repo.scheduling.workShifts.get(w)))).find((w) => w?.start === "17:00")!;
  await works.saveWorkShift(boss, { id: late.id, storeId: CT, name: late.name, date: D, start: "17:30", end: "20:00", demand: [{ positionId: "pos-server", headcount: 1 }] });
  const seen = async () => (await req.getMySchedule(await emp(), D, D)).shifts.length;
  assert.equal(await seen(), 0);
  await flow.approveAndPublish(boss, done.workShiftIds, true);
  assert.equal(await seen(), 2);
  assert.equal((await imports.getImport(boss, id)).state.label, "Đã công bố");
});

test("phân quyền: nhân viên không dùng được; quản lý chỉ thấy lần nhập của mình và chỉ tạo lịch cho cửa hàng được giao", async () => {
  const boss = await owner();
  await assert.rejects(imports.startImport(await emp(), [{ name: "a.png", bytes: PNG }]), denied);
  const id = await analyze(boss, reading([group("Chicken Talk", [person("Khoa", "PV", [shift("10:00", "14:00")])])]));
  await assert.rejects(imports.getImport(await ct(), id), denied);
  assert.equal((await imports.listImports(await ct())).length, 0);
  assert.equal((await imports.listImports(boss)).length, 1);

  const mine = await analyze(await ct(), reading([group("Net Talk", [person("Ngân", "Gaming", [shift("10:00", "14:00")])])]));
  const imp = await load(mine);
  assert.ok((await errors(await ct(), imp.draft)).some((m) => /không được giao cửa hàng Net Talk/.test(m)));
  await assert.rejects(imports.confirmImport(await ct(), mine, imp.revision, imp.draft), refused);
  // Quản lý Lean/Net làm được.
  const theirs = await analyze(await ln(), reading([group("Net Talk", [person("Ngân", "Gaming", [shift("10:00", "14:00")])])]));
  await imports.confirmImport(await ln(), theirs, (await load(theirs)).revision, (await load(theirs)).draft);
  assert.equal((await user("u-manager-ln")).role, "MANAGER");
});

test("ảnh gốc: chỉ người được phép xem; tự xóa khi hết hạn lưu, giữ lại kết quả và lịch sử", async () => {
  const boss = await owner();
  const id = await analyze(boss, reading([group("Chicken Talk", [person("Khoa", "PV", [shift("10:00", "14:00")])])]));
  const [image] = await repo.aiImports.images.list(id);
  assert.equal(image.data, undefined, "danh sách không kèm nội dung ảnh");
  assert.ok((await imports.getImage(boss, image.id))?.data);
  await assert.rejects(imports.getImage(await ct(), image.id), denied);

  await repo.aiImports.imports.update(id, { imagesExpireAt: "2020-01-01T00:00:00.000Z" });
  assert.equal(await imports.purgeExpired(), 1);
  assert.equal(await imports.getImage(boss, image.id), undefined);
  const imp = await load(id);
  assert.ok(imp.imagesPurgedAt && imp.aiResult && imp.draft.days.length);
  assert.equal((await repo.aiImports.images.list(id))[0].sha256.length, 64);
  // Xóa ngay theo yêu cầu.
  const other = await analyze(boss, reading([group("Chicken Talk", [])]));
  await imports.purgeImages(boss, other);
  assert.equal(await imports.getImage(boss, (await repo.aiImports.images.list(other))[0].id), undefined);
});
