"use server";
/** Chấm công: quét QR, màn hình QR, điều chỉnh, cấu hình. */
import { headers } from "next/headers";
import { adjustSchema, scanSchema, settingsSchema, storeIdSchema, tokenSchema } from "@/domain/attendance/schemas";
import { closeSession, openSession } from "@/server/services/attendance/qr";
import { adjustAttendance, saveAttendanceSettings } from "@/server/services/attendance/records";
import { deviceName } from "@/domain/device";
import { openScan, submitScan } from "@/server/services/attendance/scan";
import { read, run } from "./run";

export const openScanAction = async (input: unknown) => read(tokenSchema, input, (u, d) => openScan(u, d.token));
export const submitScanAction = async (input: unknown) => {
  const device = deviceName((await headers()).get("user-agent") ?? "");
  return run(scanSchema, input, (u, d) => submitScan(u, d, device));
};
export const openQrAction = async (input: unknown) => run(storeIdSchema, input, async (u, d) => (await openSession(u, d.storeId), "Đã mở màn hình chấm công."));
export const closeQrAction = async (input: unknown) => run(storeIdSchema, input, async (u, d) => (await closeSession(u, d.storeId), "Đã đóng màn hình chấm công."));
export const adjustAttendanceAction = async (input: unknown) => run(adjustSchema, input, async (u, d) => `Đã lưu giờ của ${await adjustAttendance(u, d)}.`);
export const saveAttendanceSettingsAction = async (input: unknown) => run(settingsSchema, input, async (u, d) => `Đã lưu cấu hình chấm công ${await saveAttendanceSettings(u, d)}.`);
