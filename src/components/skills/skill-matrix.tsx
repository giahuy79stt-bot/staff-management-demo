"use client";
import { useActionState, useMemo, useState } from "react";
import { X, Search } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Badge, StoreTag } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Notice } from "@/components/ui/states";
import { LEVEL_BG } from "@/components/ui/level";
import { LEVEL_LABEL } from "@/domain/labels";
import { levelToRank } from "@/domain/ranking";
import { RankChip } from "@/components/ui/rank";
import { formatDate, cn } from "@/lib/format";
import { addAssessmentAction } from "@/server/actions/skills";
import type { Certification, Position, Skill, SkillAssessment, Store } from "@/domain/types";

type Emp = { id: string; code: string; fullName: string; avatarDataUrl?: string; primaryStoreId: string; crossStoreIds: string[]; positionIds: string[] };
export type MatrixData = {
  employees: Emp[];
  skills: Skill[];
  stores: Store[];
  positions: Position[];
  assessments: SkillAssessment[];
  certifications: Certification[];
  assessorNames: Record<string, string>;
  canAssess: boolean;
  assessableStoreIds: string[];
};

const key = (e: string, s: string, st: string) => `${e}|${s}|${st}`;
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();
const ALL = "__all";
type Tab = "matrix" | "positions" | "history" | "certs";

export function SkillMatrix({ data }: { data: MatrixData }) {
  const [tab, setTab] = useState<Tab>("matrix");
  const [store, setStore] = useState(data.stores[0]?.id ?? ALL);
  const [q, setQ] = useState("");
  const [skill, setSkill] = useState("");
  const [position, setPosition] = useState("");
  const [selected, setSelected] = useState<{ employeeId: string; skillId: string } | null>(null);

  /** Level hiện tại = đánh giá mới nhất cho từng (nhân viên, kỹ năng, cửa hàng). */
  const latest = useMemo(() => {
    const m: Record<string, SkillAssessment> = {};
    for (const a of data.assessments) {
      const k = key(a.employeeId, a.skillId, a.storeId);
      if (!m[k] || a.assessedAt > m[k].assessedAt || (a.assessedAt === m[k].assessedAt && a.id > m[k].id)) m[k] = a;
    }
    return m;
  }, [data.assessments]);

  const levelAt = (e: string, s: string, st: string) => latest[key(e, s, st)]?.level ?? 0;
  const levelFor = (e: Emp, s: string) => (store === ALL ? Math.max(0, ...[e.primaryStoreId, ...e.crossStoreIds].map((st) => levelAt(e.id, s, st))) : levelAt(e.id, s, store));

  const storeById = Object.fromEntries(data.stores.map((s) => [s.id, s]));
  const skillById = Object.fromEntries(data.skills.map((s) => [s.id, s]));
  const posFilter = data.positions.find((p) => p.id === position);

  const employees = data.employees.filter(
    (e) =>
      (store === ALL || e.primaryStoreId === store || e.crossStoreIds.includes(store)) &&
      (!q || fold(`${e.fullName} ${e.code}`).includes(fold(q))) &&
      (!position || e.positionIds.includes(position)),
  );
  const skills = data.skills.filter((s) => (!skill || s.id === skill) && (!posFilter || posFilter.requirements.some((r) => r.skillId === s.id)));
  const select = "rounded-xl border border-border bg-surface px-3 py-2 text-sm";

  return (
    <div className="grid grid-cols-1 gap-4">
      <Card className="flex flex-wrap items-center gap-2 p-4">
        <div className="mr-2 flex rounded-xl border border-border p-1" role="tablist" aria-label="Chế độ xem">
          {([["matrix", "Bản đồ"], ["positions", "Theo vị trí"], ["history", "Lịch sử đánh giá"], ["certs", "Chứng nhận"]] as [Tab, string][]).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("rounded-lg px-3 py-1.5 text-sm font-medium", tab === k ? "bg-primary text-primary-fg" : "text-muted hover:text-text")}>
              {label}
            </button>
          ))}
        </div>
        <select aria-label="Cửa hàng" value={store} onChange={(e) => setStore(e.target.value)} className={select}>
          {data.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          <option value={ALL}>Tất cả cửa hàng (hạng cao nhất)</option>
        </select>
        <label className="relative">
          <span className="sr-only">Tìm nhân viên</span>
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm nhân viên…" className="w-48 rounded-xl border border-border bg-surface py-2 pl-9 pr-3 text-sm" />
        </label>
        <select aria-label="Kỹ năng" value={skill} onChange={(e) => setSkill(e.target.value)} className={select}>
          <option value="">Tất cả kỹ năng</option>
          {data.skills.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select aria-label="Vị trí" value={position} onChange={(e) => setPosition(e.target.value)} className={select}>
          <option value="">Tất cả vị trí</option>
          {data.positions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Card>

      {tab === "matrix" && (
        <Card>
          <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-3 text-xs text-muted">
            <span>Chú thích:</span>
            {[1, 2, 3, 4, 5].map((l) => (
              <span key={l} className="inline-flex items-center gap-1.5"><span className={cn("inline-grid size-5 place-items-center rounded font-display text-[11px] font-bold", LEVEL_BG[l])}>{levelToRank(l)}</span>{LEVEL_LABEL[l]}</span>
            ))}
            <span className="ml-auto">Bấm vào ô để xem lịch sử{data.canAssess && " và đánh giá"}</span>
          </div>
          {employees.length === 0 || skills.length === 0 ? (
            <EmptyState title="Không có dữ liệu phù hợp bộ lọc" />
          ) : (
            <div className="overflow-auto">
              <table className="border-separate border-spacing-0 text-sm">
                <thead>
                  <tr>
                    <th className="sticky left-0 top-0 z-20 min-w-56 border-b border-border bg-surface px-4 py-3 text-left text-xs uppercase tracking-wider text-muted">Nhân viên</th>
                    {skills.map((s) => (
                      <th key={s.id} className="sticky top-0 z-10 h-36 min-w-12 border-b border-border bg-surface px-1 align-bottom">
                        <span className="mx-auto block w-6 whitespace-nowrap text-left text-xs font-medium [writing-mode:vertical-rl] rotate-180" title={s.name}>{s.name}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {employees.map((e) => (
                    <tr key={e.id}>
                      <th scope="row" className="sticky left-0 z-10 border-b border-border bg-surface px-4 py-2 text-left font-normal">
                        <div className="flex items-center gap-2">
                          <Avatar name={e.fullName} src={e.avatarDataUrl} size={28} />
                          <span>
                            <span className="block whitespace-nowrap font-medium">{e.fullName}</span>
                            <span className="block text-xs text-muted">{e.code}{store !== ALL && e.primaryStoreId !== store && " · làm chéo"}</span>
                          </span>
                        </div>
                      </th>
                      {skills.map((s) => {
                        const lv = levelFor(e, s.id);
                        const req = posFilter?.requirements.find((r) => r.skillId === s.id);
                        const below = req && lv < req.minLevel;
                        return (
                          <td key={s.id} className="border-b border-border p-1 text-center">
                            <button
                              onClick={() => setSelected({ employeeId: e.id, skillId: s.id })}
                              className={cn("grid size-10 place-items-center rounded-lg font-display font-bold transition hover:ring-2 hover:ring-primary", lv ? LEVEL_BG[lv] : "bg-surface-2/50 text-muted", below && "ring-2 ring-danger")}
                              aria-label={`${e.fullName} – ${s.name}: ${lv ? `Hạng ${levelToRank(lv)}` : "chưa đánh giá"}`}
                            >
                              {levelToRank(lv) ?? "·"}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {posFilter && <p className="border-t border-border px-5 py-3 text-xs text-muted">Viền đỏ: chưa đạt cấp tối thiểu của vị trí {posFilter.name}.</p>}
        </Card>
      )}

      {tab === "positions" && <PositionsView data={data} store={store} levelAt={levelAt} storeById={storeById} skillById={skillById} position={position} />}
      {tab === "history" && <HistoryView data={data} store={store} employees={employees} skillById={skillById} storeById={storeById} skill={skill} />}
      {tab === "certs" && <CertsView data={data} employees={employees} />}

      {selected && (
        <CellPanel
          data={data}
          employee={data.employees.find((e) => e.id === selected.employeeId)!}
          skill={skillById[selected.skillId]}
          defaultStore={store === ALL ? data.employees.find((e) => e.id === selected.employeeId)!.primaryStoreId : store}
          storeById={storeById}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function PositionsView({ data, store, levelAt, storeById, skillById, position }: {
  data: MatrixData; store: string; levelAt: (e: string, s: string, st: string) => number;
  storeById: Record<string, Store>; skillById: Record<string, Skill>; position: string;
}) {
  const stores = store === ALL ? data.stores : data.stores.filter((s) => s.id === store);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {stores.flatMap((st) =>
        data.positions
          .filter((p) => st.positionIds.includes(p.id) && (!position || p.id === position))
          .map((p) => {
            const candidates = data.employees.filter((e) => e.primaryStoreId === st.id || e.crossStoreIds.includes(st.id));
            const eligible = candidates.filter((e) => p.requirements.every((r) => levelAt(e.id, r.skillId, st.id) >= r.minLevel));
            return (
              <Card key={st.id + p.id}>
                <CardHeader
                  title={<span className="flex items-center gap-2">{p.name} <StoreTag name={storeById[st.id].name} color={storeById[st.id].color} /></span>}
                  subtitle={`Yêu cầu: ${p.requirements.map((r) => `${skillById[r.skillId]?.name} ≥ ${levelToRank(r.minLevel)}`).join(" · ")}`}
                  action={<Badge tone={eligible.length ? "xp" : "danger"}>{eligible.length} đủ điều kiện</Badge>}
                />
                {eligible.length === 0 ? <EmptyState title="Chưa có nhân viên đủ điều kiện" description="Cần đào tạo hoặc đánh giá thêm." /> : (
                  <ul className="flex flex-wrap gap-2 p-4">
                    {eligible.map((e) => (
                      <li key={e.id} className="flex items-center gap-2 rounded-xl border border-border px-2.5 py-1.5 text-sm">
                        <Avatar name={e.fullName} src={e.avatarDataUrl} size={24} />
                        {e.fullName}
                        {e.primaryStoreId !== st.id && <Badge tone="primary">làm chéo</Badge>}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          }),
      )}
    </div>
  );
}

function HistoryView({ data, store, employees, skillById, storeById, skill }: {
  data: MatrixData; store: string; employees: Emp[]; skillById: Record<string, Skill>; storeById: Record<string, Store>; skill: string;
}) {
  const ids = new Set(employees.map((e) => e.id));
  const name = Object.fromEntries(data.employees.map((e) => [e.id, e.fullName]));
  const rows = data.assessments
    .filter((a) => ids.has(a.employeeId) && (store === ALL || a.storeId === store) && (!skill || a.skillId === skill))
    .sort((a, b) => b.assessedAt.localeCompare(a.assessedAt) || b.id.localeCompare(a.id))
    .slice(0, 200);
  return (
    <Card>
      <CardHeader title="Lịch sử đánh giá" subtitle="Mỗi lần đánh giá được lưu lại, không ghi đè (tối đa 200 dòng gần nhất)" />
      {rows.length === 0 ? <EmptyState title="Chưa có lịch sử" /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted">
              <tr><th className="px-4 py-2">Ngày</th><th className="px-4 py-2">Nhân viên</th><th className="px-4 py-2">Kỹ năng</th><th className="px-4 py-2">Cửa hàng</th><th className="px-4 py-2">Hạng</th><th className="px-4 py-2">Người đánh giá</th><th className="px-4 py-2">Ghi chú</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2 tabular-nums">{formatDate(a.assessedAt)}</td>
                  <td className="px-4 py-2">{name[a.employeeId]}</td>
                  <td className="px-4 py-2">{skillById[a.skillId]?.name}</td>
                  <td className="px-4 py-2">{storeById[a.storeId]?.name}</td>
                  <td className="px-4 py-2"><RankChip level={a.level} size="sm" withLabel /></td>
                  <td className="px-4 py-2">{data.assessorNames[a.assessorId] ?? "—"}</td>
                  <td className="px-4 py-2 text-muted">{a.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function CertsView({ data, employees }: { data: MatrixData; employees: Emp[] }) {
  const ids = new Set(employees.map((e) => e.id));
  const name = Object.fromEntries(data.employees.map((e) => [e.id, e.fullName]));
  const today = new Date().toISOString().slice(0, 10);
  const rows = data.certifications.filter((c) => ids.has(c.employeeId)).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  return (
    <Card>
      <CardHeader title="Lịch sử đào tạo và chứng nhận" subtitle="Thêm chứng nhận mới sẽ có khi kết nối database" />
      {rows.length === 0 ? <EmptyState title="Chưa có chứng nhận" /> : (
        <ul className="divide-y divide-border">
          {rows.map((c) => {
            const expired = c.expiresAt && c.expiresAt < today;
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="min-w-48 flex-1"><span className="font-medium">{c.name}</span><span className="block text-xs text-muted">{name[c.employeeId]} · {c.issuer}</span></span>
                <span className="text-xs text-muted">Cấp {formatDate(c.issuedAt)}</span>
                {c.expiresAt ? <Badge tone={expired ? "danger" : "xp"}>{expired ? "Hết hạn" : "Còn hạn"} {formatDate(c.expiresAt)}</Badge> : <Badge>Không thời hạn</Badge>}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function CellPanel({ data, employee, skill, defaultStore, storeById, onClose }: {
  data: MatrixData; employee: Emp; skill: Skill; defaultStore: string; storeById: Record<string, Store>; onClose: () => void;
}) {
  const [state, action, pending] = useActionState(addAssessmentAction, { ok: false });
  const history = data.assessments
    .filter((a) => a.employeeId === employee.id && a.skillId === skill.id)
    .sort((a, b) => b.assessedAt.localeCompare(a.assessedAt) || b.id.localeCompare(a.id));
  const employeeStores = [employee.primaryStoreId, ...employee.crossStoreIds].filter((s) => data.assessableStoreIds.includes(s));
  const input = "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm";

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`${employee.fullName} – ${skill.name}`}>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col overflow-y-auto border-l border-border bg-surface animate-fade-up">
        <div className="flex items-start gap-3 border-b border-border p-5">
          <Avatar name={employee.fullName} src={employee.avatarDataUrl} size={44} />
          <div className="flex-1">
            <p className="font-display text-lg font-semibold">{skill.name}</p>
            <p className="text-sm text-muted">{employee.fullName} · {employee.code}</p>
          </div>
          <button onClick={onClose} className="rounded-xl p-2 hover:bg-surface-2" aria-label="Đóng"><X className="size-5" /></button>
        </div>

        {data.canAssess && employeeStores.length > 0 && (
          <form action={action} className="grid gap-3 border-b border-border p-5">
            <p className="font-semibold">Đánh giá mới</p>
            {state.message && <Notice tone={state.ok ? "success" : "error"}>{state.message}</Notice>}
            <input type="hidden" name="employeeId" value={employee.id} />
            <input type="hidden" name="skillId" value={skill.id} />
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-sm">Cửa hàng
                <select name="storeId" defaultValue={employeeStores.includes(defaultStore) ? defaultStore : employeeStores[0]} className={input}>
                  {employeeStores.map((s) => <option key={s} value={s}>{storeById[s]?.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm">Hạng
                <select name="level" defaultValue="3" className={input}>
                  {[1, 2, 3, 4, 5].map((l) => <option key={l} value={l}>{levelToRank(l)} – {LEVEL_LABEL[l]}</option>)}
                </select>
              </label>
            </div>
            <label className="grid gap-1 text-sm">Ghi chú
              <input name="note" maxLength={300} className={input} placeholder="Nhận xét ngắn" />
            </label>
            {state.errors && Object.values(state.errors).map((m) => <p key={m} className="text-xs text-danger">{m}</p>)}
            <Button disabled={pending}>{pending ? "Đang lưu…" : "Lưu đánh giá"}</Button>
          </form>
        )}

        <div className="p-5">
          <p className="mb-3 font-semibold">Lịch sử đánh giá</p>
          {history.length === 0 ? <p className="text-sm text-muted">Chưa có đánh giá cho kỹ năng này.</p> : (
            <ol className="relative grid gap-4 border-l border-border pl-5">
              {history.map((a) => (
                <li key={a.id} className="text-sm">
                  <span className="absolute -left-1.5 mt-1.5 size-3 rounded-full bg-primary" aria-hidden />
                  <div className="flex items-center gap-2"><RankChip level={a.level} size="sm" withLabel /></div>
                  <p className="text-xs text-muted">{formatDate(a.assessedAt)} · {storeById[a.storeId]?.name} · {data.assessorNames[a.assessorId] ?? "—"}</p>
                  {a.note && <p className="mt-0.5">{a.note}</p>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
}
