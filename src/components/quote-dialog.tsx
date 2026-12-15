"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Asked when a lead moves to "Teklif Verildi": the amount is how Meta and the reports know a quote was given. */
export function QuoteDialog({ initial, onCancel, onConfirm }: { initial?: string | null; onCancel: () => void; onConfirm: (amount: string) => void }) {
  const [amount, setAmount] = useState(initial ? Number(initial).toLocaleString("tr-TR") : "");
  const valid = /\d/.test(amount);
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="p-5 sm:max-w-[380px]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) onConfirm(amount);
          }}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle className="font-display text-lg">Teklif tutarı</DialogTitle>
            <DialogDescription>Verdiğiniz teklifin yıllık tutarı. Teklifi verdiğiniz gün girin.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="quote-amount">Tutar (₺)</Label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">₺</span>
              <Input
                id="quote-amount"
                autoFocus
                inputMode="decimal"
                placeholder="12.500"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="pl-7"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={!valid}>
              Teklif Verildi
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
