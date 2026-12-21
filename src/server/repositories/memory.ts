/**
 * Bản lưu trữ tạm trong bộ nhớ máy chủ, dùng DỮ LIỆU MẪU.
 * Lưu ý: tắt ứng dụng là dữ liệu thêm/sửa sẽ quay về như ban đầu.
 */
import "server-only";
import { createSeedDatabase, type Database } from "@/server/data/seed";
import { hashSecret } from "@/server/auth/password";
import { DEMO_PASSWORD } from "@/server/data/demo";
import { DEFAULT_ATTENDANCE } from "@/domain/attendance/types";
import { composeShifts, rollupStatus } from "@/domain/scheduling/work-shift";
import { pull, push, sharedWrite } from "./shared-demo";
import type { Collection, Composed, Repository } from "./types";

const g = globalThis as unknown as { __staffDb?: Database };
function db(): Database {
  if (!g.__staffDb) g.__staffDb = createSeedDatabase();
  return g.__staffDb;
}

/** Mật khẩu chung của các tài khoản MẪU, băm một lần cho cả phiên chạy. */
let demo: Promise<string> | undefined;
const demoHash = () => (demo ??= hashSecret(DEMO_PASSWORD));

const clone = <T,>(v: T): T => structuredClone(v);
const nextId = (prefix: string) => `${prefix}-${++db().counters.id}`;

function collection<T extends { id: string }>(prefix: string, rows: () => T[]): Collection<T> {
  return {
    list: async (where) => clone(rows().filter((r) => !where || (Object.keys(where) as (keyof T)[]).every((k) => r[k] === where[k]))),
    get: async (id) => clone(rows().find((r) => r.id === id)),
    create: async (data) => {
      const row = { ...clone(data), id: nextId(prefix) } as T;
      rows().push(row);
      return clone(row);
    },
    update: async (id, data) => {
      const row = rows().find((r) => r.id === id);
      if (!row) throw new Error("Không tìm thấy dữ liệu cần cập nhật.");
      Object.assign(row, clone(data));
      return clone(row);
    },
    remove: async (id) => {
      const i = rows().findIndex((r) => r.id === id);
      if (i >= 0) rows().splice(i, 1);
    },
  };
}
const sch = () => db().scheduling;
/** Bộ dữ liệu mẫu tạo trước khi có tính năng Lịch từ ảnh thì chưa có phần này. */
const ai = () => (db().aiImports ??= { imports: [], images: [] });

function composed<View extends { id: string }, Row extends { id: string }>(prefix: string, rows: () => Row[], view: () => View[]): Composed<View, Row> {
  const { list, get } = collection(prefix, view);
  const { create, update, remove } = collection(prefix, rows);
  return { list, get, remove, create: async (data) => (await get((await create(data)).id))!, update: async (id, data) => (await update(id, data), (await get(id))!) };
}
const shiftViews = () => composeShifts(sch().workShifts, sch().shifts);
const scheduleViews = () => sch().schedules.map((x) => ({ ...x, status: rollupStatus(sch().workShifts.filter((w) => w.scheduleId === x.id).map((w) => w.status)) }));

export const memoryRepository: Repository = {
  refresh: pull,
  flush: push,
  atomic: sharedWrite,
  stores: {
    list: async () => clone(db().stores),
    get: async (id) => clone(db().stores.find((s) => s.id === id)),
    setPositions: async (id, positionIds) => {
      const store = db().stores.find((s) => s.id === id);
      if (!store) throw new Error("Không tìm thấy cửa hàng.");
      store.positionIds = [...positionIds];
    },
  },
  positions: (({ list, create }) => ({ list, create }))(collection("pos", () => db().positions)),
  skills: { list: async () => clone(db().skills) },
  employees: {
    list: async () => clone(db().employees),
    get: async (id) => clone(db().employees.find((e) => e.id === id)),
    create: async (data) => {
      const d = db();
      const n = ++d.counters.employee;
      const now = new Date().toISOString();
      const employee = { ...data, id: nextId("emp"), code: `NV${String(n).padStart(4, "0")}`, createdAt: now, updatedAt: now };
      d.employees.push(employee);
      return clone(employee);
    },
    update: async (id, data) => {
      const e = db().employees.find((x) => x.id === id);
      if (!e) throw new Error("Không tìm thấy nhân viên.");
      Object.assign(e, data, { updatedAt: new Date().toISOString() });
      return clone(e);
    },
  },
  assessments: {
    list: async (filter) => clone(db().assessments.filter((a) => !filter?.employeeId || a.employeeId === filter.employeeId)),
    create: async (data) => {
      const a = { ...data, id: nextId("as") };
      db().assessments.push(a);
      return clone(a);
    },
  },
  certifications: {
    list: async (filter) => clone(db().certifications.filter((c) => !filter?.employeeId || c.employeeId === filter.employeeId)),
  },
  users: {
    list: async () => clone(db().users),
    create: async (data) => {
      const rows = db().users;
      if (rows.some((u) => u.username === data.username)) return "USERNAME";
      if (data.employeeId && rows.some((u) => u.employeeId === data.employeeId)) return "EMPLOYEE";
      const row = { ...clone(data), id: nextId("u") };
      rows.push(row);
      return clone(row);
    },
    rename: async (id, username) => {
      const rows = db().users;
      if (rows.some((u) => u.username === username && u.id !== id)) return false;
      rows.find((u) => u.id === id)!.username = username;
      return true;
    },
    get: async (id) => clone(db().users.find((u) => u.id === id)),
    update: async (id, data) => {
      const u = db().users.find((x) => x.id === id);
      if (!u) throw new Error("Không tìm thấy tài khoản.");
      Object.assign(u, data);
      return clone(u);
    },
  },
  scheduling: {
    schedules: composed("sc", () => sch().schedules, scheduleViews),
    workShifts: collection("ws", () => sch().workShifts),
    shifts: {
      ...composed("sh", () => sch().shifts, shiftViews),
      listBetween: async (from, to) => clone(shiftViews().filter((s) => s.date >= from && s.date <= to)),
    },
    assignments: collection("asg", () => sch().assignments),
    templates: collection("tp", () => sch().templates),
    availability: collection("av", () => sch().availability),
    submissions: collection("sub", () => sch().submissions),
    shiftRequests: collection("rq", () => sch().shiftRequests),
    swapRequests: collection("sw", () => sch().swapRequests),
    proposals: collection("pr", () => sch().proposals),
    publications: collection("pub", () => sch().publications),
    notifications: collection("nt", () => sch().notifications),
    preferences: collection("pf", () => sch().preferences),
    rules: {
      get: async () => clone(sch().rules),
      save: async (rules) => {
        sch().rules = clone(rules);
      },
    },
  },
  payroll: {
    rates: collection("rc", () => db().payroll.rates),
    holidays: collection("hd", () => db().payroll.holidays),
    policies: collection("pp", () => db().payroll.policies),
    profiles: collection("cp", () => db().payroll.profiles),
    periods: collection("pe", () => db().payroll.periods),
    entries: collection("en", () => db().payroll.entries),
    runs: collection("rn", () => db().payroll.runs),
    approvals: collection("ap", () => db().payroll.approvals),
    payments: {
      list: collection("pm", () => db().payroll.payments).list,
      add: async (data) => {
        const rows = db().payroll.payments;
        if (rows.some((x) => x.runId === data.runId && x.employeeId === data.employeeId)) return null;
        const row = { ...clone(data), id: nextId("pm") };
        rows.push(row);
        return clone(row);
      },
    },
  },
  auth: {
    demoIds: async () => [...db().auth.demo],
    credentials: {
      get: async (id) => {
        const { auth } = db();
        return auth.credentials.get(id) ?? (auth.demo.has(id) ? demoHash() : undefined);
      },
      set: async (id, hash) => {
        db().auth.demo.delete(id);
        db().auth.credentials.set(id, hash);
      },
    },
    sessions: {
      ...(({ list, create }) => ({ list, create }))(collection("ss", () => db().auth.sessions)),
      revoke: async (m) => {
        db().auth.sessions = db().auth.sessions.filter((s) => s.tokenHash === m.except || (m.accountId && s.accountId !== m.accountId) || (m.tokenHash && s.tokenHash !== m.tokenHash));
      },
      removeExpired: async (now) => {
        db().auth.sessions = db().auth.sessions.filter((s) => Date.parse(s.expiresAt) > now);
      },
    },
    codes: {
      get: async (id) => clone(db().auth.codes.get(id)),
      set: async (id, code) => void db().auth.codes.set(id, clone(code)),
      countTry: async (id) => {
        const c = db().auth.codes.get(id);
        if (c) c.tries++;
      },
      take: async (id, hash) => db().auth.codes.get(id)?.hash === hash && db().auth.codes.delete(id),
      remove: async (id) => void db().auth.codes.delete(id),
    },
    attempts: {
      begin: async (keys, now, windowMs) => {
        const a = db().auth;
        a.attempts = a.attempts.filter((x) => x.at > now - windowMs);
        if (keys.some(([key, max]) => a.attempts.filter((x) => x.key === key).length >= max)) return null;
        const ticket = nextId("try");
        for (const [key] of keys) a.attempts.push({ key, at: now, ticket });
        return ticket;
      },
      succeed: async (ticket, clearKey) => {
        const a = db().auth;
        a.attempts = a.attempts.filter((x) => x.ticket !== ticket && x.key !== clearKey);
      },
    },
  },
  attendance: {
    settings: {
      list: async () => clone(db().attendance.settings),
      get: async (storeId) => clone(db().attendance.settings.find((s) => s.storeId === storeId) ?? { storeId, ...DEFAULT_ATTENDANCE }),
      save: async (data) => {
        const rows = db().attendance.settings;
        const i = rows.findIndex((s) => s.storeId === data.storeId);
        rows.splice(i < 0 ? rows.length : i, 1, clone(data));
      },
    },
    sessions: collection("qr", () => db().attendance.sessions),
    events: {
      list: collection("ev", () => db().attendance.events).list,
      // Kiểm tra trùng và ghi trong cùng một bước, như khóa duy nhất của database.
      add: async (data) => {
        const rows = db().attendance.events;
        if (rows.some((e) => (e.recordKey === data.recordKey && e.kind === data.kind) || (e.employeeId === data.employeeId && e.tokenHash === data.tokenHash))) return null;
        const row = { ...clone(data), id: nextId("ev") };
        rows.push(row);
        return clone(row);
      },
    },
    adjustments: (({ list, create }) => ({ list, create }))(collection("adj", () => sch().adjustments)),
  },
  aiImports: {
    imports: collection("imp", () => ai().imports),
    images: {
      create: async (data) => {
        const row = { ...clone(data), id: nextId("img") };
        ai().images.push(row);
        return clone(row);
      },
      get: async (id) => clone(ai().images.find((x) => x.id === id)),
      list: async (importId) => ai().images.filter((x) => x.importId === importId).sort((a, b) => a.position - b.position).map(({ data: _d, ...rest }) => clone(rest)),
      purge: async (importId, at) => {
        let n = 0;
        for (const x of ai().images) {
          if (x.importId !== importId || x.data === undefined) continue;
          delete x.data;
          x.purgedAt = at;
          n++;
        }
        return n;
      },
    },
  },
  leaveRequests: collection("lv", () => db().leaveRequests),
  laborCosts: { list: async () => clone(db().laborCosts) },
  audit: {
    add: async (entry) => {
      db().auditLog.unshift({ ...entry, id: nextId("log"), at: new Date().toISOString() });
    },
    list: async (limit = 50) => clone(db().auditLog.slice(0, limit)),
    listFor: async (entity, entityId) => clone(db().auditLog.filter((l) => l.entity === entity && (!entityId || l.entityId === entityId))),
  },
  cardStats: { list: async () => clone(db().cardStats) },
  statProfiles: {
    list: async () => clone(db().statProfiles),
    upsert: async (data) => {
      const d = db();
      const now = new Date().toISOString();
      const existing = d.statProfiles.find((p) => p.storeId === data.storeId && (p.positionId ?? "") === (data.positionId ?? ""));
      if (existing) {
        Object.assign(existing, { statIds: [...data.statIds], updatedAt: now });
        return clone(existing);
      }
      const created = { ...data, statIds: [...data.statIds], id: nextId("sp"), updatedAt: now };
      d.statProfiles.push(created);
      return clone(created);
    },
    remove: async (id) => {
      const d = db();
      d.statProfiles = d.statProfiles.filter((p) => p.id !== id);
    },
  },
  rankChanges: {
    list: async (filter) =>
      clone(db().rankChanges.filter((r) => (!filter?.employeeId || r.employeeId === filter.employeeId) && (!filter?.status || r.status === filter.status))),
    get: async (id) => clone(db().rankChanges.find((r) => r.id === id)),
    create: async (data) => {
      const r = { ...data, id: nextId("rk") };
      db().rankChanges.push(r);
      return clone(r);
    },
    update: async (id, data) => {
      const r = db().rankChanges.find((x) => x.id === id);
      if (!r) throw new Error("Không tìm thấy đề xuất xếp hạng.");
      Object.assign(r, data);
      return clone(r);
    },
  },
  cardTemplates: {
    list: async () => clone(db().cardTemplates),
    create: async (data) => {
      const t = { ...data, id: nextId("tpl"), createdAt: new Date().toISOString() };
      db().cardTemplates.push(t);
      return clone(t);
    },
    update: async (id, data) => {
      const t = db().cardTemplates.find((x) => x.id === id);
      if (!t) throw new Error("Không tìm thấy mẫu thẻ.");
      Object.assign(t, data);
      return clone(t);
    },
  },
  cards: {
    list: async () => clone(db().cards),
    get: async (employeeId) => clone(db().cards.find((c) => c.employeeId === employeeId)),
    save: async (card, note) => {
      const d = db();
      const existing = d.cards.find((c) => c.employeeId === card.employeeId);
      const version = (existing?.version ?? 0) + 1;
      const saved = { ...clone(card), version };
      if (existing) Object.assign(existing, saved);
      else d.cards.push(saved);
      d.cardVersions.push({ id: nextId("cv"), employeeId: card.employeeId, version, config: clone(card.config), savedBy: card.updatedBy, savedAt: card.updatedAt, note });
      return clone(saved);
    },
  },
  cardVersions: {
    list: async (employeeId) => clone(db().cardVersions.filter((v) => v.employeeId === employeeId).sort((a, b) => b.version - a.version)),
  },
  badges: { list: async (filter) => clone(db().employeeBadges.filter((b) => !filter?.employeeId || b.employeeId === filter.employeeId)) },
  progress: { list: async () => clone(db().progress) },
  chibis: collection("cb", () => db().chibis),
  employeeTraits: collection("tr", () => db().employeeTraits),
};
