"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setFirstCall } from "@/app/(app)/actions";
import { FIRST_CALL } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Radix Select can't hold "", so an empty tag uses this value in the UI and null towards the server. */
const NONE = "none";

/** Result of the first call: set while the lead is new, still shown (when set) in "Ulaşıldı". It never moves the lead. */
export function FirstCallTag({ r, className }: { r: { id: string; fullName?: string; stage: string; firstCall: string | null }; className?: string }) {
  const [value, setValue] = useOptimistic(r.firstCall, (_, v: string | null) => v);
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const tag = FIRST_CALL.find((f) => f.code === value);
  if (r.stage !== "new" && !(r.stage === "contacted" && tag)) return null;

  function save(v: string | null) {
    setError(null);
    start(async () => {
      setValue(v);
      try {
        const res = await setFirstCall(r.id, v);
        if ("error" in res) setError(res.error);
      } catch {
        setError("Etiket kaydedilemedi, tekrar deneyin.");
      }
    });
  }

  return (
    <div className={cn("min-w-0", className)}>
      <Select value={tag?.code ?? NONE} onValueChange={(v) => save(v === NONE ? null : v)}>
        <SelectTrigger
          size="sm"
          aria-label={`${r.fullName ? `${r.fullName}: ` : ""}İlk arama`}
          title={tag ? `İlk arama: ${tag.label}` : "İlk aramanın sonucunu seç"}
          className={cn(
            "h-6! gap-1 rounded-full px-2 text-xs font-medium [&>svg]:size-3",
            tag ? [tag.tone, "[&>svg]:hidden"] : "border-dashed bg-transparent text-muted-foreground",
          )}
        >
          <SelectValue>{tag?.label ?? "İlk arama"}</SelectValue>
        </SelectTrigger>
        <SelectContent position="popper">
          {FIRST_CALL.map((f) => (
            <SelectItem key={f.code} value={f.code}>
              {f.label}
            </SelectItem>
          ))}
          <SelectItem value={NONE}>Henüz aranmadı</SelectItem>
        </SelectContent>
      </Select>
      {error && (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
