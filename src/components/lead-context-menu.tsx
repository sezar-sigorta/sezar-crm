"use client";

import {
  BellIcon,
  CopyIcon,
  ExternalLinkIcon,
  FlagIcon,
  FootprintsIcon,
  HeartIcon,
  MessageCircleIcon,
  PanelRightOpenIcon,
  PhoneCallIcon,
  PhoneIcon,
  PhoneMissedIcon,
  ShieldIcon,
  Trash2Icon,
  UndoIcon,
  UserCheckIcon,
  UserIcon,
  UserRoundPenIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addReminder,
  assignRequest,
  deleteContact,
  deleteLead,
  markUnreachable,
  moveStage,
  revertToLead,
  setFirstCall,
  setLeadTags,
  setRequestProduct,
} from "@/app/(app)/actions";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { FIRST_CALL, INTEREST_LEVELS, NEXT_STEPS, PRODUCTS, STAGES, inPartialColumn, productLabel } from "@/lib/constants";
import { fmtDateTime, toLocalInput } from "@/lib/format";
import { formatPhone, whatsappLink } from "@/lib/phone";
import type { RequestRow } from "@/lib/queries";
import { ConvertDialog } from "./convert-button";
import { DeleteLeadDialog } from "./delete-lead-dialog";
import { LostDialog } from "./lost-dialog";
import { OwnerName } from "./owner";
import { QuoteDialog } from "./quote-dialog";

type Team = { id: string; name: string }[];

/** The request the menu works on. */
export type MenuRequest = {
  id: string;
  product: string;
  /** null for a half-finished form that is still under "Formu Bırakanlar": every stage can be chosen then. */
  stage: string | null;
  assignedTo: string | null;
  firstCall: string | null;
  interest: number | null;
  nextStep: string | null;
  quoteAmount: string | null;
};

export type MenuPerson = { id: string; name: string; phone: string; customer: boolean };

/** Radix radio items can't hold "", so "nothing chosen" uses this value in the UI. */
const NONE = "none";

type Result = { error?: string } | { ok: boolean; error?: string } | void | undefined | null;

/** Quick reminder times, always in Istanbul time. */
function reminderTimes() {
  const at10 = (days: number) => `${toLocalInput(new Date(Date.now() + days * 864e5)).slice(0, 10)}T10:00`;
  return [
    { label: "1 saat sonra", at: toLocalInput(new Date(Date.now() + 36e5)) },
    { label: "Yarın 10:00", at: at10(1) },
    { label: "3 gün sonra 10:00", at: at10(3) },
    { label: "1 hafta sonra 10:00", at: at10(7) },
  ];
}

/** Menu props for a card or row of the Lead Merkezi. */
export function menuOf(r: RequestRow) {
  const person: MenuPerson = { id: r.contactId, name: r.fullName, phone: r.phone, customer: r.lifecycle === "customer" };
  const request: MenuRequest = { ...r, stage: inPartialColumn(r) ? null : r.stage };
  return { person, request, deletes: r.onlyRecord ? ("person" as const) : ("request" as const) };
}

/**
 * Right-click menu (long press on touch screens) of a lead card, a table row or a customer row.
 * `children` must be one element that takes a ref and props. The dialogs live next to it, so they
 * survive the menu closing.
 */
export function LeadContextMenu({
  person,
  request,
  team = [],
  deletes,
  openHref,
  onStage,
  children,
}: {
  person: MenuPerson;
  request?: MenuRequest | null;
  team?: Team;
  /** What "Sil" removes: the whole profile, this request only, or nothing (no delete item). */
  deletes?: "person" | "request";
  /** Opens the side panel of the Lead Merkezi; without it only the profile can be opened. */
  openHref?: string;
  /** The board and the table move cards themselves (optimistic update, own dialogs). */
  onStage?: (to: string) => void;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"delete" | "convert" | "lost" | "quote" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const profile = `/kisiler/${person.id}`;

  function run(action: () => Promise<Result>, done?: string) {
    start(async () => {
      try {
        const res = await action();
        if (res?.error) toast.error(res.error, { description: person.name });
        else if (done) toast.success(done, { description: person.name });
      } catch {
        toast.error("Kaydedilemedi, tekrar deneyin.", { description: person.name });
      }
    });
  }

  function changeStage(to: string) {
    if (!request || request.stage === to) return;
    if (onStage) return onStage(to);
    if (to === "lost") return setDialog("lost");
    if (to === "quoted") return setDialog("quote");
    run(() => moveStage(request.id, to), `Aşama: ${STAGES.find((s) => s.code === to)?.label}`);
  }

  function remind(at: string) {
    const form = new FormData();
    form.set("contactId", person.id);
    if (request) form.set("requestId", request.id);
    form.set("at", at);
    form.set("title", request && request.product !== "genel" ? `${productLabel(request.product)} için tekrar ara` : "Tekrar ara");
    run(() => addReminder(null, form), `Hatırlatma kuruldu: ${fmtDateTime(new Date(`${at}:00+03:00`))}`);
  }

  function remove() {
    setErr(null);
    start(async () => {
      try {
        const res = deletes === "request" && request ? await deleteLead(request.id) : await deleteContact(person.id, true);
        if (res && "error" in res && res.error) return setErr(res.error);
        setDialog(null);
        toast.success(deletes === "request" ? "Talep silindi" : "Lead silindi", { description: person.name });
      } catch {
        setErr("Silinemedi, tekrar deneyin.");
      }
    });
  }

  async function copyPhone() {
    try {
      await navigator.clipboard.writeText(formatPhone(person.phone));
      toast.success("Telefon kopyalandı", { description: formatPhone(person.phone) });
    } catch {
      toast.error("Kopyalanamadı");
    }
  }

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
        {/* Clicks in the portal still bubble through React to the card, which must not react to them. */}
        <ContextMenuContent className="w-60" onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
          <ContextMenuLabel className="truncate">{person.name}</ContextMenuLabel>
          {openHref && (
            <ContextMenuItem onSelect={() => router.push(openHref, { scroll: false })}>
              <PanelRightOpenIcon /> Detayı aç
            </ContextMenuItem>
          )}
          <ContextMenuItem onSelect={() => router.push(profile)}>
            <UserIcon /> Profili aç
          </ContextMenuItem>
          <ContextMenuItem asChild>
            <a href={profile} target="_blank" rel="noreferrer">
              <ExternalLinkIcon /> Profili yeni sekmede aç
            </a>
          </ContextMenuItem>
          <ContextMenuSeparator />

          <ContextMenuItem asChild>
            <a href={`tel:+90${person.phone}`}>
              <PhoneIcon /> Ara
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">{formatPhone(person.phone)}</span>
            </a>
          </ContextMenuItem>
          <ContextMenuItem asChild>
            <a href={whatsappLink(person.phone)} target="_blank" rel="noreferrer">
              <MessageCircleIcon className="text-wa" /> WhatsApp&apos;tan yaz
            </a>
          </ContextMenuItem>
          <ContextMenuItem onSelect={copyPhone}>
            <CopyIcon /> Telefonu kopyala
          </ContextMenuItem>
          <ContextMenuSeparator />

          {request && (
            <>
              <ContextMenuSub>
                <ContextMenuSubTrigger>
                  <FlagIcon /> Aşamayı değiştir
                </ContextMenuSubTrigger>
                <ContextMenuSubContent>
                  <ContextMenuRadioGroup value={request.stage ?? NONE} onValueChange={changeStage}>
                    {STAGES.map((s) => (
                      <ContextMenuRadioItem key={s.code} value={s.code}>
                        {s.label}
                      </ContextMenuRadioItem>
                    ))}
                  </ContextMenuRadioGroup>
                </ContextMenuSubContent>
              </ContextMenuSub>
              {(request.stage ?? "new") === "new" && (
                <ContextMenuItem onSelect={() => run(() => markUnreachable(request.id), "Ulaşılamadı olarak kaydedildi")}>
                  <PhoneMissedIcon className="text-rose-600" /> Aradım, açmadı
                </ContextMenuItem>
              )}
              {["new", "contacted"].includes(request.stage ?? "new") && (
                <ContextMenuSub>
                  <ContextMenuSubTrigger>
                    <PhoneCallIcon /> İlk arama
                  </ContextMenuSubTrigger>
                  <ContextMenuSubContent>
                    <ContextMenuRadioGroup value={request.firstCall ?? NONE} onValueChange={(v) => run(() => setFirstCall(request.id, v === NONE ? null : v))}>
                      {FIRST_CALL.map((f) => (
                        <ContextMenuRadioItem key={f.code} value={f.code}>
                          {f.label}
                        </ContextMenuRadioItem>
                      ))}
                      <ContextMenuRadioItem value={NONE}>Henüz aranmadı</ContextMenuRadioItem>
                    </ContextMenuRadioGroup>
                  </ContextMenuSubContent>
                </ContextMenuSub>
              )}
              {request.stage === "contacted" && (
                <>
                  <ContextMenuSub>
                    <ContextMenuSubTrigger>
                      <HeartIcon /> İlgi
                    </ContextMenuSubTrigger>
                    <ContextMenuSubContent>
                      <ContextMenuRadioGroup
                        value={request.interest ? String(request.interest) : NONE}
                        onValueChange={(v) => run(() => setLeadTags(request.id, { interest: v === NONE ? null : Number(v) }))}
                      >
                        {INTEREST_LEVELS.map((l) => (
                          <ContextMenuRadioItem key={l.value} value={String(l.value)}>
                            {l.label}
                          </ContextMenuRadioItem>
                        ))}
                        <ContextMenuRadioItem value={NONE}>Seçilmedi</ContextMenuRadioItem>
                      </ContextMenuRadioGroup>
                    </ContextMenuSubContent>
                  </ContextMenuSub>
                  <ContextMenuSub>
                    <ContextMenuSubTrigger>
                      <FootprintsIcon /> Sonraki adım
                    </ContextMenuSubTrigger>
                    <ContextMenuSubContent>
                      <ContextMenuRadioGroup value={request.nextStep ?? NONE} onValueChange={(v) => run(() => setLeadTags(request.id, { nextStep: v === NONE ? null : v }))}>
                        {NEXT_STEPS.map((s) => (
                          <ContextMenuRadioItem key={s.code} value={s.code}>
                            {s.label}
                          </ContextMenuRadioItem>
                        ))}
                        <ContextMenuRadioItem value={NONE}>Seçilmedi</ContextMenuRadioItem>
                      </ContextMenuRadioGroup>
                    </ContextMenuSubContent>
                  </ContextMenuSub>
                </>
              )}
              <ContextMenuSub>
                <ContextMenuSubTrigger>
                  <UserRoundPenIcon /> Atanan kişi
                </ContextMenuSubTrigger>
                <ContextMenuSubContent>
                  <ContextMenuRadioGroup
                    value={request.assignedTo ?? NONE}
                    onValueChange={(v) => v !== (request.assignedTo ?? NONE) && run(() => assignRequest(request.id, v === NONE ? "" : v))}
                  >
                    {team.map((u) => (
                      <ContextMenuRadioItem key={u.id} value={u.id}>
                        <OwnerName team={team} id={u.id} />
                      </ContextMenuRadioItem>
                    ))}
                    <ContextMenuRadioItem value={NONE}>Atanmamış</ContextMenuRadioItem>
                  </ContextMenuRadioGroup>
                </ContextMenuSubContent>
              </ContextMenuSub>
              <ContextMenuSub>
                <ContextMenuSubTrigger>
                  <ShieldIcon /> Ürün
                </ContextMenuSubTrigger>
                <ContextMenuSubContent className="max-h-80">
                  <ContextMenuRadioGroup value={request.product} onValueChange={(v) => run(() => setRequestProduct(request.id, v))}>
                    {PRODUCTS.map((p) => (
                      <ContextMenuRadioItem key={p.code} value={p.code}>
                        {p.label}
                      </ContextMenuRadioItem>
                    ))}
                  </ContextMenuRadioGroup>
                </ContextMenuSubContent>
              </ContextMenuSub>
            </>
          )}

          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <BellIcon /> Hatırlatma kur
            </ContextMenuSubTrigger>
            <ContextMenuSubContent>
              {reminderTimes().map((t) => (
                <ContextMenuItem key={t.label} onSelect={() => remind(t.at)}>
                  {t.label}
                </ContextMenuItem>
              ))}
            </ContextMenuSubContent>
          </ContextMenuSub>
          <ContextMenuSeparator />

          {person.customer ? (
            <ContextMenuItem
              onSelect={() => {
                if (confirm("Bu kişi Leadler listesine geri alınsın mı? Poliçeleri silinmez.")) run(() => revertToLead(person.id), "Lead'e geri alındı");
              }}
            >
              <UndoIcon /> Lead&apos;e geri al
            </ContextMenuItem>
          ) : (
            <ContextMenuItem onSelect={() => setDialog("convert")}>
              <UserCheckIcon /> Müşteriye dönüştür
            </ContextMenuItem>
          )}
          {deletes && (
            <ContextMenuItem
              variant="destructive"
              onSelect={() => {
                setErr(null);
                setDialog("delete");
              }}
            >
              <Trash2Icon /> {deletes === "person" ? "Lead'i sil" : "Bu talebi sil"}
            </ContextMenuItem>
          )}
        </ContextMenuContent>
      </ContextMenu>

      {dialog === "delete" && (
        <DeleteLeadDialog
          name={person.name}
          product={productLabel(request?.product)}
          person={deletes === "person"}
          pending={pending}
          error={err}
          onCancel={() => setDialog(null)}
          onConfirm={remove}
        />
      )}
      {dialog === "convert" && (
        <ConvertDialog
          contactId={person.id}
          name={person.name}
          defaultProduct={request && request.product !== "genel" ? request.product : undefined}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "lost" && request && (
        <LostDialog
          onCancel={() => setDialog(null)}
          onConfirm={(reason) => {
            setDialog(null);
            run(() => moveStage(request.id, "lost", reason), "Aşama: Red");
          }}
        />
      )}
      {dialog === "quote" && request && (
        <QuoteDialog
          initial={request.quoteAmount}
          onCancel={() => setDialog(null)}
          onConfirm={(amount) => {
            setDialog(null);
            run(() => moveStage(request.id, "quoted", undefined, amount), "Aşama: Teklif Verildi");
          }}
        />
      )}
    </>
  );
}
