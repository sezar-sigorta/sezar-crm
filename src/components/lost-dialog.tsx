"use client";

import { useState } from "react";
import { LOST_NOTE_MAX, LOST_OTHER, LOST_REASONS } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export function LostDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const other = reason === LOST_OTHER;
  const ready = !!reason && (!other || !!note.trim());
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="p-5 sm:max-w-[420px]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) onConfirm(other ? `${LOST_OTHER}: ${note.trim()}` : reason);
          }}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle className="font-display text-lg">Neden reddetti?</DialogTitle>
            <DialogDescription>Raporlarda hangi reklamın ve ürünün neden kaybettirdiğini görmek için.</DialogDescription>
          </DialogHeader>
          <RadioGroup value={reason} onValueChange={setReason} className="gap-1.5">
            {LOST_REASONS.map((r, i) => (
              <Label
                key={r}
                htmlFor={`lost-${i}`}
                className={cn(
                  "cursor-pointer gap-2 rounded-lg border px-3 py-2 font-normal",
                  reason === r ? "border-primary bg-secondary" : "border-border hover:bg-secondary/50",
                )}
              >
                <RadioGroupItem id={`lost-${i}`} value={r} />
                {r}
              </Label>
            ))}
          </RadioGroup>
          {other && (
            <div className="grid gap-1.5">
              <Label htmlFor="lost-note">Nedenini yazın (zorunlu)</Label>
              <Textarea id="lost-note" autoFocus required maxLength={LOST_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Örn. poliçesi 3 ay sonra bitiyor" />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={!ready}>
              Red olarak işaretle
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
