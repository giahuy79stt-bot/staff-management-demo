"use server";
/** Nhân viên: xóa, khôi phục, biểu mẫu nhanh, Chibi, nhóm năng lực. */
import { z } from "zod";
import { chibiSchema, type ChibiConfig } from "@/domain/chibi";
import { quickEmployeeSchema } from "@/domain/schemas";
import { idSchema } from "@/domain/scheduling/schemas";
import { TRAIT_IDS, type TraitId } from "@/domain/tactics/traits";
import { removeEmployee, restoreEmployee } from "@/server/services/employee-removal";
import { quickSaveEmployee } from "@/server/services/employees";
import { saveMyChibi, saveTraits } from "@/server/services/people";
import { run } from "./run";

export const removeEmployeeAction = async (input: unknown) =>
  run(idSchema, input, async (u, d) => {
    const r = await removeEmployee(u, d.id);
    return `Đã xóa ${r.name}.${r.freed ? ` ${r.freed} ca sắp tới đang trống chỗ, cần xếp người thay.` : ""}`;
  });
export const restoreEmployeeAction = async (input: unknown) => run(idSchema, input, async (u, d) => `Đã khôi phục ${await restoreEmployee(u, d.id)}.`);
export const quickSaveEmployeeAction = async (input: unknown) => run(quickEmployeeSchema, input, async (u, d) => `Đã lưu ${(await quickSaveEmployee(u, d)).fullName}.`);
export const saveChibiAction = async (input: unknown) => run(chibiSchema, input, async (u, d) => (await saveMyChibi(u, d as ChibiConfig), "Đã lưu Chibi của bạn."));
export const saveTraitsAction = async (input: unknown) =>
  run(z.object({ employeeId: z.string().min(1), traits: z.array(z.enum(TRAIT_IDS as [TraitId, ...TraitId[]])).max(TRAIT_IDS.length) }), input, async (u, d) => (await saveTraits(u, d.employeeId, d.traits), "Đã lưu nhóm năng lực."));
