/**
 * Bản lưu trữ tạm trong bộ nhớ máy chủ, dùng DỮ LIỆU MẪU.
 * Lưu ý: tắt ứng dụng là dữ liệu thêm/sửa sẽ quay về như ban đầu.
 */
import "server-only";
import { createSeedDatabase, type Database } from "@/server/data/seed";
import type { Repository } from "./types";

const g = globalThis as unknown as { __staffDb?: Database };
function db(): Database {
  if (!g.__staffDb) g.__staffDb = createSeedDatabase();
  return g.__staffDb;
}

const clone = <T,>(v: T): T => structuredClone(v);
const nextId = (prefix: string) => `${prefix}-${++db().counters.id}`;

export const memoryRepository: Repository = {
  stores: {
    list: async () => clone(db().stores),
    get: async (id) => clone(db().stores.find((s) => s.id === id)),
  },
  positions: { list: async () => clone(db().positions) },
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
    get: async (id) => clone(db().users.find((u) => u.id === id)),
    update: async (id, data) => {
      const u = db().users.find((x) => x.id === id);
      if (!u) throw new Error("Không tìm thấy tài khoản.");
      Object.assign(u, data);
      return clone(u);
    },
  },
  shifts: {
    listBetween: async (from, to) => clone(db().shifts.filter((s) => s.date >= from && s.date <= to)),
  },
  leaveRequests: { list: async () => clone(db().leaveRequests) },
  laborCosts: { list: async () => clone(db().laborCosts) },
  audit: {
    add: async (entry) => {
      db().auditLog.unshift({ ...entry, id: nextId("log"), at: new Date().toISOString() });
    },
    list: async (limit = 50) => clone(db().auditLog.slice(0, limit)),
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
};
