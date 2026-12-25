"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setLeadTags } from "@/app/(app)/actions";
import { INTEREST_LEVELS, NEXT_STEPS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Radix Select can't hold "", so an empty tag uses this value in the UI and null towards the server. */
const NONE = "none";
const EMPTY = "border-dashed bg-transparent text-muted-foreground";

/**
 * The two tags of a lead in "Ulaşıldı": how interested it is and what to do next.
 * Both are changed by clicking the tag itself. Other stages show nothing; the values are kept.
 */
export function LeadTags({
  r,
  className,
}: {
  r: { id: string; fullName?: string; stage: string; interest: number | null; nextStep: string | null };
  className?: string;
}) {
  const [tags, setTags] = useOptimistic({ interest: r.interest, nextStep: r.nextStep }, (s, m: { interest?: number | null; nextStep?: string | null }) => ({
    ...s,
    ...m,
  }));
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (r.stage !== "contacted") return null;

  function save(change: { interest?: number | null; nextStep?: string | null }) {
    setError(null);
    start(async () => {
      setTags(change);
      try {
        const res = await setLeadTags(r.id, change);
        if ("error" in res) setError(res.error);
      } catch {
        setError("Etiket kaydedilemedi, tekrar deneyin.");
      }
    });
  }

  const level = INTEREST_LEVELS.find((l) => l.value === tags.interest);
  const step = NEXT_STEPS.find((s) => s.code === tags.nextStep);
  const who = r.fullName ? `${r.fullName}: ` : "";
  // The arrow only shows on an empty tag, so two filled tags fit side by side on a kanban card.
  const trigger = "h-6! gap-1 rounded-full px-2 text-xs font-medium [&>svg]:size-3";
  const filled = "[&>svg]:hidden";

  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex min-w-0 items-center gap-1.5">
        <Select value={level ? String(level.value) : NONE} onValueChange={(v) => save({ interest: v === NONE ? null : Number(v) })}>
          <SelectTrigger size="sm" aria-label={`${who}İlgi`} title={level ? `İlgi: ${level.label}` : "İlgi seviyesini seç"} className={cn(trigger, "shrink-0", level ? [level.tone, filled] : EMPTY)}>
            <SelectValue>{level?.label ?? "İlgi"}</SelectValue>
          </SelectTrigger>
          <SelectContent position="popper">
            {INTEREST_LEVELS.map((l) => (
              <SelectItem key={l.value} value={String(l.value)}>
                {l.label}
              </SelectItem>
            ))}
            <SelectItem value={NONE}>Seçilmedi</SelectItem>
          </SelectContent>
        </Select>
        <Select value={step?.code ?? NONE} onValueChange={(v) => save({ nextStep: v === NONE ? null : v })}>
          <SelectTrigger size="sm" aria-label={`${who}Sonraki adım`} title={step ? `Sonraki adım: ${step.label}` : "Sonraki adımı seç"} className={cn(trigger, "min-w-0", step ? [step.tone, filled] : EMPTY)}>
            <SelectValue>{step?.label ?? "Sonraki adım"}</SelectValue>
          </SelectTrigger>
          <SelectContent position="popper">
            {NEXT_STEPS.map((s) => (
              <SelectItem key={s.code} value={s.code}>
                {s.label}
              </SelectItem>
            ))}
            <SelectItem value={NONE}>Seçilmedi</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
