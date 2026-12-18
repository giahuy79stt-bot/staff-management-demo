"use client";
/** Nhân viên tự chỉnh Chibi của mình. Người chưa đủ hạng xem được mẫu nhưng chưa lưu được. */
import { useState } from "react";
import { Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/states";
import { RankChip } from "@/components/ui/rank";
import { Result, useAction } from "@/components/scheduling/ui";
import { cn } from "@/lib/format";
import { CHIBI_OPTIONS, CHIBI_PART_LABEL, CHIBI_PARTS, type ChibiConfig, type ChibiPart } from "@/domain/chibi";
import { saveChibiAction } from "@/server/actions/people";
import { Chibi, CHIBI_SWATCH } from "./chibi";

export function ChibiEditor({ name, level, initial, allowed }: { name: string; level: number | null; initial: ChibiConfig; allowed: boolean }) {
  const [config, setConfig] = useState(initial);
  const { pending, result, run, clear } = useAction();
  const changed = CHIBI_PARTS.some((p) => config[p] !== initial[p]);
  const set = (p: ChibiPart, v: string) => {
    clear();
    setConfig({ ...config, [p]: v } as ChibiConfig);
  };
  const shuffle = () => {
    clear();
    setConfig(Object.fromEntries(CHIBI_PARTS.map((p) => { const k = Object.keys(CHIBI_OPTIONS[p]); return [p, k[Math.floor(Math.random() * k.length)]]; })) as ChibiConfig);
  };
  return (
    <div className="grid gap-5 lg:grid-cols-[20rem_1fr]">
      <Card className="grid content-start justify-items-center gap-3 p-5 lg:sticky lg:top-20 lg:self-start">
        <Chibi config={config} title={`Chibi của ${name}`} className="h-64 w-auto" />
        <p className="flex items-center gap-2 font-display text-lg font-bold">{name} <RankChip level={level} size="sm" /></p>
        <Button type="button" variant="secondary" onClick={shuffle}><Shuffle className="size-4" aria-hidden />Phối ngẫu nhiên</Button>
        {allowed ? (
          <Button className="w-full" disabled={pending || !changed} onClick={() => run(() => saveChibiAction(config))}>{pending ? "Đang lưu…" : "Lưu Chibi"}</Button>
        ) : (
          <Notice>Bạn đang {level ? "chưa đạt hạng B" : "chưa được xếp hạng"}. Từ hạng B trở lên bạn sẽ lưu được Chibi của riêng mình. Cứ thử phối trước nhé.</Notice>
        )}
        <Result result={result} />
      </Card>
      <Card className="grid gap-5 p-5">
        {CHIBI_PARTS.map((p) => (
          <fieldset key={p}>
            <legend className="mb-2 text-sm font-semibold">{CHIBI_PART_LABEL[p]}</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(CHIBI_OPTIONS[p]).map(([k, label]) => {
                const swatch = CHIBI_SWATCH[p]?.[k];
                return (
                  <button key={k} type="button" aria-pressed={config[p] === k} onClick={() => set(p, k)} className={cn("flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm", config[p] === k ? "border-primary bg-primary/15 font-semibold" : "border-border hover:bg-surface-2")}>
                    {swatch && <span className="size-5 rounded-full border border-black/20" style={{ background: swatch }} aria-hidden />}
                    {label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
      </Card>
    </div>
  );
}
