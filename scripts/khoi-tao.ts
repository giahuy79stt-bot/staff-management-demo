/**
 * KHỞI TẠO DATABASE TRỐNG.
 *   npm run db:mau   – nạp toàn bộ dữ liệu mẫu (để thử)
 *   npm run db:that  – chỉ nạp 3 cửa hàng, vị trí, kỹ năng và tạo một tài khoản Chủ kèm mã kích hoạt
 * Từ chối chạy nếu database đã có dữ liệu, nên không bao giờ ghi đè.
 */
import { createSeedDatabase } from "@/server/data/seed";
import { DEMO_PASSWORD } from "@/server/data/demo";
import { hashSecret, newCode, sampleHash, showCode } from "@/server/auth/password";
import { disconnect, loader } from "@/server/repositories/postgres";
import type { UserAccount } from "@/domain/types";

const { write, specs, db } = loader;
type Row = Record<string, unknown>;
type Spec = Parameters<typeof write>[1];

export async function load(kind: "mau" | "that") {
  return loader.atomic(async () => {
    const t = db() as unknown as Record<string, { createMany(a: { data: object[] }): Promise<unknown>; count(): Promise<number> }>;
    if ((await t.store.count()) || (await t.userAccount.count())) throw new Error("Database đã có dữ liệu. Không ghi đè. Chỉ khởi tạo trên database trống.");
    const d = createSeedDatabase();
    const many = async (table: string, rows: object[], spec: Spec = {}) => { if (rows.length) await t[table].createMany({ data: rows.map((r) => write(r as Row, spec)) }); };

    await many("skill", d.skills.map((s, sort) => ({ ...s, sort })));
    for (const [i, p] of d.positions.entries()) { const { id, ...rest } = p; await loader.insertPosition(id, i, rest); }
    await many("store", d.stores.map((s) => ({ id: s.id, code: s.code, name: s.name, type: s.type, address: kind === "that" ? "" : s.address, color: s.color, active: s.active })));
    await many("storePosition", d.stores.flatMap((s) => s.positionIds.map((positionId, sort) => ({ storeId: s.id, positionId, sort }))));
    await many("attendanceSettings", d.attendance.settings);
    await many("cardStat", d.cardStats);
    await many("statProfile", d.statProfiles, { times: ["updatedAt"] });
    await many("cardTemplate", d.cardTemplates, specs.cardTemplate);

    if (kind === "that") {
      const { DEFAULT_RULES } = await import("@/domain/scheduling/defaults");
      await loader.saveRules(DEFAULT_RULES);
      const owner: Omit<UserAccount, "id"> = { username: "chu", displayName: "Chủ doanh nghiệp", role: "OWNER", storeIds: [], active: true, activated: false };
      await loader.insertUser("u-chu", owner);
      const code = newCode();
      await db().accountCode.create({ data: { accountId: "u-chu", purpose: "ACTIVATE", codeHash: await hashSecret(code), expiresAt: new Date(Date.now() + 72 * 3_600_000), createdBy: "u-chu" } });
      return `Đã tạo tài khoản Chủ. Mở trang /kich-hoat, tên đăng nhập: chu, mã: ${showCode(code)} (dùng một lần, trong 72 giờ).`;
    }

    // Quản lý trực tiếp là nhân viên khác, nên thêm người không có quản lý trước.
    for (const e of [...d.employees].sort((a, b) => Number(!!a.directManagerId) - Number(!!b.directManagerId))) await loader.insertEmployee(e);
    const hash = await sampleHash(DEMO_PASSWORD);
    for (const { id, ...u } of d.users) await loader.insertUser(id, u, hash);
    await many("skillAssessment", d.assessments, specs.assessment);
    await many("certification", d.certifications.map((c) => ({ id: c.id, name: c.name, issuer: c.issuer })));
    await many("employeeCertification", d.certifications.map((c) => ({ id: c.id, employeeId: c.employeeId, certificationId: c.id, issuedAt: c.issuedAt, expiresAt: c.expiresAt })), { days: ["issuedAt", "expiresAt"] });
    await many("rankChange", d.rankChanges, specs.rank);
    await many("employeeCard", d.cards, loader.cardSpec);
    await many("cardVersion", d.cardVersions, loader.cardSpec);
    await many("employeeBadge", [...new Map(d.employeeBadges.map((b) => [`${b.employeeId}|${b.badgeId}`, b])).values()], { days: ["awardedAt"] });
    await many("employeeProgress", d.progress);
    await many("employeeTrait", d.employeeTraits, specs.trait);
    await many("leaveRequest", d.leaveRequests.map((l) => ({ ...l, createdAt: `${l.createdAt.slice(0, 10)}T00:00:00Z` })), specs.leave);

    const s = d.scheduling;
    await loader.saveRules(s.rules);
    for (const { id, ...x } of s.templates) await loader.insertTemplate(id, x);
    await many("schedule", s.schedules, loader.scheduleSpec);
    await many("workShift", s.workShifts, specs.workShift);
    await many("shift", s.shifts);
    await many("shiftAssignment", s.assignments, specs.assignment);
    await many("availabilityEntry", s.availability, specs.availabilityEntry);
    await many("availabilitySubmission", s.submissions, specs.submission);
    await many("shiftRequest", s.shiftRequests, specs.request);
    await many("shiftSwapRequest", s.swapRequests, specs.swap);
    await many("schedulingProposal", s.proposals, specs.proposal);
    await many("schedulePublication", s.publications, specs.publication);
    await many("workPreference", s.preferences.map(({ employeeId, targetHours, updatedAt }) => ({ employeeId, targetHours, updatedAt })), { times: ["updatedAt"] });
    await many("attendanceAdjustment", s.adjustments, specs.adjustment);

    const p = d.payroll;
    for (const { id, ...r } of p.rates) await loader.insertRate(id, r);
    await many("payHoliday", p.holidays, specs.holiday);
    await many("payrollPolicy", p.policies, specs.policy);
    await many("compensationProfile", p.profiles, specs.profile);
    await many("payrollPeriod", p.periods, specs.period);
    return `Đã nạp dữ liệu mẫu: ${d.employees.length} nhân viên, ${s.workShifts.length} ca. Đăng nhập bằng tài khoản mẫu ở trang đăng nhập.`;
  });
}

const kind = process.argv[2];
if (kind === "mau" || kind === "that") {
  if (!process.env.DATABASE_URL) throw new Error("Chưa có DATABASE_URL trong file .env.");
  load(kind).then(console.log, (e: Error) => { console.error(e.message); process.exitCode = 1; }).finally(disconnect);
}
