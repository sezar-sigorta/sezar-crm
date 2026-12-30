"use client";

import { AlarmClockIcon, ChevronDownIcon, RepeatIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setReminderDone, snoozeReminder } from "@/app/(app)/actions";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ALARM_STRIP_COOKIE, PRODUCTS } from "@/lib/constants";
import { ago, fmtDateTime, initials, nearAlarmLabel } from "@/lib/format";
import type { OpenAlarm } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { useLeadHref } from "./lead-table";
import { ownerColor } from "./owner";

type Team = { id: string; name: string }[];

const ALL = "all";
const NOBODY = "none";

/** All open alarms, soonest first, in a sideways-scrolling row above the board. The board's filters don't hide them; the strip has its own (person, policy type). */
export function AlarmStrip({ alarms, team, defaultOpen }: { alarms: OpenAlarm[]; team: Team; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [error, setError] = useState<string | null>(null);
  // Not remembered between visits, so a forgotten filter can't hide an alarm.
  const [owner, setOwner] = useState(ALL);
  const [product, setProduct] = useState(ALL);
  const now = new Date();

  const ownerOf = (a: OpenAlarm) => (team.some((u) => u.id === a.assignedTo) ? a.assignedTo! : NOBODY);
  const productOf = (a: OpenAlarm) => a.product ?? "genel";
  // Each filter's counts follow the other one.
  const forProduct = alarms.filter((a) => product === ALL || productOf(a) === product);
  const forOwner = alarms.filter((a) => owner === ALL || ownerOf(a) === owner);
  const shown = forProduct.filter((a) => owner === ALL || ownerOf(a) === owner);
  const filtered = owner !== ALL || product !== ALL;
  const late = shown.filter((a) => new Date(a.dueAt) < now).length;
  const ownerCount = (id: string) => forProduct.filter((a) => ownerOf(a) === id).length;
  const owners = [
    { id: ALL, name: "Herkes", n: forProduct.length },
    ...team.map((u) => ({ id: u.id, name: u.name.split(" ")[0], n: ownerCount(u.id) })),
    ...(owner === NOBODY || alarms.some((a) => ownerOf(a) === NOBODY) ? [{ id: NOBODY, name: "Atanmamış", n: ownerCount(NOBODY) }] : []),
  ];
  // Only types that have an alarm, plus the chosen one after its last alarm is done.
  const products = PRODUCTS.filter((p) => p.code === product || alarms.some((a) => productOf(a) === p.code));

  function toggle() {
    document.cookie = `${ALARM_STRIP_COOKIE}=${open ? 0 : 1}; path=/; max-age=31536000; samesite=lax`;
    setOpen(!open);
  }

  return (
    <section aria-labelledby="alarm-strip-h" className="rounded-xl border bg-card">
      <h2 id="alarm-strip-h">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls="alarm-strip-list"
          className="group flex w-full cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <AlarmClockIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          Alarmlar
          <Badge variant="secondary" className="tabular-nums">
            {filtered ? `${shown.length} / ${alarms.length}` : alarms.length}
          </Badge>
          {late > 0 && (
            <Badge variant="outline" className="border-brand/30 text-brand tabular-nums">
              {late} gecikti
            </Badge>
          )}
          {/* aria-expanded already says this to screen readers. */}
          <span aria-hidden="true" className="ml-auto flex h-7 items-center gap-1 rounded-md border bg-background px-2 text-xs text-foreground transition-colors group-hover:bg-muted">
            {open ? "Gizle" : "Göster"}
            <ChevronDownIcon className={cn("size-3.5 transition-transform", open && "rotate-180")} />
          </span>
        </button>
      </h2>
      <div id="alarm-strip-list" hidden={!open}>
        {error && (
          <p role="alert" className="px-4 pb-2 text-xs text-destructive">
            {error}
          </p>
        )}
        {alarms.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-4 pb-2.5">
            <ToggleGroup
              type="single"
              value={owner}
              // Pressing the chosen one again gives "": keep it chosen.
              onValueChange={(v) => v && setOwner(v)}
              variant="outline"
              size="sm"
              spacing={0}
              aria-label="Atanan kişi"
              className="max-w-full overflow-x-auto"
            >
              {owners.map((o) => (
                <ToggleGroupItem key={o.id} value={o.id} className="h-8 gap-1.5 px-3 data-[state=on]:bg-muted data-[state=on]:text-foreground">
                  {o.id !== ALL && o.id !== NOBODY && <span className={cn("size-2 rounded-full", ownerColor(team, o.id))} aria-hidden="true" />}
                  {o.name}
                  <span className="text-xs text-muted-foreground tabular-nums">{o.n}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <Select value={product} onValueChange={setProduct}>
              <SelectTrigger size="sm" aria-label="Poliçe türü" className={cn("w-auto min-w-36", product !== ALL && "border-primary/50")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value={ALL}>Tüm poliçe türleri</SelectItem>
                {products.map((p) => (
                  <SelectItem key={p.code} value={p.code}>
                    {p.label} ({forOwner.filter((a) => productOf(a) === p.code).length})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {filtered && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setOwner(ALL);
                  setProduct(ALL);
                }}
              >
                <XIcon data-icon="inline-start" />
                Temizle
              </Button>
            )}
          </div>
        )}
        {alarms.length === 0 ? (
          <p className="px-4 pb-3 text-xs text-muted-foreground">Kurulu alarm yok. Bir lead&apos;i açıp &quot;Bir hatırlatma planla&quot; ile kurabilirsiniz.</p>
        ) : shown.length === 0 ? (
          <p className="px-4 pb-3 text-xs text-muted-foreground">Bu filtrelerde alarm yok.</p>
        ) : (
          <ul className="flex gap-2 overflow-x-auto px-4 pb-3">
            {shown.map((a) => (
              <AlarmCard key={a.id} a={a} team={team} now={now} onError={setError} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function AlarmCard({ a, team, now, onError }: { a: OpenAlarm; team: Team; now: Date; onError: (e: string | null) => void }) {
  const leadHref = useLeadHref();
  const [pending, start] = useTransition();
  const due = new Date(a.dueAt);
  const late = due < now;
  const owner = team.find((u) => u.id === a.assignedTo);

  function run(action: () => Promise<void>) {
    onError(null);
    start(async () => {
      try {
        await action();
      } catch {
        onError("Alarm güncellenemedi, tekrar deneyin.");
      }
    });
  }

  return (
    <li className={cn("relative flex w-72 shrink-0 items-start gap-2.5 rounded-lg border px-3 py-2.5 transition-colors hover:bg-muted/50", late && "border-brand/40 bg-orange-50/60 hover:bg-orange-50", pending && "opacity-50")}>
      {/* Checkbox and "+1g" sit above the card-wide link. */}
      <Checkbox
        checked={pending}
        disabled={pending}
        onCheckedChange={() =>
          run(async () => {
            await setReminderDone(a.id, true);
            toast.success("Alarm tamamlandı", { description: `${a.fullName}: ${a.title}`, action: { label: "Geri al", onClick: () => run(() => setReminderDone(a.id, false)) } });
          })
        }
        className="relative z-10 mt-0.5"
        title="Tamamlandı"
        aria-label={`${a.fullName}, ${a.title}: tamamlandı`}
      />
      <div className="min-w-0 flex-1">
        <Link
          href={a.requestId ? leadHref(a.requestId) : `/kisiler/${a.contactId}`}
          scroll={false}
          className="block text-sm leading-snug font-medium wrap-break-word after:absolute after:inset-0 hover:underline"
        >
          {a.fullName}
        </Link>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground" title={a.title}>
          {a.kind === "renewal" && <RepeatIcon className="mr-1 inline size-3" aria-label="Yenileme" />}
          {a.title}
        </p>
        <p className={cn("mt-1 text-xs", late ? "font-semibold text-brand" : "text-foreground")} title={fmtDateTime(due)}>
          {late ? `Gecikti · ${ago(due, now)}` : (nearAlarmLabel(due, now) ?? fmtDateTime(due))}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {owner && (
          <Avatar size="sm" title={`Atanan: ${owner.name}`}>
            <AvatarFallback className={cn("text-[10px] text-white", ownerColor(team, owner.id))}>{initials(owner.name)}</AvatarFallback>
          </Avatar>
        )}
        <Button
          type="button"
          variant="ghost"
          size="xs"
          title="1 gün ertele"
          aria-label={`${a.fullName}, ${a.title}: 1 gün ertele`}
          disabled={pending}
          className="relative z-10 px-1.5 text-muted-foreground"
          onClick={() => run(() => snoozeReminder(a.id, 24))}
        >
          +1g
        </Button>
      </div>
    </li>
  );
}
