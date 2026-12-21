/**
 * Nhập lịch KHÔNG dùng AI: dán chữ (chép từ Notes / Live Text) và tự nhập với ảnh bên cạnh.
 * Hôm nay cố định 18/12/2026 (thứ Sáu) – xem tests/setup.mjs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { repo } from "@/server/repositories";
import * as imports from "@/server/services/ai-schedule/imports";
import { parseScheduleText } from "@/domain/ai-schedule/text-parse";
import type { ImportDraft } from "@/domain/ai-schedule/types";
import { CT, ct, denied, emp, ln, NT, owner, refused } from "./helpers";

const D = "2026-12-29";
const TODAY = "2026-12-18";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const stores = async () => repo.stores.list();
const load = async (id: string) => (await repo.aiImports.imports.get(id))!;
const rows = (d: ImportDraft) => d.days.flatMap((x) => x.rows);
const reviewAll = (d: ImportDraft): ImportDraft => ({ ...d, days: d.days.map((x) => ({ ...x, rows: x.rows.map((r) => ({ ...r, reviewed: true })) })) });
const errors = async (d: ImportDraft) => (await imports.checkDraft(await owner(), d)).filter((x) => x.level === "error").map((x) => x.message);

/* ---------------- Bộ đọc chữ ---------------- */

test("đọc chữ kiểu Notes: ngày, cửa hàng, nhiều khung giờ, kỹ năng, nhiều người cùng giờ, khối giờ; dòng lạ không đoán", async () => {
  const r = parseScheduleText(
    [
      "Thứ 3 29/12",
      "Chicken Talk",
      "- Khoa 10h-14h, 17h-22h",
      "• Linh (thu ngân) 10-14",
      "Ca tối 17h-22h: Duy, Phúc",
      "Ca sáng 9h-13h",
      "Nam",
      "",
      "Net Talk:",
      "Ngân - Gaming 14h–22h",
      "Phúc từ 17h",
      "nhớ mua thêm gà",
    ].join("\n"),
    { today: TODAY, stores: await stores() },
  );
  assert.deepEqual(r.groups.map((g) => [g.work_date, g.store_name]), [[D, "Chicken Talk"], [D, "Net Talk"]]);
  const [chicken, net] = r.groups;
  assert.deepEqual(chicken.assignments.map((a) => [a.employee_name, a.skill, a.shifts.map((s) => `${s.start_at}-${s.end_at}`).join(","), a.needs_review]), [
    ["Khoa", null, "10:00-14:00,17:00-22:00", false],
    ["Linh", "thu ngân", "10:00-14:00", false],
    ["Duy", null, "17:00-22:00", false],
    ["Phúc", null, "17:00-22:00", false],
    ["Nam", null, "09:00-13:00", false],
  ]);
  assert.deepEqual(net.assignments.map((a) => [a.employee_name, a.skill, a.shifts.map((s) => `${s.start_at}-${s.end_at}`).join(","), a.needs_review]), [
    ["Ngân", "Gaming", "14:00-22:00", false],
    ["Phúc", null, "17:00-null", true], // thiếu giờ kết thúc → phải nhập, không đoán
  ]);
  assert.deepEqual(r.unreadable.map((u) => [u.location, u.raw_text]), [["dòng 12", "nhớ mua thêm gà"]]);
});

test("đọc chữ: dùng ngày và cửa hàng mặc định khi chữ không ghi; giờ trước tên; suy ra năm và ngày theo thứ", async () => {
  const all = await stores();
  const a = parseScheduleText("10h-14h: Khoa, Linh\n17:00 - 22:00 Duy", { today: TODAY, defaultDate: D, defaultStoreId: CT, stores: all });
  assert.deepEqual(a.groups.map((g) => [g.work_date, g.store_name, g.assignments.map((x) => x.employee_name).join(",")]), [[D, "Chicken Talk", "Khoa,Linh,Duy"]]);

  // Lịch tháng 1 viết vào tháng 12 là năm sau; "T2" là thứ Hai gần nhất từ hôm nay (thứ Sáu 18/12) → 21/12.
  const b = parseScheduleText("3/1\nKhoa 10-14\nT2 CT\nLinh 10-14\nCN\nDuy 10-14", { today: TODAY, stores: all });
  assert.deepEqual(b.groups.map((g) => [g.work_date, g.store_name]), [["2027-01-03", null], ["2026-12-21", "Chicken Talk"], ["2026-12-20", "Chicken Talk"]]);

  // "10-2" (ý là 14h) không bị đoán: giữ nguyên và yêu cầu xác nhận.
  const c = parseScheduleText("Khoa 10-2", { today: TODAY, defaultDate: D, stores: all });
  assert.equal(c.groups[0].assignments[0].needs_review, true);
  assert.match(c.groups[0].assignments[0].review_reasons[0], /sớm hơn giờ bắt đầu/);

  assert.deepEqual(parseScheduleText("chỉ có chữ thôi\nkhông có giờ", { today: TODAY, stores: all }).groups, []);
});

/* ---------------- Dán chữ: từ đầu đến tạo lịch nháp ---------------- */

test("dán chữ: không cần AI, không lưu ảnh; ghép đúng nhân viên; tạo lịch Nháp, không tự công bố", async () => {
  const boss = await owner();
  const id = await imports.startTextImport(boss, { text: "Thứ 3 29/12\nChicken Talk\nKhoa (PV) 10h-13h, 16h-21h\nDuy - Bếp 8-10", storeId: undefined });
  const imp = await load(id);
  assert.equal(imp.status, "NEEDS_REVIEW");
  assert.equal(imp.model, "text");
  assert.equal(imports.sourceOf(imp.model), "text");
  assert.deepEqual(await repo.aiImports.images.list(id), [], "dán chữ không lưu ảnh");
  assert.ok(imp.imagesPurgedAt, "không có ảnh để tự xóa sau này");
  assert.match(imp.aiResult?.text ?? "", /Khoa \(PV\)/, "giữ nguyên văn chữ đã dán");
  assert.deepEqual(rows(imp.draft).map((r) => [r.employeeId, r.positionId, r.shifts.length, r.needsReview]), [
    ["emp-007", "pos-server", 2, false], ["emp-004", "pos-kitchen", 1, false],
  ]);
  assert.deepEqual(await errors(imp.draft), []);

  const before = (await repo.scheduling.publications.list()).length;
  const r = await imports.confirmImport(boss, id, imp.revision, imp.draft);
  assert.equal(r.assignments, 3);
  const done = await load(id);
  const created = await Promise.all(done.workShiftIds.map((w) => repo.scheduling.workShifts.get(w)));
  assert.ok(created.every((w) => w?.status === "DRAFT"));
  assert.equal((await repo.scheduling.publications.list()).length, before);
  assert.deepEqual((await repo.audit.listFor("schedule_import", id)).map((h) => h.action).sort(), ["CONFIRM", "IMPORT_TEXT"]);
});

test("dán chữ: chữ trống, quá dài hoặc không có dòng nào có giờ thì báo rõ; tên lạ không tạo nhân viên mới", async () => {
  const boss = await owner();
  await assert.rejects(imports.startTextImport(boss, { text: "   " }), /dán lịch/);
  await assert.rejects(imports.startTextImport(boss, { text: "x".repeat(20_001) }), /dài quá/);
  await assert.rejects(imports.startTextImport(boss, { text: "hôm nay đông khách" }), /Không tìm thấy dòng nào/);

  const before = (await repo.employees.list()).length;
  const id = await imports.startTextImport(boss, { text: "Zorro 10-14", date: D, storeId: CT });
  const [row] = rows((await load(id)).draft);
  assert.equal(row.match, "none");
  assert.equal(row.employeeId, undefined);
  assert.equal((await repo.employees.list()).length, before);
  assert.ok((await errors((await load(id)).draft)).length > 0, "phải chọn người trước khi tạo");
});

test("dán chữ: nhân viên không dùng được; quản lý không chọn được cửa hàng không phụ trách", async () => {
  await assert.rejects(imports.startTextImport(await emp(), { text: "Khoa 10-14", date: D }), denied);
  await assert.rejects(imports.startTextImport(await ct(), { text: "Ngân 14-22", date: D, storeId: NT }), denied);
  const id = await imports.startTextImport(await ct(), { text: "Khoa 10-14", date: D, storeId: CT });
  await assert.rejects(imports.getImport(await ln(), id), denied);
});

/* ---------------- Tự nhập, xem ảnh bên cạnh ---------------- */

test("tự nhập: lưu ảnh, không gọi AI, mở bản nháp trống (ngày mai, cửa hàng của quản lý) rồi tạo lịch Nháp", async () => {
  const manager = await ct();
  const id = await imports.startImport(manager, [{ name: "lich.png", bytes: PNG }], "manual");
  const imp = await load(id);
  assert.equal(imp.status, "NEEDS_REVIEW");
  assert.equal(imports.sourceOf(imp.model), "manual");
  assert.equal((await repo.aiImports.images.list(id)).length, 1, "ảnh được giữ để xem bên cạnh");
  await assert.rejects(imports.readImages(manager, id), refused, "không gửi cho AI");
  assert.equal(imp.draft.days.length, 1);
  assert.deepEqual([imp.draft.days[0].date, imp.draft.days[0].storeId, imp.draft.days[0].image], ["2026-12-19", CT, 1]);
  assert.equal(rows(imp.draft).length, 1, "có sẵn một dòng trống để gõ");
  assert.ok((await errors(imp.draft)).length > 0, "dòng trống chưa tạo được");

  const draft = reviewAll(structuredClone(imp.draft));
  draft.days[0].date = D;
  Object.assign(draft.days[0].rows[0], { employeeId: "emp-007", positionId: "pos-server", shifts: [{ id: "a", start: "10:00", end: "14:00", raw: "" }] });
  assert.deepEqual(await errors(draft), []);
  const r = await imports.confirmImport(manager, id, imp.revision, draft);
  assert.equal(r.assignments, 1);
  assert.equal((await load(id)).status, "CONFIRMED");
});

test("tự nhập vẫn kiểm tra ảnh như khi dùng AI: phải có ảnh, đúng định dạng", async () => {
  const boss = await owner();
  await assert.rejects(imports.startImport(boss, [], "manual"), /ít nhất một ảnh/);
  await assert.rejects(imports.startImport(boss, [{ name: "a.txt", bytes: new TextEncoder().encode("hello") }], "manual"), /không phải JPG/);
});
