/**
 * Kho dữ liệu PostgreSQL (qua Prisma), cùng interface với bản trong bộ nhớ.
 * Kiểu dữ liệu ứng dụng dùng chuỗi ngày "YYYY-MM-DD" và chuỗi thời điểm ISO; file này là nơi DUY NHẤT đổi qua lại với kiểu của database.
 */
import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../../../generated/prisma/client";
import { DEFAULT_ATTENDANCE, type AttendanceAdjustment, type AttendanceEvent, type AttendanceQrSession } from "@/domain/attendance/types";
import type { EmployeeChibi } from "@/domain/chibi";
import type { PayHoliday, PayLine, PayProfile, PayrollApproval, PayrollEntry, PayrollPayment, PayrollPeriod, PayrollPolicy, PayrollRun, Payslip, RateConfig } from "@/domain/payroll/types";
import { DEFAULT_RULES } from "@/domain/scheduling/defaults";
import type { AppNotification, AvailabilityEntry, AvailabilitySubmission, SchedulePublication, ScheduleRow, SchedulingProposal, SchedulingRules, Shift, ShiftAssignment, ShiftRequest, ShiftRow, ShiftSwapRequest, ShiftTemplate, WorkLimit, WorkPreference, WorkShift } from "@/domain/scheduling/types";
import { rollupStatus } from "@/domain/scheduling/work-shift";
import type { EmployeeTrait } from "@/domain/tactics/traits";
import type { ImportImage, ScheduleImport } from "@/domain/ai-schedule/types";
import type { AuditLogEntry, CardTemplate, CardVersion, Employee, EmployeeCard, LeaveRequest, Position, RankChange, SkillAssessment, StatProfile, Store, UserAccount } from "@/domain/types";
import { SAMPLE_HASH_PREFIX } from "@/server/auth/password";
import type { AccountSession, Collection, Repository } from "./types";

/* ----- Kết nối và giao dịch ----- */

const g = globalThis as unknown as { __prisma?: PrismaClient };
/** Kết nối gốc, không nằm trong giao dịch nào. Giữ một kết nối chung khi Next.js tải lại code. */
export const root = () => (g.__prisma ??= new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) }));
export async function disconnect() {
  await g.__prisma?.$disconnect();
  g.__prisma = undefined;
}
const current = new AsyncLocalStorage<Prisma.TransactionClient>();
const db = () => current.getStore() ?? root();

/** P2034: hai giao dịch xung đột. P2002: vừa có người ghi trùng khóa; chạy lại thì bước kiểm tra trùng sẽ báo đúng lý do. */
const retryable = (e: unknown) => (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2034" || e.code === "P2002")) || /could not serialize|deadlock detected/i.test(String((e as Error)?.message));
async function atomic<T>(work: () => Promise<T>): Promise<T> {
  if (current.getStore()) return work();
  for (let i = 0; ; i++) {
    try {
      return await root().$transaction((tx) => current.run(tx, work), { isolationLevel: "Serializable", maxWait: 15_000, timeout: 60_000 });
    } catch (e) {
      if (i >= 5 || !retryable(e)) throw e;
      await new Promise((r) => setTimeout(r, 20 + Math.random() * 60 * (i + 1)));
    }
  }
}

let seq = 0;
/** Mã tăng dần theo thời gian, nên sắp theo mã là sắp theo thứ tự tạo. */
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36).padStart(9, "0")}${(seq = (seq + 1) % 1_679_616).toString(36).padStart(4, "0")}${randomBytes(3).toString("hex")}`;

/* ----- Đổi kiểu dữ liệu ----- */

type Row = Record<string, unknown>;
interface Spec { days?: string[]; times?: string[]; json?: string[]; keepNull?: string[]; drop?: string[] }
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Dòng database → kiểu ứng dụng: null thành bỏ trống, ngày thành chuỗi. */
function read<T>(row: Row, s: Spec = {}): T {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    if (s.drop?.includes(k)) continue;
    if (v === null) { if (s.keepNull?.includes(k)) out[k] = null; }
    else if (v instanceof Date) out[k] = s.days?.includes(k) ? isoDay(v) : v.toISOString();
    else out[k] = Prisma.Decimal.isDecimal(v) ? Number(v) : v;
  }
  return out as T;
}
function write(data: Row, s: Spec = {}): Row {
  return Object.fromEntries(Object.entries(data).map(([k, v]) => {
    if (s.json?.includes(k)) return [k, v === undefined || v === null ? Prisma.DbNull : JSON.parse(JSON.stringify(v))];
    if (v === undefined || v === null) return [k, null];
    if (typeof v === "string" && s.days?.includes(k)) return [k, day(v)];
    if (typeof v === "string" && s.times?.includes(k)) return [k, new Date(v)];
    return [k, v];
  }));
}

/** Các hàm chung của mọi bảng Prisma, dùng qua tên bảng để luôn lấy đúng giao dịch đang chạy. */
interface Delegate {
  findMany(a?: object): Promise<Row[]>; findFirst(a?: object): Promise<Row | null>; findUnique(a: object): Promise<Row | null>;
  create(a: object): Promise<Row>; createMany(a: object): Promise<{ count: number }>; update(a: object): Promise<Row>; deleteMany(a?: object): Promise<{ count: number }>;
}
const at = (table: string) => (db() as unknown as Record<string, Delegate>)[table];

function table<T extends { id: string }>(name: string, prefix: string, spec: Spec = {}, orderBy: object[] = [{ id: "asc" }]): Collection<T> {
  const from = (r: Row) => read<T>(r, spec);
  return {
    list: async (where) => (await at(name).findMany({ where: where && write(where as Row, spec), orderBy })).map(from),
    get: async (id) => { const r = await at(name).findUnique({ where: { id } }); return r ? from(r) : undefined; },
    create: async (data) => from(await at(name).create({ data: { ...write(data as Row, spec), id: newId(prefix) } })),
    update: async (id, data) => from(await at(name).update({ where: { id }, data: write(data as Row, spec) })),
    remove: async (id) => { await at(name).deleteMany({ where: { id } }); },
  };
}

/* ----- Các bảng có dữ liệu lồng nhau ----- */

const storeInclude = { positions: { orderBy: [{ sort: "asc" as const }, { positionId: "asc" as const }] }, managers: { include: { user: true }, orderBy: { userId: "asc" as const } } };
type StoreRow = Prisma.StoreGetPayload<{ include: typeof storeInclude }>;
const toStore = (s: StoreRow): Store => ({ id: s.id, code: s.code, name: s.name, type: s.type, address: s.address, color: s.color, active: s.active, positionIds: s.positions.map((p) => p.positionId), managerIds: s.managers.flatMap((m) => (m.user.role === "MANAGER" && m.user.employeeId ? [m.user.employeeId] : [])) });

const employeeInclude = { crossStores: { orderBy: { sort: "asc" as const } }, positions: { orderBy: { sort: "asc" as const } }, documents: true, availability: { orderBy: [{ weekday: "asc" as const }, { from: "asc" as const }] } };
type EmployeeRow = Prisma.EmployeeGetPayload<{ include: typeof employeeInclude }>;
const toEmployee = (e: EmployeeRow): Employee => ({
  id: e.id, code: e.code, fullName: e.fullName, avatarDataUrl: e.avatarUrl ?? undefined, birthDate: isoDay(e.birthDate), gender: e.gender, phone: e.phone, email: e.email ?? "", address: e.address, startDate: isoDay(e.startDate),
  primaryStoreId: e.primaryStoreId, crossStoreIds: e.crossStores.map((x) => x.storeId), jobTitle: e.jobTitle, positionIds: e.positions.map((x) => x.positionId), directManagerId: e.directManagerId ?? undefined,
  contractType: e.contractType, payType: e.payType, contractSalary: e.contractSalary, status: e.status,
  ...(e.removedAt ? { removal: { at: e.removedAt.toISOString(), by: e.removedBy ?? "", previousStatus: e.statusBeforeRemoval ?? "ACTIVE", lockedAccountId: e.lockedAccountId ?? undefined } } : {}),
  availability: e.availability.map((a) => ({ weekday: a.weekday as Employee["availability"][number]["weekday"], from: a.from, to: a.to })), preferredShifts: e.preferredShifts,
  documents: e.documents.map((d) => ({ id: d.id, name: d.name, uploadedAt: d.uploadedAt.toISOString() })), internalNotes: e.internalNotes, createdAt: e.createdAt.toISOString(), updatedAt: e.updatedAt.toISOString(),
});
/** Chỉ các cột có trong `data`; cột không nhắc tới giữ nguyên. */
function employeeColumns(data: Partial<Employee>): Row {
  const { crossStoreIds: _c, positionIds: _p, availability: _a, documents: _d, avatarDataUrl, removal, birthDate, startDate, ...rest } = data;
  return {
    ...write(rest as Row, { times: ["createdAt", "updatedAt"] }),
    ...("avatarDataUrl" in data ? { avatarUrl: avatarDataUrl ?? null } : {}), ...(birthDate ? { birthDate: day(birthDate) } : {}), ...(startDate ? { startDate: day(startDate) } : {}),
    ...("removal" in data ? { removedAt: removal ? new Date(removal.at) : null, removedBy: removal?.by ?? null, statusBeforeRemoval: removal?.previousStatus ?? null, lockedAccountId: removal?.lockedAccountId ?? null } : {}),
  };
}
async function employeeLists(id: string, data: Partial<Employee>) {
  const t = db();
  if (data.crossStoreIds) { await t.employeeCrossStore.deleteMany({ where: { employeeId: id } }); await t.employeeCrossStore.createMany({ data: [...new Set(data.crossStoreIds)].map((storeId, sort) => ({ employeeId: id, storeId, sort })) }); }
  if (data.positionIds) { await t.employeePosition.deleteMany({ where: { employeeId: id } }); await t.employeePosition.createMany({ data: [...new Set(data.positionIds)].map((positionId, sort) => ({ employeeId: id, positionId, sort })) }); }
  if (data.availability) { await t.availability.deleteMany({ where: { employeeId: id } }); await t.availability.createMany({ data: data.availability.map((a) => ({ id: newId("as"), employeeId: id, weekday: a.weekday, from: a.from, to: a.to })) }); }
}
const getEmployee = async (id: string) => { const e = await db().employee.findUnique({ where: { id }, include: employeeInclude }); return e ? toEmployee(e) : undefined; };
async function insertEmployee(data: Employee) {
  await db().employee.create({ data: employeeColumns(data) as unknown as Prisma.EmployeeUncheckedCreateInput });
  await employeeLists(data.id, data);
  for (const d of data.documents) await db().contractDocument.create({ data: { id: d.id, employeeId: data.id, name: d.name, storageKey: "", uploadedAt: new Date(d.uploadedAt) } });
}

const userInclude = { managedStores: { orderBy: { storeId: "asc" as const } } };
type UserRow = Prisma.UserAccountGetPayload<{ include: typeof userInclude }>;
const toUser = (u: UserRow): UserAccount => ({
  id: u.id, username: u.username, displayName: u.displayName, role: u.role, employeeId: u.employeeId ?? undefined, storeIds: u.managedStores.map((s) => s.storeId), canApproveRanks: u.canApproveRanks, simpleMode: u.simpleMode,
  active: u.status !== "LOCKED", activated: !!u.activatedAt, lastLoginAt: u.lastLoginAt?.toISOString(), resetRequestedAt: u.resetRequestedAt?.toISOString(),
});
const getUser = async (id: string) => { const u = await db().userAccount.findUnique({ where: { id }, include: userInclude }); return u ? toUser(u) : undefined; };
const userStatus = (active: boolean, activated: boolean) => (!active ? ("LOCKED" as const) : activated ? ("ACTIVE" as const) : ("PENDING" as const));
async function insertUser(id: string, u: Omit<UserAccount, "id">, passwordHash?: string) {
  await db().userAccount.create({ data: {
    id, username: u.username, displayName: u.displayName, role: u.role, employeeId: u.employeeId, canApproveRanks: !!u.canApproveRanks, simpleMode: !!u.simpleMode, status: userStatus(u.active, u.activated), activatedAt: u.activated ? new Date() : null, passwordHash,
    lastLoginAt: u.lastLoginAt, resetRequestedAt: u.resetRequestedAt, createdAt: new Date(), managedStores: { create: u.storeIds.map((storeId) => ({ storeId })) },
  } });
}

const positionInclude = { requirements: { orderBy: { skill: { sort: "asc" as const } } } };
const toPosition = (p: Prisma.PositionGetPayload<{ include: typeof positionInclude }>): Position => ({ id: p.id, name: p.name, description: p.description, active: p.active, requirements: p.requirements.map((r) => ({ skillId: r.skillId, minLevel: r.minLevel as Position["requirements"][number]["minLevel"] })) });
async function insertPosition(id: string, sort: number, p: Omit<Position, "id">) {
  await db().position.create({ data: { id, sort, name: p.name, description: p.description, active: p.active, requirements: { create: p.requirements.map((r) => ({ skillId: r.skillId, minLevel: r.minLevel })) } } });
}

const shiftInclude = { workShift: true, position: { select: { sort: true } } };
const shiftOrder = [{ workShift: { date: "asc" as const } }, { workShift: { start: "asc" as const } }, { workShiftId: "asc" as const }, { position: { sort: "asc" as const } }];
const toShift = ({ workShift: w, ...s }: Prisma.ShiftGetPayload<{ include: typeof shiftInclude }>): Shift => ({ id: s.id, workShiftId: s.workShiftId, positionId: s.positionId, headcount: s.headcount, scheduleId: w.scheduleId, storeId: w.storeId, templateId: w.templateId ?? undefined, name: w.name, date: isoDay(w.date), start: w.start, end: w.end, status: w.status });
const getShift = async (id: string) => { const s = await db().shift.findUnique({ where: { id }, include: shiftInclude }); return s ? toShift(s) : undefined; };

const scheduleSpec: Spec = { days: ["weekStart"], times: ["createdAt", "updatedAt"], drop: ["workShifts"] };
const scheduleInclude = { workShifts: { select: { status: true } } };
const toSchedule = (r: Prisma.ScheduleGetPayload<{ include: typeof scheduleInclude }>) => ({ ...read<ScheduleRow>(r, scheduleSpec), status: rollupStatus(r.workShifts.map((w) => w.status)) });
const getSchedule = async (id: string) => { const r = await db().schedule.findUnique({ where: { id }, include: scheduleInclude }); return r ? toSchedule(r) : undefined; };

const templateInclude = { demand: { orderBy: { position: { sort: "asc" as const } } } };
const toTemplate = (t: Prisma.ShiftTemplateGetPayload<{ include: typeof templateInclude }>): ShiftTemplate => ({ id: t.id, storeId: t.storeId, name: t.name, kind: t.kind, start: t.start, end: t.end, weekdays: t.weekdays, active: t.active, demand: t.demand.map((d) => ({ positionId: d.positionId, headcount: d.headcount })) });
const getTemplate = async (id: string) => { const t = await db().shiftTemplate.findUnique({ where: { id }, include: templateInclude }); return t ? toTemplate(t) : undefined; };
const insertTemplate = (id: string, { demand, ...t }: Omit<ShiftTemplate, "id">) => db().shiftTemplate.create({ data: { ...t, id, demand: { create: demand } } });

const limitInclude = { employees: { orderBy: { employeeId: "asc" as const } } };
async function getRules(): Promise<SchedulingRules> {
  const [r, limits, budgets] = await Promise.all([db().schedulingRules.findUnique({ where: { id: "default" } }), db().workLimit.findMany({ include: limitInclude, orderBy: { id: "asc" } }), db().storeLaborBudget.findMany()]);
  if (!r) return structuredClone(DEFAULT_RULES);
  return {
    weights: r.weights as unknown as SchedulingRules["weights"], monthlyHours: r.monthlyHours, budgetWarnPercent: r.budgetWarnPercent, hoursGapPercent: r.hoursGapPercent, reminders: r.reminders as unknown as SchedulingRules["reminders"],
    limits: limits.map(({ employees, ...l }): WorkLimit => ({ ...read<Omit<WorkLimit, "employeeIds">>(l, { drop: ["createdAt", "updatedAt"], keepNull: ["maxHoursPerDay", "maxHoursPerWeek", "minRestHours", "minDaysOffPerWeek"] }), employeeIds: employees.map((e) => e.employeeId) })),
    weeklyBudget: Object.fromEntries(budgets.map((b) => [b.storeId, b.weekly])),
  };
}
async function saveRules(rules: SchedulingRules) {
  const t = db();
  const data = { weights: { ...rules.weights }, monthlyHours: rules.monthlyHours, budgetWarnPercent: rules.budgetWarnPercent, hoursGapPercent: rules.hoursGapPercent, reminders: { ...rules.reminders } };
  await t.schedulingRules.upsert({ where: { id: "default" }, create: { id: "default", ...data }, update: data });
  await t.workLimit.deleteMany();
  for (const { employeeIds, ...l } of rules.limits) await t.workLimit.create({ data: { ...l, employees: { create: employeeIds.map((employeeId) => ({ employeeId })) } } });
  await t.storeLaborBudget.deleteMany();
  await t.storeLaborBudget.createMany({ data: Object.entries(rules.weeklyBudget).map(([storeId, weekly]) => ({ storeId, weekly })) });
}

const rateSpec: Spec = { days: ["from", "to"], times: ["replacedAt", "createdAt"], drop: ["values"] };
const toRate = (r: Prisma.PayRateConfigGetPayload<{ include: { values: true } }>): RateConfig => ({ ...read<Omit<RateConfig, "values">>(r, rateSpec), values: Object.fromEntries(r.values.map((v) => [v.kind, v.percent])) as RateConfig["values"] });
const getRate = async (id: string) => { const r = await db().payRateConfig.findUnique({ where: { id }, include: { values: true } }); return r ? toRate(r) : undefined; };
async function insertRate(id: string, { values, ...r }: Omit<RateConfig, "id">) {
  await db().payRateConfig.create({ data: { ...write(r as Row, rateSpec), id, values: { create: Object.entries(values).map(([kind, percent]) => ({ kind, percent })) } } as unknown as Prisma.PayRateConfigUncheckedCreateInput });
}

const runInclude = { payslips: { include: { lines: { orderBy: { position: "asc" as const } } }, orderBy: { code: "asc" as const } } };
const toRun = ({ payslips, ...r }: Prisma.PayrollRunGetPayload<{ include: typeof runInclude }>): PayrollRun => ({
  ...read<Omit<PayrollRun, "slips">>(r), slips: payslips.map(({ lines, ...s }) => ({ ...read<Omit<Payslip, "lines">>(s, { drop: ["runId"] }), lines: lines.map((l) => read<PayLine>(l, { drop: ["runId", "employeeId", "position"] })) })),
});
const getRun = async (id: string) => { const r = await db().payrollRun.findUnique({ where: { id }, include: runInclude }); return r ? toRun(r) : undefined; };

const cardSpec: Spec = { times: ["updatedAt", "savedAt"], json: ["config"] };
const statProfile = (p: Row) => read<StatProfile>(p, { times: ["updatedAt"] });
const auditRow = (r: Row) => read<AuditLogEntry>(r);
const specs = {
  workShift: { days: ["date"], times: ["submittedAt", "approvedAt", "publishedAt", "createdAt", "updatedAt"] },
  assignment: { times: ["assignedAt"] }, availabilityEntry: { days: ["date"] }, submission: { days: ["weekStart"], times: ["submittedAt"] },
  request: { days: ["date"], times: ["createdAt", "decidedAt"] }, swap: { times: ["createdAt", "decidedAt"] }, proposal: { times: ["createdAt"], json: ["items", "shortages"] },
  publication: { days: ["weekStart"], times: ["publishedAt"], json: ["shifts"] }, notification: { times: ["createdAt", "readAt"] }, leave: { days: ["from", "to"], times: ["createdAt", "decidedAt"] },
  qr: { times: ["openedAt", "expiresAt", "closedAt"] }, event: { times: ["serverTime", "plannedStart", "plannedEnd"] }, adjustment: { days: ["workDate"], times: ["beforeIn", "beforeOut", "afterIn", "afterOut", "at"] },
  session: { times: ["createdAt", "expiresAt"] }, assessment: { times: ["assessedAt"] }, rank: { times: ["proposedAt", "reviewedAt"] }, cardTemplate: { times: ["createdAt"] },
  chibi: { times: ["updatedAt"], json: ["config"] }, trait: { times: ["assessedAt"] }, holiday: { days: ["date"], times: ["createdAt"] }, policy: { times: ["createdAt"] },
  aiImport: { times: ["createdAt", "updatedAt", "analyzedAt", "confirmedAt", "imagesExpireAt", "imagesPurgedAt"], json: ["aiResult", "draft"] },
  aiImage: { times: ["createdAt", "purgedAt"] },
  profile: { days: ["from"], times: ["createdAt"], json: ["components"] }, period: { days: ["from", "to"], times: ["createdAt"] }, entry: { times: ["createdAt", "voidedAt"] }, approval: { times: ["at"] }, payment: { days: ["paidOn"], times: ["recordedAt"] },
} satisfies Record<string, Spec>;
const addOnce = async <T>(name: string, prefix: string, spec: Spec, data: Row) => {
  const row = { ...write(data, spec), id: newId(prefix) };
  return (await at(name).createMany({ data: [row], skipDuplicates: true })).count ? ({ ...data, id: row.id } as T) : null;
};

/** Ghi nguyên bộ dữ liệu ban đầu (kịch bản khởi tạo). Không dùng trong ứng dụng. */
export const loader = { write, specs, insertEmployee, insertUser, insertPosition, insertTemplate, insertRate, saveRules, atomic, db, cardSpec, scheduleSpec };

export const postgresRepository: Repository = {
  atomic,
  refresh: async () => {},
  flush: async () => {},
  stores: {
    list: async () => (await db().store.findMany({ include: storeInclude, orderBy: { code: "asc" } })).map(toStore),
    get: async (id) => { const s = await db().store.findUnique({ where: { id }, include: storeInclude }); return s ? toStore(s) : undefined; },
    setPositions: async (id, positionIds) => {
      await db().storePosition.deleteMany({ where: { storeId: id } });
      await db().storePosition.createMany({ data: positionIds.map((positionId, sort) => ({ storeId: id, positionId, sort })) });
    },
  },
  positions: {
    list: async () => (await db().position.findMany({ include: positionInclude, orderBy: [{ sort: "asc" }, { id: "asc" }] })).map(toPosition),
    create: async (data) => {
      const id = newId("pos");
      await insertPosition(id, ((await db().position.aggregate({ _max: { sort: true } }))._max.sort ?? 0) + 1, data);
      return { ...data, id };
    },
  },
  skills: { list: async () => (await db().skill.findMany({ orderBy: [{ sort: "asc" }, { id: "asc" }] })).map(({ id, name, category, active }) => ({ id, name, category, active })) },
  employees: {
    list: async () => (await db().employee.findMany({ include: employeeInclude, orderBy: { code: "asc" } })).map(toEmployee),
    get: getEmployee,
    create: (data) =>
      atomic(async () => {
        const last = await db().employee.findFirst({ orderBy: { code: "desc" }, select: { code: true } });
        const now = new Date().toISOString();
        const e: Employee = { ...data, id: newId("emp"), code: `NV${String(Number(last?.code.slice(2) ?? 0) + 1).padStart(4, "0")}`, createdAt: now, updatedAt: now };
        await insertEmployee(e);
        return (await getEmployee(e.id))!;
      }),
    update: (id, data) =>
      atomic(async () => {
        await db().employee.update({ where: { id }, data: { ...employeeColumns(data), updatedAt: new Date() } });
        await employeeLists(id, data);
        return (await getEmployee(id))!;
      }),
  },
  assessments: (({ list, create }) => ({ list: (f?: { employeeId?: string }) => list(f?.employeeId ? { employeeId: f.employeeId } : undefined), create }))(table<SkillAssessment>("skillAssessment", "as", specs.assessment, [{ assessedAt: "asc" }, { id: "asc" }])),
  certifications: {
    list: async (f) => (await db().employeeCertification.findMany({ where: f?.employeeId ? { employeeId: f.employeeId } : undefined, include: { certification: true }, orderBy: { id: "asc" } }))
      .map((c) => ({ id: c.id, employeeId: c.employeeId, name: c.certification.name, issuer: c.certification.issuer, issuedAt: isoDay(c.issuedAt), expiresAt: c.expiresAt ? isoDay(c.expiresAt) : undefined })),
  },
  users: {
    list: async () => (await db().userAccount.findMany({ include: userInclude, orderBy: [{ createdAt: "asc" }, { id: "asc" }] })).map(toUser),
    get: getUser,
    create: (data) =>
      atomic(async () => {
        if (await db().userAccount.count({ where: { username: data.username } })) return "USERNAME" as const;
        if (data.employeeId && (await db().userAccount.count({ where: { employeeId: data.employeeId } }))) return "EMPLOYEE" as const;
        const id = newId("u");
        await insertUser(id, data);
        return (await getUser(id))!;
      }),
    rename: (id, username) =>
      atomic(async () => {
        if (await db().userAccount.count({ where: { username, id: { not: id } } })) return false;
        await db().userAccount.update({ where: { id }, data: { username } });
        return true;
      }),
    update: (id, data) =>
      atomic(async () => {
        const old = (await getUser(id))!;
        const { storeIds, active, activated, ...rest } = data;
        const next = userStatus(active ?? old.active, activated ?? old.activated);
        await db().userAccount.update({ where: { id }, data: { ...write(rest as Row, { times: ["lastLoginAt", "resetRequestedAt"] }), status: next, ...(activated && !old.activated ? { activatedAt: new Date() } : {}) } });
        if (storeIds) { await db().storeManager.deleteMany({ where: { userId: id } }); await db().storeManager.createMany({ data: storeIds.map((storeId) => ({ userId: id, storeId })) }); }
        return (await getUser(id))!;
      }),
  },
  scheduling: {
    schedules: {
      list: async (w) => {
        const { status, ...where } = w ?? {};
        return (await db().schedule.findMany({ where: write(where as Row, scheduleSpec), include: scheduleInclude, orderBy: [{ weekStart: "asc" }, { storeId: "asc" }] })).map(toSchedule).filter((x) => !status || x.status === status);
      },
      get: getSchedule,
      create: async (data) => { const id = newId("sc"); await at("schedule").create({ data: { ...write(data as Row, scheduleSpec), id } }); return (await getSchedule(id))!; },
      update: async (id, data) => { await at("schedule").update({ where: { id }, data: write(data as Row, scheduleSpec) }); return (await getSchedule(id))!; },
      remove: async (id) => { await db().schedule.deleteMany({ where: { id } }); },
    },
    workShifts: table<WorkShift>("workShift", "ws", specs.workShift, [{ date: "asc" }, { start: "asc" }, { id: "asc" }]),
    shifts: {
      list: async (w) => {
        const { id, workShiftId, positionId, headcount, scheduleId, storeId, templateId, name, date, start, end, status } = w ?? {};
        return (await db().shift.findMany({ where: { id, workShiftId, positionId, headcount, workShift: { scheduleId, storeId, templateId, name, date: date ? day(date) : undefined, start, end, status } }, include: shiftInclude, orderBy: shiftOrder })).map(toShift);
      },
      get: getShift,
      listBetween: async (from, to) => (await db().shift.findMany({ where: { workShift: { date: { gte: day(from), lte: day(to) } } }, include: shiftInclude, orderBy: shiftOrder })).map(toShift),
      create: async (data: Omit<ShiftRow, "id">) => { const id = newId("sh"); await db().shift.create({ data: { id, workShiftId: data.workShiftId, positionId: data.positionId, headcount: data.headcount } }); return (await getShift(id))!; },
      update: async (id, data) => { await db().shift.update({ where: { id }, data }); return (await getShift(id))!; },
      remove: async (id) => { await db().shift.deleteMany({ where: { id } }); },
    },
    assignments: table<ShiftAssignment>("shiftAssignment", "asg", specs.assignment, [{ assignedAt: "asc" }, { id: "asc" }]),
    templates: {
      list: async (w) => (await db().shiftTemplate.findMany({ where: w && { id: w.id, storeId: w.storeId, active: w.active, kind: w.kind, name: w.name }, include: templateInclude, orderBy: [{ storeId: "asc" }, { start: "asc" }, { id: "asc" }] })).map(toTemplate),
      get: getTemplate,
      create: async (data) => { const id = newId("tp"); await insertTemplate(id, data); return (await getTemplate(id))!; },
      update: async (id, { demand, ...data }) => {
        await db().shiftTemplate.update({ where: { id }, data });
        if (demand) { await db().shiftTemplateDemand.deleteMany({ where: { templateId: id } }); await db().shiftTemplateDemand.createMany({ data: demand.map((d) => ({ ...d, templateId: id })) }); }
        return (await getTemplate(id))!;
      },
      remove: async (id) => { await db().shiftTemplateDemand.deleteMany({ where: { templateId: id } }); await db().shiftTemplate.deleteMany({ where: { id } }); },
    },
    availability: table<AvailabilityEntry>("availabilityEntry", "av", specs.availabilityEntry, [{ date: "asc" }, { from: "asc" }, { id: "asc" }]),
    submissions: table<AvailabilitySubmission>("availabilitySubmission", "sub", specs.submission),
    shiftRequests: table<ShiftRequest>("shiftRequest", "rq", specs.request, [{ createdAt: "asc" }, { id: "asc" }]),
    swapRequests: table<ShiftSwapRequest>("shiftSwapRequest", "sw", specs.swap, [{ createdAt: "asc" }, { id: "asc" }]),
    proposals: table<SchedulingProposal>("schedulingProposal", "pr", specs.proposal, [{ createdAt: "asc" }, { id: "asc" }]),
    publications: table<SchedulePublication>("schedulePublication", "pub", specs.publication, [{ publishedAt: "asc" }, { id: "asc" }]),
    notifications: table<AppNotification>("notification", "nt", specs.notification, [{ createdAt: "asc" }, { id: "asc" }]),
    preferences: (() => {
      const out = (r: Row) => ({ ...read<WorkPreference>(r, { keepNull: ["targetHours"] }), id: String(r.employeeId) });
      return {
        list: async (w) => (await db().workPreference.findMany({ where: { employeeId: w?.employeeId ?? w?.id } })).map(out),
        get: async (id) => { const r = await db().workPreference.findUnique({ where: { employeeId: id } }); return r ? out(r) : undefined; },
        create: async (d) => out(await db().workPreference.create({ data: { employeeId: d.employeeId, targetHours: d.targetHours, updatedAt: d.updatedAt } })),
        update: async (id, d) => out(await db().workPreference.update({ where: { employeeId: id }, data: { targetHours: d.targetHours, updatedAt: d.updatedAt } })),
        remove: async (id) => { await db().workPreference.deleteMany({ where: { employeeId: id } }); },
      } satisfies Collection<WorkPreference>;
    })(),
    rules: { get: getRules, save: (rules) => atomic(() => saveRules(rules)) },
  },
  attendance: {
    settings: {
      list: async () => (await db().attendanceSettings.findMany({ orderBy: { storeId: "asc" } })).map(({ storeId, qrSeconds, earlyOpenMinutes, graceMinutes }) => ({ storeId, qrSeconds, earlyOpenMinutes, graceMinutes })),
      get: async (storeId) => { const s = await db().attendanceSettings.findUnique({ where: { storeId } }); return s ? { storeId, qrSeconds: s.qrSeconds, earlyOpenMinutes: s.earlyOpenMinutes, graceMinutes: s.graceMinutes } : { storeId, ...DEFAULT_ATTENDANCE }; },
      save: async ({ storeId, ...data }) => { await db().attendanceSettings.upsert({ where: { storeId }, create: { storeId, ...data }, update: data }); },
    },
    sessions: table<AttendanceQrSession>("attendanceQrSession", "qr", specs.qr, [{ openedAt: "asc" }]),
    events: { list: table<AttendanceEvent>("attendanceEvent", "ev", specs.event, [{ serverTime: "asc" }, { id: "asc" }]).list, add: (data) => addOnce<AttendanceEvent>("attendanceEvent", "ev", specs.event, data as unknown as Row) },
    adjustments: table<AttendanceAdjustment>("attendanceAdjustment", "adj", specs.adjustment, [{ at: "asc" }, { id: "asc" }]),
  },
  auth: {
    demoIds: async () => (await db().userAccount.findMany({ where: { passwordHash: { startsWith: SAMPLE_HASH_PREFIX } }, select: { id: true } })).map((u) => u.id),
    credentials: {
      get: async (id) => (await db().userAccount.findUnique({ where: { id }, select: { passwordHash: true } }))?.passwordHash ?? undefined,
      set: async (id, passwordHash) => { await db().userAccount.update({ where: { id }, data: { passwordHash } }); },
    },
    sessions: {
      ...(({ list, create }) => ({ list, create }))(table<AccountSession>("accountSession", "ss", specs.session, [{ createdAt: "asc" }])),
      revoke: async (m) => {
        if (!m.accountId && !m.tokenHash) return;
        await db().accountSession.deleteMany({ where: { accountId: m.accountId, AND: [m.tokenHash ? { tokenHash: m.tokenHash } : {}, m.except ? { tokenHash: { not: m.except } } : {}] } });
      },
      removeExpired: async (now) => { await db().accountSession.deleteMany({ where: { expiresAt: { lte: new Date(now) } } }); },
    },
    codes: {
      get: async (id) => { const c = await db().accountCode.findUnique({ where: { accountId: id } }); return c ? { hash: c.codeHash, expiresAt: c.expiresAt.toISOString(), tries: c.tries, createdBy: c.createdBy } : undefined; },
      set: async (id, c) => {
        const account = await db().userAccount.findUniqueOrThrow({ where: { id }, select: { activatedAt: true } });
        const data = { purpose: account.activatedAt ? ("RESET" as const) : ("ACTIVATE" as const), codeHash: c.hash, tries: c.tries, expiresAt: new Date(c.expiresAt), createdBy: c.createdBy, createdAt: new Date() };
        await db().accountCode.upsert({ where: { accountId: id }, create: { accountId: id, ...data }, update: data });
      },
      // Lượt thử sai phải được ghi dù thao tác chính thất bại, nên đi bằng kết nối riêng.
      countTry: async (id) => { await root().accountCode.updateMany({ where: { accountId: id }, data: { tries: { increment: 1 } } }); },
      take: async (id, hash) => (await db().accountCode.deleteMany({ where: { accountId: id, codeHash: hash } })).count > 0,
      remove: async (id) => { await db().accountCode.deleteMany({ where: { accountId: id } }); },
    },
    attempts: {
      // Khóa theo từng tên để nhiều yêu cầu cùng lúc không cùng lọt qua giới hạn. Chạy ngoài giao dịch của thao tác chính.
      begin: (keys, now, windowMs) =>
        root().$transaction(async (t) => {
          for (const [key] of [...keys].sort(([a], [b]) => a.localeCompare(b))) await t.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
          const since = new Date(now - windowMs);
          await t.loginAttempt.deleteMany({ where: { at: { lte: since } } });
          for (const [key, max] of keys) if ((await t.loginAttempt.count({ where: { key, at: { gt: since } } })) >= max) return null;
          const ticket = newId("try");
          await t.loginAttempt.createMany({ data: keys.map(([key], i) => ({ id: `${ticket}:${i}`, key, at: new Date(now) })) });
          return ticket;
        }, { maxWait: 15_000, timeout: 15_000 }),
      succeed: async (ticket, clearKey) => { await root().loginAttempt.deleteMany({ where: { OR: [{ id: { startsWith: `${ticket}:` } }, { key: clearKey }] } }); },
    },
  },
  payroll: {
    rates: {
      list: async (w) => (await db().payRateConfig.findMany({ where: w && { storeId: w.storeId }, include: { values: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] })).map(toRate),
      get: getRate,
      create: async (data) => { const id = newId("rc"); await insertRate(id, data); return (await getRate(id))!; },
      update: async (id, d) => { await db().payRateConfig.update({ where: { id }, data: { replacedAt: d.replacedAt ?? null } }); return (await getRate(id))!; },
    },
    holidays: table<PayHoliday>("payHoliday", "hd", specs.holiday, [{ date: "asc" }]),
    policies: table<PayrollPolicy>("payrollPolicy", "pp", specs.policy, [{ version: "asc" }]),
    profiles: table<PayProfile>("compensationProfile", "cp", specs.profile, [{ employeeId: "asc" }, { version: "asc" }]),
    periods: table<PayrollPeriod>("payrollPeriod", "pe", specs.period, [{ from: "asc" }]),
    entries: table<PayrollEntry>("payrollEntry", "en", specs.entry),
    runs: {
      list: async (w) => (await db().payrollRun.findMany({ where: w && { periodId: w.periodId, status: w.status }, include: runInclude, orderBy: [{ periodId: "asc" }, { version: "asc" }] })).map(toRun),
      get: getRun,
      create: async ({ slips, ...r }) => {
        const id = newId("rn");
        const t = db();
        await t.payrollRun.create({ data: { ...r, id, calculatedAt: new Date(r.calculatedAt), problems: JSON.parse(JSON.stringify(r.problems)) } });
        await t.payslip.createMany({ data: slips.map(({ lines: _l, ...s }) => ({ ...s, runId: id })) });
        await t.payslipLine.createMany({ data: slips.flatMap((s) => s.lines.map((l, position) => ({ ...l, runId: id, employeeId: s.employeeId, position }))) });
        return (await getRun(id))!;
      },
      update: async (id, { status }) => { await db().payrollRun.update({ where: { id }, data: { status } }); return (await getRun(id))!; },
    },
    approvals: table<PayrollApproval>("payrollApproval", "ap", specs.approval, [{ at: "asc" }, { id: "asc" }]),
    payments: { list: table<PayrollPayment>("payrollPayment", "pm", specs.payment).list, add: (data) => addOnce<PayrollPayment>("payrollPayment", "pm", specs.payment, data as unknown as Row) },
  },
  aiImports: {
    imports: table<ScheduleImport>("scheduleImport", "imp", specs.aiImport, [{ createdAt: "asc" }, { id: "asc" }]),
    images: {
      create: async ({ data, ...rest }) => {
        const id = newId("img");
        await db().scheduleImportImage.create({ data: { ...(write(rest as Row, specs.aiImage) as unknown as Prisma.ScheduleImportImageUncheckedCreateInput), id, data: data ? Buffer.from(data, "base64") : null } });
        return { ...rest, data, id };
      },
      get: async (id) => {
        const r = await db().scheduleImportImage.findUnique({ where: { id } });
        return r ? { ...read<ImportImage>(r, { ...specs.aiImage, drop: ["data"] }), ...(r.data ? { data: Buffer.from(r.data).toString("base64") } : {}) } : undefined;
      },
      list: async (importId) => (await db().scheduleImportImage.findMany({ where: { importId }, omit: { data: true }, orderBy: { position: "asc" } })).map((r) => read<ImportImage>(r, specs.aiImage)),
      purge: async (importId, at) => (await db().scheduleImportImage.updateMany({ where: { importId, purgedAt: null }, data: { data: null, purgedAt: new Date(at) } })).count,
    },
  },
  leaveRequests: table<LeaveRequest>("leaveRequest", "lv", specs.leave, [{ createdAt: "asc" }, { id: "asc" }]),
  // Chi phí mẫu của Giai đoạn 1 không đưa vào database; chi phí thật lấy từ bảng lương đã duyệt.
  laborCosts: { list: async () => [] },
  audit: {
    add: async (entry) => { await at("auditLog").create({ data: { ...write(entry as unknown as Row, { json: ["before", "after"] }), id: newId("log"), at: new Date() } }); },
    list: async (take = 50) => (await at("auditLog").findMany({ orderBy: [{ at: "desc" }, { id: "desc" }], take })).map(auditRow),
    listFor: async (entity, entityId) => (await at("auditLog").findMany({ where: { entity, ...(entityId ? { entityId } : {}) }, orderBy: [{ at: "desc" }, { id: "desc" }] })).map(auditRow),
  },
  cardStats: { list: async () => db().cardStat.findMany({ orderBy: { id: "asc" } }) },
  statProfiles: {
    list: async () => (await at("statProfile").findMany({ orderBy: { id: "asc" } })).map(statProfile),
    upsert: (data) =>
      atomic(async () => {
        const old = await db().statProfile.findFirst({ where: { storeId: data.storeId, positionId: data.positionId ?? null } });
        return statProfile(old ? await at("statProfile").update({ where: { id: old.id }, data: { statIds: data.statIds } }) : await at("statProfile").create({ data: { id: newId("sp"), storeId: data.storeId, positionId: data.positionId ?? null, statIds: data.statIds } }));
      }),
    remove: async (id) => { await db().statProfile.deleteMany({ where: { id } }); },
  },
  rankChanges: (({ list, get, create, update }) => ({ get, create, update, list: (f?: { employeeId?: string; status?: RankChange["status"] }) => list({ ...(f?.employeeId ? { employeeId: f.employeeId } : {}), ...(f?.status ? { status: f.status } : {}) }) }))(table<RankChange>("rankChange", "rk", specs.rank, [{ proposedAt: "asc" }, { id: "asc" }])),
  cardTemplates: (({ list, create, update }) => ({ list: () => list(), update, create: (data: Omit<CardTemplate, "id" | "createdAt">) => create({ ...data, createdAt: new Date().toISOString() }) }))(table<CardTemplate>("cardTemplate", "tpl", specs.cardTemplate, [{ createdAt: "asc" }, { id: "asc" }])),
  cards: {
    list: async () => (await at("employeeCard").findMany({ orderBy: { employeeId: "asc" } })).map((r) => read<EmployeeCard>(r)),
    get: async (employeeId) => { const r = await at("employeeCard").findUnique({ where: { employeeId } }); return r ? read<EmployeeCard>(r) : undefined; },
    save: (card, note) =>
      atomic(async () => {
        const version = ((await db().employeeCard.findUnique({ where: { employeeId: card.employeeId } }))?.version ?? 0) + 1;
        const { employeeId, ...rest } = write({ ...card, version } as unknown as Row, cardSpec);
        await (db().employeeCard as unknown as { upsert(a: object): Promise<unknown> }).upsert({ where: { employeeId }, create: { employeeId, ...rest }, update: rest });
        await at("cardVersion").create({ data: { id: newId("cv"), ...write({ employeeId: card.employeeId, version, config: card.config, savedBy: card.updatedBy, savedAt: card.updatedAt, note } as unknown as Row, cardSpec) } });
        return { ...card, version };
      }),
  },
  cardVersions: { list: async (employeeId) => (await at("cardVersion").findMany({ where: { employeeId }, orderBy: { version: "desc" } })).map((r) => read<CardVersion>(r)) },
  badges: { list: async (f) => (await db().employeeBadge.findMany({ where: f?.employeeId ? { employeeId: f.employeeId } : undefined, orderBy: [{ awardedAt: "asc" }, { badgeId: "asc" }] })).map((b) => ({ employeeId: b.employeeId, badgeId: b.badgeId, awardedAt: isoDay(b.awardedAt) })) },
  progress: { list: async () => db().employeeProgress.findMany() },
  chibis: table<EmployeeChibi>("employeeChibi", "cb", specs.chibi),
  employeeTraits: table<EmployeeTrait>("employeeTrait", "tr", specs.trait),
};
