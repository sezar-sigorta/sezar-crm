"use client";

import { ArrowRightIcon, BellIcon, MegaphoneIcon, MessageCircleIcon, PhoneIcon, PhoneMissedIcon } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { markUnreachable, moveStage } from "@/app/(app)/actions";
import { FIRST_RESPONSE_SLA_MIN, MOVED_TO_NEW, STAGES, formLabel, inPartialColumn, productLabel, platformLabel, sourceLabel } from "@/lib/constants";
import { ago, fmtDateTime, initials, minutesSince, nearAlarmLabel } from "@/lib/format";
import { formatPhone, whatsappLink } from "@/lib/phone";
import type { RequestRow } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLeadHref } from "./lead-table";
import { UnreachableBadge } from "./chips";
import { LeadContextMenu, menuOf } from "./lead-context-menu";
import { FirstCallTag } from "./first-call-tag";
import { LeadTags } from "./lead-tags";
import { LostDialog } from "./lost-dialog";
import { ownerColor } from "./owner";
import { QuoteDialog } from "./quote-dialog";

type Team = { id: string; name: string }[];

/** Short column titles and a colour dot per stage (the long labels live in STAGES for menus). */
const COLUMN: Record<string, { title: string; dot: string }> = {
  partial: { title: "Formu Bırakanlar", dot: "bg-amber-500" },
  new: { title: "Yeni Lead", dot: "bg-orange-500" },
  contacted: { title: "Ulaşıldı", dot: "bg-sky-500" },
  quoted: { title: "Teklif Verildi", dot: "bg-violet-500" },
  won: { title: "Satış", dot: "bg-emerald-500" },
  lost: { title: "Red", dot: "bg-stone-400" },
};

export function Kanban({ rows, team }: { rows: RequestRow[]; team: Team }) {
  const [items, setOptimistic] = useOptimistic(rows, (state, m: { id: string; stage?: string; unreachable?: true }) =>
    state.map((r) => (r.id === m.id ? { ...r, stage: m.stage ?? r.stage, sourceDetail: m.stage === "new" ? { ...r.sourceDetail, ...MOVED_TO_NEW } : r.sourceDetail, unreachableCount: r.unreachableCount + (m.unreachable ? 1 : 0), firstCall: r.firstCall ?? (m.unreachable ? "no_answer" : null) } : r)),
  );
  const [, start] = useTransition();
  const [over, setOver] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [lost, setLost] = useState<string | null>(null);
  const [quote, setQuote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function move(id: string, to: string, reason?: string, amount?: string) {
    const r = items.find((x) => x.id === id);
    if (!r || (r.stage === to && !inPartialColumn(r))) return;
    if (to === "lost" && !reason) return setLost(id);
    if (to === "quoted" && amount === undefined) return setQuote(id);
    setError(null);
    start(async () => {
      setOptimistic({ id, stage: to });
      try {
        const res = await moveStage(id, to, reason, amount);
        if (res && "error" in res && res.error) setError(res.error);
      } catch {
        setError("Aşama değiştirilemedi, tekrar deneyin.");
      }
    });
  }

  const dropProps = (key: string, onDrop: (id: string) => void, stop = false) => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      if (stop) e.stopPropagation();
      setOver(key);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      if (stop) e.stopPropagation();
      setOver(null);
      setDragging(false);
      onDrop(e.dataTransfer.getData("text/plain"));
    },
  });

  function unreachable(id: string) {
    setError(null);
    start(async () => {
      setOptimistic({ id, unreachable: true });
      try {
        await markUnreachable(id);
      } catch {
        setError("Kaydedilemedi, tekrar deneyin.");
      }
    });
  }

  const cardProps = { team, onMove: move, onUnreachable: unreachable, onDrag: setDragging };

  return (
    <>
      {error && (
        <Alert variant="destructive" className="mb-3">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="-mx-4 overflow-x-auto px-4 pb-4 lg:-mx-6 lg:px-6">
        {/* Columns are at least 300px (340px from md up) so card text fits; the board scrolls sideways when they don't all fit. */}
        <div className="grid min-w-[1860px] grid-cols-6 gap-3 md:min-w-[2100px]">
          {[{ code: "partial", label: "Formu Bırakanlar" }, ...STAGES].map((s) => {
            // Website leads that left the phone but not the rest of the form get their own column until someone acts on them.
            const partial = s.code === "partial";
            const col = items.filter((r) =>
              partial ? inPartialColumn(r) : r.stage === s.code && !inPartialColumn(r),
            );
            const meta = COLUMN[s.code];
            return (
              <section
                key={s.code}
                role="region"
                aria-label={s.label}
                {...(partial ? {} : dropProps(s.code, (id) => move(id, s.code)))}
                onDragLeave={() => setOver((o) => (o === s.code ? null : o))}
                className={cn(
                  "flex max-h-[calc(100dvh-180px)] min-h-[60vh] min-w-0 flex-col rounded-xl border bg-muted/70 transition-colors",
                  over === s.code ? "bg-muted ring-2 ring-ring/50" : dragging && "ring-1 ring-border ring-dashed",
                )}
              >
                <h2 className="flex items-center gap-2 px-3 pt-3 pb-2 text-sm font-medium">
                  <span className={cn("size-2 rounded-full", meta.dot)} aria-hidden="true" />
                  {meta.title}
                  <Badge variant="secondary" className="ml-auto bg-background tabular-nums">
                    {col.length}
                  </Badge>
                </h2>
                <div className="flex-1 overflow-y-auto px-2 pb-2">
                  <ul className="flex flex-col gap-2">
                    {col.map((r) => (
                      <LeadCard key={r.id} r={r} {...cardProps} />
                    ))}
                    {col.length === 0 && (
                      <li className="px-2 py-8 text-center text-xs text-muted-foreground">
                        {partial ? "Telefonunu bırakıp formu bitirmeyen yok. Kartı Yeni Lead'e ya da ulaştıysanız sağa sürükleyin." : "Buraya sürükleyin"}
                      </li>
                    )}
                  </ul>
                </div>
              </section>
            );
          })}
        </div>
      </div>
      {quote && (
        <QuoteDialog
          initial={items.find((x) => x.id === quote)?.quoteAmount}
          onCancel={() => setQuote(null)}
          onConfirm={(amount) => {
            const id = quote;
            setQuote(null);
            move(id, "quoted", undefined, amount);
          }}
        />
      )}
      {lost && (
        <LostDialog
          onCancel={() => setLost(null)}
          onConfirm={(reason) => {
            const id = lost;
            setLost(null);
            move(id, "lost", reason);
          }}
        />
      )}
    </>
  );
}

const SOURCE_DOT: Record<string, string> = { meta: "bg-chart-3", website: "bg-chart-1" };

function LeadCard({
  r,
  team,
  onMove,
  onUnreachable,
  onDrag,
}: {
  r: RequestRow;
  team: Team;
  onMove: (id: string, to: string) => void;
  onUnreachable: (id: string) => void;
  onDrag: (on: boolean) => void;
}) {
  const leadHref = useLeadHref();
  const now = new Date();
  const late = r.stage === "new" && minutesSince(r.createdAt, now) > FIRST_RESPONSE_SLA_MIN;
  const alarm = r.nextAlarmAt ? new Date(r.nextAlarmAt) : null;
  const due = alarm && alarm < now;
  // Only reminders in the next 7 days (or overdue) are shown on the card.
  const alarmText = alarm ? nearAlarmLabel(alarm, now) : null;
  // Meta leads: which ad they came from (campaign › ad set › ad on hover).
  const d = r.sourceDetail ?? {};
  const ad = r.source === "meta" ? (d.ad ?? d.adset ?? d.campaign) : null;
  const adPath = [d.campaign, d.adset, d.ad].filter(Boolean).join(" › ");
  const owner = team.find((u) => u.id === r.assignedTo);
  const source = r.source === "meta" && r.sourceDetail?.platform ? platformLabel(r.sourceDetail.platform) : sourceLabel(r.source);
  const origin = [formLabel(r.sourceDetail?.form), r.sourceDetail?.campaign].filter(Boolean).join(" · ");

  return (
    <li>
      <LeadContextMenu {...menuOf(r)} team={team} openHref={leadHref(r.id)} onStage={(to) => onMove(r.id, to)}>
        <Card
          size="sm"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData("text/plain", r.id);
            e.dataTransfer.effectAllowed = "move";
            onDrag(true);
          }}
          onDragEnd={() => onDrag(false)}
          className="group relative cursor-grab data-[state=open]:ring-2 data-[state=open]:ring-ring/50 gap-0 p-3 shadow-xs transition-shadow hover:shadow-md active:cursor-grabbing"
        >
          <div className="flex items-start gap-2.5">
            <Avatar>
              <AvatarFallback className="text-xs">{initials(r.fullName)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <Link href={leadHref(r.id)} scroll={false} className="min-w-0 text-sm font-medium wrap-break-word after:absolute after:inset-0 hover:underline" title={r.fullName}>
                  {r.fullName}
                </Link>
                {r.lifecycle === "customer" && (
                  <Badge variant="secondary" className="h-4 shrink-0 px-1.5 text-[10px]">
                    Müşteri
                  </Badge>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground" title={origin || undefined}>
                <span className={cn(r.product === "genel" ? "font-medium text-brand" : "text-foreground")}>
                  {r.product === "genel" ? "Ürün seçilmedi" : productLabel(r.product)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="flex items-center gap-1.5">
                  <span className={cn("size-1.5 shrink-0 rounded-full", SOURCE_DOT[r.source] ?? "bg-stone-400")} aria-hidden="true" />
                  {source}
                </span>
              </div>
              {ad && (
                <div className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground" title={`Reklam: ${adPath}`}>
                  <MegaphoneIcon className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{ad}</span>
                </div>
              )}
            </div>
            {owner ? (
              <Avatar size="sm" title={`Atanan: ${owner.name}`}>
                <AvatarFallback className={cn("text-[10px] text-white", ownerColor(team, owner.id))}>{initials(owner.name)}</AvatarFallback>
              </Avatar>
            ) : (
              <Avatar size="sm" title="Atanmamış" className="after:border-dashed">
                <AvatarFallback className="bg-transparent text-[10px] text-muted-foreground">?</AvatarFallback>
              </Avatar>
            )}
          </div>

          <div className="mt-2 flex items-start gap-2 text-xs whitespace-nowrap">
            <div className="flex min-h-6 min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-muted-foreground" title={fmtDateTime(r.createdAt)}>
                {ago(r.createdAt, now)}
              </span>
              {late && (
                <Badge variant="outline" className="h-5 border-brand/30 px-1.5 text-brand">
                  Gecikti
                </Badge>
              )}
              {r.stage === "new" && <UnreachableBadge count={r.unreachableCount} firstCall={r.firstCall} />}
              {r.stage === "quoted" && r.quoteAmount && (
                <span className="text-muted-foreground tabular-nums" title="Teklif tutarı">
                  {Number(r.quoteAmount).toLocaleString("tr-TR")} ₺
                </span>
              )}
              {alarm && alarmText && (
                <Badge
                  variant="outline"
                  title={`Hatırlatma: ${fmtDateTime(alarm)}`}
                  className={cn("h-5 px-1.5", due ? "border-brand/30 text-brand" : "border-transparent px-0 font-normal text-muted-foreground")}
                >
                  <BellIcon aria-hidden="true" />
                  {alarmText}
                </Badge>
              )}
            </div>
            {/* Quick actions: on hover (always visible on touch screens). Above the card-wide link. */}
            <span className="relative z-10 flex shrink-0 gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
              {/* The stage menu can't do this move: the lead is already "Yeni Lead" there. */}
              {inPartialColumn(r) && (
                <button
                  type="button"
                  onClick={() => onMove(r.id, "new")}
                  title="Yeni Lead'e al"
                  aria-label={`${r.fullName}: Yeni Lead'e al`}
                  className="grid size-6 place-items-center rounded-md text-foreground hover:bg-muted"
                >
                  <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                </button>
              )}
              {r.stage === "new" && (
                <button
                  type="button"
                  onClick={() => onUnreachable(r.id)}
                  title="Aradım, açmadı (Ulaşılamadı)"
                  aria-label={`${r.fullName}: aradım, açmadı`}
                  className="grid size-6 place-items-center rounded-md text-rose-600 hover:bg-muted"
                >
                  <PhoneMissedIcon className="size-3.5" aria-hidden="true" />
                </button>
              )}
              <a href={`tel:+90${r.phone}`} title={`Ara: ${formatPhone(r.phone)}`} aria-label={`${r.fullName} kişisini ara`} className="grid size-6 place-items-center rounded-md text-foreground hover:bg-muted">
                <PhoneIcon className="size-3.5" aria-hidden="true" />
              </a>
              <a href={whatsappLink(r.phone)} target="_blank" rel="noreferrer" title="WhatsApp" aria-label={`${r.fullName} kişisine WhatsApp`} className="grid size-6 place-items-center rounded-md text-wa hover:bg-muted">
                <MessageCircleIcon className="size-3.5" aria-hidden="true" />
              </a>
            </span>
          </div>

          {/* Above the card-wide link, so a click changes the tag instead of opening the lead. */}
          <FirstCallTag r={r} className="relative z-10 mt-2 w-fit" />
          <LeadTags r={r} className="relative z-10 mt-2" />

          {/* Keyboard / touch alternative to drag-and-drop */}
          <Select value={r.stage} onValueChange={(v) => onMove(r.id, v)}>
            <SelectTrigger
              size="sm"
              aria-label="Aşama"
              className="relative z-10 mt-2 h-7 w-full text-xs md:sr-only md:focus:not-sr-only md:data-[state=open]:not-sr-only"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {STAGES.map((o) => (
                <SelectItem key={o.code} value={o.code}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Card>
      </LeadContextMenu>
    </li>
  );
}
