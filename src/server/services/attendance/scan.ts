/** Nhân viên quét QR. Máy chủ quyết định cửa hàng, giờ và ca; điện thoại chỉ gửi phiếu và lựa chọn Vào hay Ra. */
import "server-only";
import { repo } from "@/server/repositories";
import type { UserAccount } from "@/domain/types";
import { addDays, vnNow } from "@/domain/scheduling/time";
import { clockOf, fromVnMinutes, scanOptions, vnMinutes, type ScanOption } from "@/domain/attendance/record";
import type { ScanInput } from "@/domain/attendance/schemas";
import type { AttendanceQrSession } from "@/domain/attendance/types";
import { isWorking, myEmployee, SchedulingError } from "../scheduling/core";
import { issueTicket, readTicket, readToken } from "./qr";
import { loadVisits } from "./records";

const USED = "Mã này bạn đã dùng rồi. Hãy chờ mã mới hiện ra rồi quét lại.";

async function context(user: UserAccount, session: AttendanceQrSession, now: number) {
  const e = await myEmployee(user);
  if (!isWorking(e)) throw new SchedulingError("Hồ sơ của bạn đang tạm nghỉ nên chưa chấm công được. Hãy báo quản lý.");
  const today = vnNow(new Date(now)).date;
  const [{ all }, settings] = await Promise.all([loadVisits(addDays(today, -1), addDays(today, 1), e.id, now), repo.attendance.settings.get(session.storeId)]);
  return { e, options: scanOptions(all, e.id, session.storeId, vnMinutes(new Date(now).toISOString()), settings.earlyOpenMinutes), visits: all };
}

const view = (o: ScanOption, now: number) => ({
  kind: o.kind, key: o.key, name: o.name, planned: o.planned ? `${clockOf(o.planned[0])}–${clockOf(o.planned[1])}` : "", note: o.note ?? "",
  /** Ra ca khi ca còn lâu mới hết: hỏi lại để tránh bấm nhầm. */
  early: o.kind === "CHECK_OUT" && !!o.planned && vnMinutes(new Date(now).toISOString()) < o.planned[1] - 15,
});

/** Mở trang sau khi quét: chỉ đọc, chưa ghi gì. */
export async function openScan(user: UserAccount, token: string, now = Date.now()) {
  const { session, tokenHash } = await readToken(token, now);
  const { e, options, visits } = await context(user, session, now);
  if ((await repo.attendance.events.list({ employeeId: e.id })).some((x) => x.tokenHash === tokenHash)) throw new SchedulingError(USED);
  const open = visits.find((v) => v.open && v.storeId === session.storeId);
  return {
    storeName: (await repo.stores.get(session.storeId))?.name ?? "", employeeName: e.fullName, time: clockOf(vnMinutes(new Date(now).toISOString())),
    since: open?.in ? clockOf(open.in) : "", ticket: issueTicket(user, session.id, tokenHash, now), options: options.map((o) => view(o, now)),
  };
}
export type ScanView = Awaited<ReturnType<typeof openScan>>;

export async function submitScan(user: UserAccount, input: ScanInput, device: string, now = Date.now()) {
  const { session, tokenHash } = await readTicket(user, input.ticket, now);
  const { e, options } = await context(user, session, now);
  const o = options.find((x) => x.kind === input.kind && x.key === input.key);
  if (!o) throw new SchedulingError("Trạng thái ca vừa thay đổi. Hãy quét lại mã để xem trạng thái mới.");
  const saved = await repo.attendance.events.add({
    recordKey: o.key ?? `extra:${e.id}:${tokenHash.slice(0, 16)}`, employeeId: e.id, storeId: session.storeId, kind: o.kind, serverTime: new Date(now).toISOString(),
    shiftId: o.shiftId, shiftName: o.shiftId ? o.name : undefined, plannedStart: o.planned ? fromVnMinutes(o.planned[0]) : undefined, plannedEnd: o.planned ? fromVnMinutes(o.planned[1]) : undefined,
    qrSessionId: session.id, tokenHash, device,
  });
  if (!saved) throw new SchedulingError("Lần chấm công này đã được ghi nhận, không ghi trùng.");
  return `${o.kind === "CHECK_IN" ? "Đã vào ca" : "Đã ra ca"} lúc ${clockOf(vnMinutes(saved.serverTime))}, ${(await repo.stores.get(session.storeId))?.name ?? ""}.`;
}
