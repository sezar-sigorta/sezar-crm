"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Asked before a lead is deleted for good. `person`: the whole profile goes, not just one request. */
export function DeleteLeadDialog({
  name,
  product,
  person,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  name: string;
  /** Label of the request being deleted (when only the request goes). */
  product?: string;
  person: boolean;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onCancel()}>
      <DialogContent className="gap-4 p-5 sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="font-display text-lg">{person ? "Lead silinsin mi?" : "Talep silinsin mi?"}</DialogTitle>
          <DialogDescription>
            {person
              ? `${name} kişisinin profili, talepleri, notları, hatırlatmaları ve belgeleri kalıcı olarak silinir. Bu geri alınamaz.`
              : `${name} kişisinin ${product} talebi, form cevapları ve hatırlatmalarıyla kalıcı olarak silinir. Kişi, diğer kayıtları ve notları kalır. Bu geri alınamaz.`}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">Silinen lead raporlardan da çıkar. İlgilenmeyen kişiler için aşamayı Red yapın.</p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
            Vazgeç
          </Button>
          <Button type="button" variant="destructive" disabled={pending} onClick={onConfirm}>
            {pending ? "Siliniyor…" : "Kalıcı olarak sil"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
