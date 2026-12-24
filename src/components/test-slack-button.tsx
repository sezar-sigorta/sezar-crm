"use client";

import { useState, useTransition } from "react";
import { testSlack } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";

export function TestSlackButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await testSlack();
            setMsg(r.error ? `Gönderilemedi: ${r.error}` : "Gönderildi, Slack kanalına bakın.");
          })
        }
      >
        {pending ? "Gönderiliyor…" : "Deneme mesajı gönder"}
      </Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </div>
  );
}
