"use client";

import { useState, useTransition } from "react";
import { sendMetaEventsNow } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";

export function SendMetaEventsButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="mt-3 flex items-center gap-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await sendMetaEventsNow();
            setMsg(r.skipped ? "Ayarlı değil." : `${r.sent} gönderildi, ${r.failed} hata${r.expired ? `, ${r.expired} süresi doldu` : ""}.`);
          })
        }
      >
        {pending ? "Gönderiliyor…" : "Bekleyenleri şimdi gönder"}
      </Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </div>
  );
}
