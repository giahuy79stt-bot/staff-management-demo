/**
 * CÔNG THỨC LƯƠNG – hàm thuần, không đọc dữ liệu, không tự đoán quy tắc còn thiếu.
 * Mỗi phút làm thuộc đúng một loại (ngày lễ > ngày nghỉ > ngày thường, rồi xét tăng ca), nên hệ số không nhân chồng và không tính trùng.
 */
import { clockOf, dateOf, type WorkVisit } from "@/domain/attendance/record";
import { addDays, dayNumber, toMinutes, weekdayOf } from "@/domain/scheduling/time";
import { TIME_KIND_LABEL, TIME_KINDS, type PayHoliday, type PayLine, type PayProblem, type PayProfile, type PayrollEntry, type PayrollPolicy, type Payslip, type PayTimeKind, type RateConfig } from "./types";

export interface PayPerson { id: string; code: string; name: string; primaryStoreId: string; startDate: string; endDate?: string }
export interface PayInput {
  from: string;
  to: string;
  people: PayPerson[];
  visits: WorkVisit[];
  profiles: PayProfile[];
  rates: RateConfig[];
  holidays: PayHoliday[];
  policy: PayrollPolicy | undefined;
  entries: PayrollEntry[];
}

const vnd = (n: number) => `${n.toLocaleString("vi-VN")}đ`;
const hours = (m: number) => `${Number((m / 60).toFixed(2)).toLocaleString("vi-VN")} giờ`;
const factor = (p: number) => (p / 100).toLocaleString("vi-VN", { maximumFractionDigits: 2 });
const day = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
const money = (minutes: number, rate: number, percent: number) => Math.round((minutes * rate * percent) / 6000);
const days = (a: string, b: string) => Math.max(0, dayNumber(b) - dayNumber(a) + 1);
const inMonth = (iso: string) => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).getUTCDate();

/** Bộ riêng của cửa hàng thắng bộ chung. Chỉ xét bộ còn dùng. */
export function rateFor(rates: RateConfig[], storeId: string, date: string) {
  const live = rates.filter((r) => !r.replacedAt && r.from <= date && (!r.to || date <= r.to));
  return live.find((r) => r.storeId === storeId) ?? live.find((r) => !r.storeId);
}
export const profileAt = (profiles: PayProfile[], employeeId: string, date: string) =>
  profiles.filter((p) => p.employeeId === employeeId && p.from <= date).sort((a, b) => b.from.localeCompare(a.from) || b.version - a.version)[0];

interface Piece { kind: PayTimeKind; date: string; minutes: number; night: number; holidayId?: string }

/** Tách một lượt làm thành các đoạn cùng loại, cùng ngày. `before` là số phút đã làm trước đó trong ngày, ở mọi cửa hàng. */
export function splitVisit(v: WorkVisit, config: RateConfig, holidays: PayHoliday[], policy: PayrollPolicy, before: number): Piece[] {
  const [a, b] = [v.in!, v.out!];
  const raw = b - a;
  const net = raw - (policy.breakMinutes && raw >= policy.breakOver ? policy.breakMinutes : 0);
  const target = Math.max(0, Math.round(net / policy.roundTo) * policy.roundTo);
  const [nf, nt] = config.nightPercent ? [toMinutes(config.nightFrom!), toMinutes(config.nightTo!)] : [0, 0];
  const pieces: Piece[] = [];
  const byDate = new Map<string, { type: "NORMAL" | "REST_DAY" | "HOLIDAY"; holidayId?: string }>();
  for (let m = a, n = 0; n < Math.min(raw, target); m++, n++) {
    const date = dateOf(m);
    let info = byDate.get(date);
    if (!info) {
      const holiday = holidays.find((h) => h.date === date);
      byDate.set(date, (info = holiday ? { type: "HOLIDAY", holidayId: holiday.id } : { type: config.restWeekdays.includes(weekdayOf(date)) ? "REST_DAY" : "NORMAL" }));
    }
    const over = config.overtimeBasis === "OVER_DAILY_MINUTES" ? before + n >= config.overtimeAfter! : config.overtimeBasis === "OUTSIDE_SHIFT" && (!v.planned || m < v.planned[0] || m >= v.planned[1]);
    const kind: PayTimeKind = !over ? info.type : info.type === "NORMAL" ? "OVERTIME" : info.type === "REST_DAY" ? "REST_DAY_OVERTIME" : "HOLIDAY_OVERTIME";
    const clock = m % 1440;
    const night = !!config.nightPercent && (nf < nt ? clock >= nf && clock < nt : clock >= nf || clock < nt);
    let p = pieces.find((x) => x.kind === kind && x.date === date);
    if (!p) pieces.push((p = { kind, date, minutes: 0, night: 0, holidayId: info.holidayId }));
    p.minutes++;
    if (night) p.night++;
  }
  // Làm tròn lên thì cộng vào đoạn cuối.
  if (target > raw && pieces.length) pieces.at(-1)!.minutes += target - raw;
  return pieces;
}

/** Chia số tiền theo tỷ trọng, phần lẻ dồn cho người có phần dư lớn nhất để tổng luôn khớp. */
export function allocate(amount: number, weights: [string, number][]): Record<string, number> {
  const total = weights.reduce((n, [, w]) => n + w, 0);
  if (!total) return {};
  const rows = weights.map(([id, w]) => ({ id, exact: (amount * w) / total, value: Math.trunc((amount * w) / total) }));
  let left = amount - rows.reduce((n, r) => n + r.value, 0);
  for (const r of [...rows].sort((x, y) => Math.abs(y.exact - y.value) - Math.abs(x.exact - x.value))) {
    if (!left) break;
    r.value += Math.sign(left);
    left -= Math.sign(left);
  }
  return Object.fromEntries(rows.map((r) => [r.id, r.value]));
}

/** Lương cố định của kỳ, tách theo từng phiên bản hồ sơ có hiệu lực. */
function baseLines(i: PayInput, p: PayPerson, policy: PayrollPolicy, workedDates: string[], problem: (m: string) => void): PayLine[] {
  const first = p.startDate > i.from ? p.startDate : i.from;
  const last = p.endDate && p.endDate < i.to ? p.endDate : i.to;
  const spans: { profile: PayProfile; from: string; to: string }[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const profile = profileAt(i.profiles, p.id, d);
    if (!profile) continue;
    const s = spans.at(-1);
    if (s?.profile.id === profile.id) s.to = d;
    else spans.push({ profile, from: d, to: d });
  }
  const length = days(i.from, i.to);
  const wholeMonth = length >= 28 && length <= 31;
  return spans.flatMap(({ profile, from, to }): PayLine[] => {
    if (profile.payType === "HOURLY") return [];
    const salary = profile.monthlySalary;
    if (!salary) return problem("Hồ sơ lương chưa có lương tháng."), [];
    const head = { kind: "BASE" as const, label: `Lương cố định ${day(from)}–${day(to)}`, source: "PROFILE" as const, sourceId: profile.id };
    if (policy.proration === "STANDARD_DAYS") {
      const worked = workedDates.filter((d) => d >= from && d <= to).length;
      const paid = Math.min(worked, policy.standardDays!);
      return [{ ...head, amount: Math.round((salary * paid) / policy.standardDays!), formula: `${vnd(salary)} × ${paid} ngày công ÷ ${policy.standardDays} ngày` }];
    }
    if (wholeMonth) return [{ ...head, amount: Math.round((salary * days(from, to)) / length), formula: from === i.from && to === i.to ? `Đủ kỳ: ${vnd(salary)}` : `${vnd(salary)} × ${days(from, to)} ÷ ${length} ngày` }];
    // Kỳ ngắn hoặc dài hơn một tháng: tính theo số ngày của từng tháng.
    const parts = new Map<string, number>();
    for (let d = from; d <= to; d = addDays(d, 1)) parts.set(d.slice(0, 7), (parts.get(d.slice(0, 7)) ?? 0) + 1);
    const list = [...parts].map(([month, n]) => ({ n, of: inMonth(`${month}-01`) }));
    return [{ ...head, amount: Math.round(list.reduce((s, x) => s + (salary * x.n) / x.of, 0)), formula: list.map((x) => `${vnd(salary)} × ${x.n} ÷ ${x.of} ngày`).join(" + ") }];
  });
}

export function calculatePayroll(i: PayInput): { slips: Payslip[]; problems: PayProblem[] } {
  const problems: PayProblem[] = [];
  if (!i.policy) return { slips: [], problems: [{ employeeId: "", name: "Cấu hình lương", message: "Chưa có quy tắc tính lương. Chủ doanh nghiệp cần đặt ở Cấu hình lương." }] };
  const policy = i.policy;
  const slips = i.people.flatMap((p): Payslip[] => {
    const visits = i.visits.filter((v) => v.employeeId === p.id && v.date >= i.from && v.date <= i.to).sort((a, b) => (a.in ?? a.planned?.[0] ?? 0) - (b.in ?? b.planned?.[0] ?? 0));
    const entries = i.entries.filter((e) => e.employeeId === p.id && !e.voidedAt);
    const said = new Set<string>();
    const problem = (message: string) => {
      if (said.has(message)) return;
      said.add(message);
      problems.push({ employeeId: p.id, name: p.name, message });
    };
    const last = p.endDate && p.endDate < i.to ? p.endDate : i.to;
    const current = profileAt(i.profiles, p.id, last);
    const salaried = !!current && current.payType !== "HOURLY" && p.startDate <= i.to && (!p.endDate || p.endDate >= i.from);
    if (!visits.length && !entries.length && !salaried) return [];
    const waiting = visits.filter((v) => !v.settled);
    if (waiting.length) problem(`Còn ${waiting.length} lượt chấm công thiếu giờ vào hoặc giờ ra (${waiting.slice(0, 3).map((v) => day(v.date)).join(", ")}${waiting.length > 3 ? "…" : ""}).`);
    if (!current) {
      problem("Chưa có hồ sơ lương có hiệu lực trong kỳ.");
      return [];
    }

    const worked = visits.filter((v) => v.settled && !v.absent && v.in !== null && v.out !== null && v.out > v.in);
    const lines: PayLine[] = baseLines(i, p, policy, [...new Set(worked.map((v) => v.date))], problem);
    const minutesByStore = new Map<string, number>();
    const doneOnDate = new Map<string, number>();
    let included = Math.round((current.payType === "MIXED" ? (current.includedHours ?? 0) : 0) * 60);
    let paidMinutes = 0;
    for (const v of worked) {
      const profile = profileAt(i.profiles, p.id, v.date);
      const config = rateFor(i.rates, v.storeId, v.date);
      if (!profile) { problem(`Chưa có hồ sơ lương cho ngày ${day(v.date)}.`); continue; }
      if (!config) { problem(`Chưa có hệ số lương cho ngày ${day(v.date)} tại cửa hàng của ca.`); continue; }
      const pieces = splitVisit(v, config, i.holidays, policy, doneOnDate.get(v.date) ?? 0);
      const total = pieces.reduce((n, x) => n + x.minutes, 0);
      doneOnDate.set(v.date, (doneOnDate.get(v.date) ?? 0) + total);
      minutesByStore.set(v.storeId, (minutesByStore.get(v.storeId) ?? 0) + total);
      paidMinutes += total;
      if (profile.payType === "MIXED" && profile.includedHours === undefined) problem("Lương kết hợp chưa ghi số giờ đã gồm trong lương cố định.");
      const rate = profile.hourlyRate ?? (profile.payType === "MONTHLY" && policy.standardHours && profile.monthlySalary ? Math.round(profile.monthlySalary / policy.standardHours) : undefined);
      const evidence = `${v.planned ? `Lịch ${clockOf(v.planned[0])}–${clockOf(v.planned[1])}` : "Ngoài lịch"}, chấm công ${clockOf(v.in!)}–${clockOf(v.out!)}`;
      const from = { storeId: v.storeId, source: "SHIFT" as const, sourceId: v.key, evidence };
      for (const x of pieces) {
        const percent = config.values[x.kind];
        const label = `${v.name} ${day(x.date)}`;
        let pay = x.minutes;
        if (x.kind === "NORMAL" && profile.payType === "MONTHLY") pay = 0;
        if (x.kind === "NORMAL" && profile.payType === "MIXED") {
          const free = Math.min(included, x.minutes);
          included -= free;
          pay -= free;
        }
        if (pay < x.minutes) lines.push({ ...from, kind: "HOURLY", label, timeKind: x.kind, minutes: x.minutes - pay, amount: 0, formula: `${hours(x.minutes - pay)} đã gồm trong lương cố định` });
        if (pay && !rate) problem("Chưa có mức lương giờ để tính tăng ca hoặc ngày lễ: hãy nhập lương giờ trong hồ sơ, hoặc số giờ chuẩn trong Cấu hình lương.");
        else if (pay) lines.push({ ...from, kind: "HOURLY", label, timeKind: x.kind, minutes: pay, rate, percent, amount: money(pay, rate!, percent), formula: `${hours(pay)} × ${vnd(rate!)} × ${factor(percent)} (${TIME_KIND_LABEL[x.kind].toLowerCase()})` });
        if (x.night && config.nightPercent && rate) lines.push({ ...from, kind: "NIGHT", label: `Ca đêm ${day(x.date)}`, timeKind: x.kind, minutes: x.night, rate, percent: config.nightPercent, amount: money(x.night, rate, config.nightPercent), formula: `${hours(x.night)} ban đêm × ${vnd(rate)} × ${config.nightPercent}%` });
      }
    }
    // Lương ngày lễ được hưởng: khoản riêng, chỉ cho người lương giờ (lương tháng đã gồm).
    for (const h of i.holidays.filter((x) => x.paidMinutes > 0 && x.date >= i.from && x.date <= i.to && x.date >= p.startDate && (!p.endDate || x.date <= p.endDate))) {
      const profile = profileAt(i.profiles, p.id, h.date);
      if (profile?.payType === "HOURLY" && profile.hourlyRate) lines.push({ kind: "HOLIDAY_PAY", label: `Hưởng lương ngày lễ ${h.name}`, minutes: h.paidMinutes, rate: profile.hourlyRate, percent: 100, amount: money(h.paidMinutes, profile.hourlyRate, 100), formula: `${hours(h.paidMinutes)} × ${vnd(profile.hourlyRate)}, dù có đi làm hay không`, source: "HOLIDAY", sourceId: h.id });
    }
    current.components.forEach((c, n) => {
      const times = c.basis === "PER_MONTH" ? 1 : c.basis === "PER_SHIFT" ? worked.length : paidMinutes / 60;
      const amount = Math.round(c.amount * times);
      if (amount) lines.push({ kind: c.kind, label: c.name, amount, formula: c.basis === "PER_MONTH" ? `${vnd(c.amount)} mỗi kỳ` : c.basis === "PER_SHIFT" ? `${vnd(c.amount)} × ${worked.length} ca` : `${vnd(c.amount)} × ${hours(paidMinutes)}`, source: "COMPONENT", sourceId: `${current.id}:${n}` });
    });
    for (const e of entries) lines.push({ kind: e.kind, label: e.name, amount: e.amount, formula: `Nhập trong kỳ: ${e.reason}`, source: "ENTRY", sourceId: e.id });

    const slip = totals({ employeeId: p.id, code: p.code, name: p.name, payType: current.payType, actualMinutes: worked.reduce((n, v) => n + v.out! - v.in!, 0), paidMinutes, lines }, minutesByStore, p.primaryStoreId);
    if (slip.net < 0) problem("Khấu trừ lớn hơn thu nhập, thực nhận đang âm.");
    return [slip];
  });
  return { slips: slips.sort((a, b) => a.code.localeCompare(b.code)), problems };
}

const isDeduction = (l: PayLine) => l.kind === "DEDUCTION";
function totals(s: Omit<Payslip, "gross" | "deductions" | "net" | "byStore">, minutesByStore: Map<string, number>, primaryStoreId: string): Payslip {
  const earn = s.lines.filter((l) => !isDeduction(l));
  const gross = earn.reduce((n, l) => n + l.amount, 0);
  const deductions = s.lines.filter(isDeduction).reduce((n, l) => n + l.amount, 0);
  const byStore: Record<string, number> = {};
  const add = (id: string, n: number) => { if (n) byStore[id] = (byStore[id] ?? 0) + n; };
  for (const l of earn) if (l.storeId) add(l.storeId, l.amount);
  const shared = earn.filter((l) => !l.storeId).reduce((n, l) => n + l.amount, 0);
  const weights: [string, number][] = minutesByStore.size ? [...minutesByStore] : [[primaryStoreId, 1]];
  for (const [id, n] of Object.entries(allocate(shared, weights))) add(id, n);
  return { ...s, gross, deductions, net: gross - deductions, byStore };
}

/** Phiên bản điều chỉnh sau duyệt: chỉ giữ người có chênh lệch, một dòng nêu rõ số cũ và số mới. */
export function correctionSlips(now: Payslip[], approved: Payslip[], runId: string): Payslip[] {
  const ids = new Set([...now, ...approved].map((s) => s.employeeId));
  const sum = (list: Payslip[], f: (s: Payslip) => number) => list.reduce((n, s) => n + f(s), 0);
  return [...ids].flatMap((id): Payslip[] => {
    const next = now.find((s) => s.employeeId === id);
    const old = approved.filter((s) => s.employeeId === id);
    const [gross, deductions] = [(next?.gross ?? 0) - sum(old, (s) => s.gross), (next?.deductions ?? 0) - sum(old, (s) => s.deductions)];
    if (!gross && !deductions) return [];
    const who = next ?? old[0];
    const byStore: Record<string, number> = { ...(next?.byStore ?? {}) };
    for (const s of old) for (const [k, v] of Object.entries(s.byStore)) byStore[k] = (byStore[k] ?? 0) - v;
    for (const k of Object.keys(byStore)) if (!byStore[k]) delete byStore[k];
    const before = sum(old, (s) => s.net);
    return [{
      ...who, actualMinutes: (next?.actualMinutes ?? 0) - sum(old, (s) => s.actualMinutes), paidMinutes: (next?.paidMinutes ?? 0) - sum(old, (s) => s.paidMinutes), gross, deductions, net: gross - deductions, byStore,
      lines: [{ kind: "CORRECTION", label: "Chênh lệch so với các lần đã duyệt", amount: gross - deductions, formula: `Tính lại ${vnd(next?.net ?? 0)} − đã duyệt ${vnd(before)}`, source: "RUN", sourceId: runId }, ...(next?.lines ?? []).map((l) => ({ ...l, label: `(Tính lại) ${l.label}` }))],
    }];
  }).sort((a, b) => a.code.localeCompare(b.code));
}

/** Hệ số thấp hơn mức tham khảo của luật: cảnh báo, không chặn. */
export function belowLegal(values: Record<PayTimeKind, number>, min: Record<PayTimeKind, number>) {
  return TIME_KINDS.filter((k) => values[k] < min[k]).map((k) => `${TIME_KIND_LABEL[k]} ${values[k]}% thấp hơn ${min[k]}%`);
}
