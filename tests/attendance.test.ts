import { test } from "node:test";
import assert from "node:assert/strict";
import { repo } from "@/server/repositories";
import { closeSession, currentQr, openSession, phoneOrigin, tokenAt } from "@/server/services/attendance/qr";
import { adjustAttendance, getAttendance, getMyAttendance, loadVisits, saveAttendanceSettings } from "@/server/services/attendance/records";
import { deviceName } from "@/domain/device";
import { openScan, submitScan } from "@/server/services/attendance/scan";
import { resolveTimes, shiftKey, vnMinutes } from "@/domain/attendance/record";
import { adjustSchema } from "@/domain/attendance/schemas";
import { addDays, vnNow } from "@/domain/scheduling/time";
import type { AttendanceQrSession } from "@/domain/attendance/types";
import type { UserAccount } from "@/domain/types";
import { ct, CT, denied, emp, ln, NT, owner, refused, user } from "./helpers";

const DAY = "2026-12-30";
const ms = (date: string, time: string) => Date.parse(`${date}T${time}:00+07:00`);
const ME = "emp-007";

/** Công bố các ca riêng cho bài kiểm tra: [mã, cửa hàng, giờ bắt đầu, giờ kết thúc]. */
let weeks = 0;
async function publish(shifts: [string, string, string, string][], date = DAY, employeeIds = [ME]) {
  const stamp = new Date().toISOString();
  const weekStart = addDays("2031-01-06", 7 * weeks++);
  const { id: scheduleId } = await repo.scheduling.schedules.create({ storeId: CT, weekStart, revision: 1, createdAt: stamp, updatedAt: stamp });
  await repo.scheduling.publications.create({
    scheduleId, storeId: CT, weekStart, revision: 1, publishedBy: "u-owner", publishedAt: new Date().toISOString(),
    shifts: shifts.map(([id, storeId, start, end]) => ({ id, workShiftId: id, storeId, positionId: "pos-server", name: `Ca ${id}`, date, start, end, headcount: 1, employeeIds })),
  });
  return scheduleId;
}
/** Màn hình QR mở sẵn cả ngày kiểm tra. */
async function screen(storeId = CT, date = DAY): Promise<AttendanceQrSession> {
  const s = await openSession(await owner(), storeId);
  return repo.attendance.sessions.update(s.id, { openedAt: new Date(ms(date, "00:00")).toISOString(), expiresAt: new Date(ms(addDays(date, 2), "00:00")).toISOString() });
}
async function scan(u: UserAccount, s: AttendanceQrSession, time: string, kind?: "CHECK_IN" | "CHECK_OUT", date = DAY) {
  const now = ms(date, time);
  const view = await openScan(u, tokenAt(s, now), now);
  const o = kind ? view.options.find((x) => x.kind === kind)! : view.options[0];
  await submitScan(u, { ticket: view.ticket, kind: o.kind, key: o.key }, "Máy thử", now + 5000);
  return o;
}
const visits = async (time: string, date = DAY, who = ME) => (await loadVisits(DAY, DAY, who, ms(date, time))).visits;

test("quét đúng QR: vào ca, ra ca; giờ máy chủ; ngoài khung ca vẫn được tính", async () => {
  await publish([["a", CT, "08:00", "14:00"]]);
  const [u, s] = [await emp(), await screen()];
  assert.deepEqual((await visits("08:30"))[0].statuses, ["NOT_IN"]);
  assert.equal((await scan(u, s, "07:40")).kind, "CHECK_IN");
  const [open] = await visits("09:00");
  assert.deepEqual([open.open, open.paid, open.statuses], [true, 0, ["IN"]]);
  assert.equal((await scan(u, s, "14:25")).kind, "CHECK_OUT");
  const [v] = await visits("15:00");
  assert.deepEqual([v.paid, v.settled, v.statuses], [6 * 60 + 45, true, ["DONE"]]);
  const [first] = await repo.attendance.events.list({ employeeId: ME });
  assert.deepEqual([first.storeId, first.shiftId, first.serverTime], [CT, "a", new Date(ms(DAY, "07:40") + 5000).toISOString()]);
});

test("QR hết hạn, bị sửa, phiên đã đóng, phiếu của người khác đều bị từ chối", async () => {
  await publish([["a", CT, "08:00", "14:00"]]);
  const [u, s] = [await emp(), await screen()];
  const now = ms(DAY, "08:00");
  const token = tokenAt(s, now);
  await openScan(u, token, now + 35_000);
  await assert.rejects(openScan(u, token, now + 61_000), /hết hạn/);
  const [id, slot, sig] = token.split(".");
  for (const bad of [`${id}.${Number(slot) + 1}.${sig}`, `qr-999.${slot}.${sig}`, `${id}.${slot}.${sig.slice(0, -1)}`, "x", "a.b.c.d"]) await assert.rejects(openScan(u, bad, now), refused);
  const view = await openScan(u, token, now);
  const input = { ticket: view.ticket, kind: "CHECK_IN" as const, key: view.options[0].key };
  await assert.rejects(submitScan(await user("u-emp-8"), input, "", now), refused);
  await assert.rejects(submitScan(u, input, "", now + 121_000), /hết hạn/);
  await assert.rejects(submitScan(u, { ...input, key: "shift:khac:emp-008" }, "", now), refused);
  await closeSession(await ct(), CT);
  await assert.rejects(submitScan(u, input, "", now), /đã đóng/);
  assert.equal((await repo.attendance.events.list()).length, 0);
});

test("QR của cửa hàng khác: ghi đúng cửa hàng của QR, là ngoài lịch, không tính vào ca kia", async () => {
  await publish([["a", CT, "08:00", "14:00"]]);
  const o = await scan(await emp(), await screen(NT), "08:00");
  assert.equal(o.key, null);
  const list = await visits("09:00");
  const extra = list.find((v) => !v.shiftId)!;
  assert.deepEqual([extra.storeId, extra.statuses], [NT, ["OFF_SCHEDULE", "IN"]]);
  assert.equal(list.find((v) => v.shiftId === "a")!.in, null);
});

test("quét nhiều lần và bấm nút hai lần cùng lúc không tạo trùng", async () => {
  await publish([["a", CT, "08:00", "14:00"]]);
  const [u, s] = [await emp(), await screen()];
  const now = ms(DAY, "08:00");
  const view = await openScan(u, tokenAt(s, now), now);
  const input = { ticket: view.ticket, kind: "CHECK_IN" as const, key: view.options[0].key };
  const r = await Promise.allSettled([submitScan(u, input, "", now), submitScan(u, input, "", now), submitScan(u, input, "", now)]);
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  await assert.rejects(openScan(u, tokenAt(s, now), now), /đã dùng/);
  assert.equal((await repo.attendance.events.list({ employeeId: ME })).length, 1);
  // Quét mã mới ngay sau đó: chỉ còn lựa chọn ra ca, và được hỏi lại vì ca chưa hết.
  const again = await openScan(u, tokenAt(s, now + 60_000), now + 60_000);
  assert.deepEqual(again.options.map((o) => [o.kind, o.early]), [["CHECK_OUT", true]]);
});

test("thiếu check-in, thiếu check-out, vắng: cần xác nhận và chưa tính giờ", async () => {
  await publish([["a", CT, "08:00", "14:00"]]);
  const [u, s] = [await emp(), await screen()];
  assert.deepEqual((await visits("14:00"))[0].statuses, ["NOT_IN", "NEEDS_CHECK"]);
  await scan(u, s, "13:55", "CHECK_OUT");
  let [v] = await visits("15:00");
  assert.deepEqual([v.paid, v.statuses], [0, ["MISSING_IN", "NEEDS_CHECK"]]);
  await publish([["b", CT, "16:00", "20:00"]]);
  await scan(u, s, "16:20");
  v = (await visits("20:30")).find((x) => x.shiftId === "b")!;
  assert.deepEqual(v.statuses, ["IN", "LATE"]);
  v = (await visits("03:00", addDays(DAY, 1))).find((x) => x.shiftId === "b")!;
  assert.deepEqual([v.paid, v.statuses], [0, ["MISSING_OUT", "NEEDS_CHECK", "LATE"]]);
});

test("nhiều ca trong ngày: ca liền nhau quét một lần vào một lần ra, ca rời tính riêng, không tính trùng", async () => {
  await publish([["a", CT, "08:00", "14:00"], ["b", CT, "14:00", "18:00"], ["c", CT, "19:00", "22:00"]]);
  const [u, s] = [await emp(), await screen()];
  await scan(u, s, "08:00");
  assert.deepEqual((await visits("15:00")).map((v) => v.statuses[0]), ["IN", "IN", "NOT_IN"]);
  assert.equal((await scan(u, s, "18:10")).name, "Ca b");
  await scan(u, s, "19:00");
  await scan(u, s, "21:30");
  const all = await visits("23:00");
  assert.deepEqual(all.map((v) => v.paid), [360, 250, 150]);
  assert.deepEqual(all[2].statuses, ["DONE", "EARLY"]);
  // Tổng bằng đúng thời gian có mặt: 08:00–18:10 và 19:00–21:30.
  assert.equal(all.reduce((n, v) => n + v.paid, 0), 610 + 150);
});

test("làm chéo cửa hàng trong ngày: mỗi nơi một lượt; quên ra ca ở nơi trước thì lượt đó cần xác nhận", async () => {
  await publish([["a", CT, "08:00", "12:00"], ["b", NT, "13:00", "17:00"]]);
  const [u, chicken, net] = [await emp(), await screen(CT), await screen(NT)];
  await scan(u, chicken, "08:00");
  await scan(u, net, "13:00");
  let all = await visits("13:30");
  assert.deepEqual(all.map((v) => [v.storeId, v.statuses[0]]), [[CT, "MISSING_OUT"], [NT, "IN"]]);
  await scan(u, net, "17:00");
  all = await visits("18:00");
  assert.deepEqual(all.map((v) => v.paid), [0, 240]);
});

test("ca qua đêm tính theo ngày bắt đầu; quên ra ca hôm trước không cộng dồn sang hôm sau", async () => {
  await publish([["n", CT, "22:00", "06:00"]]);
  await publish([["m", CT, "08:00", "12:00"]], addDays(DAY, 1));
  const [u, s] = [await emp(), await screen()];
  await scan(u, s, "22:00");
  const next = addDays(DAY, 1);
  const now = ms(next, "07:50");
  // Đã tới giờ ca sáng mà ca đêm chưa ra: nhân viên được chọn.
  assert.deepEqual((await openScan(u, tokenAt(s, now), now)).options.map((o) => [o.kind, o.name]), [["CHECK_IN", "Ca m"], ["CHECK_OUT", "Ca n"]]);
  await scan(u, s, "06:05", undefined, next);
  const [v] = await visits("09:00", next);
  assert.deepEqual([v.date, v.paid], [DAY, 485]);
});

test("vào ngoài lịch rồi quên ra: tới giờ ca chính vẫn vào ca được, không bị cộng dồn giờ", async () => {
  await publish([["a", CT, "14:00", "18:00"]]);
  const [u, s] = [await emp(), await screen()];
  assert.equal((await scan(u, s, "07:00")).key, null);
  assert.equal((await scan(u, s, "13:55", "CHECK_IN")).key, shiftKey("a", ME));
  await scan(u, s, "18:00");
  const all = await visits("19:00");
  assert.deepEqual(all.map((v) => [v.statuses.join(), v.paid]), [["OFF_SCHEDULE,MISSING_OUT,NEEDS_CHECK", 0], ["DONE", 245]]);
});

test("đổi lịch sau khi đã quét: lần quét và giờ theo lịch lúc quét vẫn còn", async () => {
  const scheduleId = await publish([["a", CT, "08:00", "14:00"]]);
  const [u, s] = [await emp(), await screen()];
  await scan(u, s, "08:00");
  const [p] = (await repo.scheduling.publications.list()).filter((x) => x.scheduleId === scheduleId);
  await repo.scheduling.publications.create({ scheduleId: p.scheduleId, storeId: p.storeId, weekStart: p.weekStart, revision: 2, publishedBy: p.publishedBy, publishedAt: p.publishedAt, shifts: [] });
  const [v] = await visits("09:00");
  assert.deepEqual([v.name, v.planned![1] - v.planned![0], v.open], ["Ca a", 360, true]);
});

test("quản lý sửa giờ trực tiếp: đúng cửa hàng, không sửa của mình, bắt buộc lý do, giữ lần quét gốc, có nhật ký và báo nhân viên", async () => {
  const today = vnNow().date; // 10:00 trong bộ kiểm thử
  await publish([["a", CT, "05:00", "09:00"], ["b", CT, "09:00", "18:00"]], today);
  const s = await screen(CT, today);
  await scan(await emp(), s, "05:10", undefined, today);
  const key = shiftKey("a", ME);
  const input = { key, absent: false, start: "05:00", end: "08:50", reason: "Máy quét lỗi" };
  for (const u of [await ln(), await emp()]) await assert.rejects(adjustAttendance(u, input), denied);
  await assert.rejects(adjustAttendance({ ...(await ct()), employeeId: ME }, input), denied);
  assert.equal(adjustSchema.safeParse({ ...input, reason: " " }).success, false);
  await assert.rejects(adjustAttendance(await ct(), { ...input, end: "" }), /giờ ra/);
  await assert.rejects(adjustAttendance(await ct(), { ...input, key: shiftKey("khong-co", ME) }), refused);
  await adjustAttendance(await ct(), input);
  const row = async () => (await getAttendance(await ct(), today, today)).find((r) => r.key === key)!;
  let r = await row();
  assert.deepEqual([r.in, r.out, r.paidMinutes, r.scans.map((x) => x.time)], ["05:00", "08:50", 230, ["05:10"]]);
  assert.match(r.edits[0].before, /05:10 – trống/);
  // Giờ chồng lên lượt khác, hoặc ở tương lai, bị từ chối.
  await assert.rejects(adjustAttendance(await ct(), { ...input, key: shiftKey("b", ME), start: "08:30", end: "09:30" }), /trùng/);
  await assert.rejects(adjustAttendance(await ct(), { ...input, key: shiftKey("b", ME), start: "09:00", end: "11:00" }), /tương lai/);
  await adjustAttendance(await ct(), { ...input, absent: true, end: "" });
  r = await row();
  assert.deepEqual([r.paidMinutes, r.absent, r.edits.length, r.scans.length], [0, true, 2, 1]);
  const log = await repo.audit.listFor("attendance", key);
  assert.equal(log.length, 2);
  assert.ok(log[1].before && log[1].after);
  assert.equal((await repo.scheduling.notifications.list({ userId: "u-emp-7" })).filter((n) => n.title.includes("chấm công")).length, 2);
  // Ca chưa bắt đầu thì chưa sửa được.
  await publish([["z", CT, "20:00", "22:00"]], today);
  await assert.rejects(adjustAttendance(await ct(), { ...input, key: shiftKey("z", ME) }), /chưa bắt đầu/);
});

test("phạm vi xem: quản lý chỉ cửa hàng được giao, nhân viên chỉ của mình", async () => {
  const [from, to] = [addDays(vnNow().date, -14), vnNow().date];
  const rows = await getAttendance(await ct(), from, to);
  assert.ok(rows.length > 0 && rows.every((r) => r.storeId === CT));
  assert.ok(new Set((await getAttendance(await owner(), from, to)).map((r) => r.storeId)).size === 3);
  await assert.rejects(getAttendance(await emp(), from, to), denied);
  const mine = await getMyAttendance(await emp(), from, to);
  assert.ok(mine.every((r) => r.employeeId === ME && !r.canEdit));
  assert.equal(rows.some((r) => "contractSalary" in r), false);
});

test("màn hình QR và cấu hình: đúng quyền, mở lại thì mã cũ mất hiệu lực, địa chỉ điện thoại mở được", async () => {
  for (const u of [await ln(), await emp()]) await assert.rejects(openSession(u, CT), denied);
  const a = await openSession(await ct(), CT);
  await assert.rejects(currentQr(await ln(), a.id, "http://x"), denied);
  const qr = (await currentQr(await ct(), a.id, "http://x"))!;
  assert.ok(qr.svg.startsWith("<svg") && qr.msLeft > 0 && qr.msLeft <= 30_000);
  await openSession(await ct(), CT);
  assert.equal(await currentQr(await ct(), a.id, "http://x"), null);
  await assert.rejects(saveAttendanceSettings(await ct(), { storeId: CT, qrSeconds: 60, earlyOpenMinutes: 60, graceMinutes: 0 }), denied);
  await saveAttendanceSettings(await owner(), { storeId: CT, qrSeconds: 60, earlyOpenMinutes: 60, graceMinutes: 0 });
  assert.equal((await openSession(await ct(), CT)).qrSeconds, 60);
  assert.equal(phoneOrigin("quan.vn", "https"), "https://quan.vn");
  assert.ok(phoneOrigin("localhost:3001", "http").endsWith(":3001"));
  assert.equal(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) AppleWebKit Version/18.0 Safari/604.1"), "iPhone, Safari");
});

test("giờ nhập tay chọn đúng ngày quanh nửa đêm", () => {
  const anchor = vnMinutes(`${DAY}T22:00:00+07:00`);
  const at = (d: string, t: string) => vnMinutes(`${d}T${t}:00+07:00`);
  const next = addDays(DAY, 1);
  assert.deepEqual(resolveTimes(anchor, "21:50", "06:10"), [at(DAY, "21:50"), at(next, "06:10")]);
  assert.deepEqual(resolveTimes(anchor, "00:20", "06:00"), [at(next, "00:20"), at(next, "06:00")]);
  assert.deepEqual(resolveTimes(vnMinutes(`${DAY}T00:00:00+07:00`), "23:50", "04:00"), [at(addDays(DAY, -1), "23:50"), at(DAY, "04:00")]);
});
