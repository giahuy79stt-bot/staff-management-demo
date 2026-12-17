"use client";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMillions } from "@/lib/format";

const tooltipStyle = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: 12,
  color: "var(--text)",
  fontSize: 13,
};
const axis = { stroke: "var(--muted)", fontSize: 12 };

export function HeadcountChart({ data }: { data: { name: string; active: number; probation: number; onLeave: number }[] }) {
  return (
    <div className="h-64" role="img" aria-label="Biểu đồ nhân sự theo cửa hàng">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="name" tick={axis} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--surface-2)" }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="active" name="Đang làm" stackId="a" fill="var(--xp)" radius={[0, 0, 0, 0]} />
          <Bar dataKey="probation" name="Thử việc" stackId="a" fill="var(--gold)" />
          <Bar dataKey="onLeave" name="Tạm nghỉ" stackId="a" fill="var(--warning)" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LaborCostChart({ data, series }: { data: Record<string, number | string>[]; series: { name: string; color: string }[] }) {
  return (
    <div className="h-64" role="img" aria-label="Biểu đồ chi phí nhân sự mẫu theo tháng">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="month" tick={axis} axisLine={false} tickLine={false} tickFormatter={(m: string) => `T${Number(m.slice(5))}`} />
          <YAxis tick={axis} axisLine={false} tickLine={false} tickFormatter={(v: number) => formatMillions(v)} width={56} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatMillions(Number(v))} labelFormatter={(m) => `Tháng ${String(m).slice(5)}/${String(m).slice(0, 4)}`} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {series.map((s) => (
            <Line key={s.name} type="monotone" dataKey={s.name} stroke={s.color} strokeWidth={2.5} dot={{ r: 3 }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
