import { headers } from "next/headers";
import { PullMetaButton } from "@/components/pull-meta-button";
import { RetryButton } from "@/components/retry-button";
import { SendMetaEventsButton } from "@/components/send-meta-events-button";
import { TestSlackButton } from "@/components/test-slack-button";
import { Chip, PageHeader } from "@/components/chips";
import { EmptyText, SectionCard } from "@/components/section-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { fmtDateTime } from "@/lib/format";
import { META_STAGE_EVENTS, metaCrmConfigured, metaEventStats } from "@/lib/meta-crm";
import { recentInbox } from "@/lib/queries";
import { slackConfigured } from "@/lib/slack";

export const dynamic = "force-dynamic";

export default async function Entegrasyonlar() {
  const [rows, ev] = await Promise.all([recentInbox(), metaEventStats()]);
  const crmOk = metaCrmConfigured();
  const h = await headers();
  const base = process.env.PUBLIC_URL || `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const checks = [
    { name: "Web sitesi formu", ok: !!process.env.WEBSITE_INTAKE_SECRET, need: "WEBSITE_INTAKE_SECRET" },
    {
      name: "Meta Lead Ads",
      ok: !!(process.env.META_APP_SECRET && process.env.META_VERIFY_TOKEN && process.env.META_PAGE_ACCESS_TOKEN),
      need: "META_APP_SECRET, META_VERIFY_TOKEN, META_PAGE_ACCESS_TOKEN",
    },
  ];

  return (
    <>
      <PageHeader title="Entegrasyonlar" sub="Lead'lerin CRM'e nereden ve nasıl geldiği." />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <Head name={checks[0].name} ok={checks[0].ok} need={checks[0].need} />
            <CardDescription>sezarsigorta.com&apos;daki teklif ve &quot;sizi arayalım&quot; formları WordPress&apos;e kaydedilir ve aynı anda buraya gönderilir.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="space-y-1">
              <Row k="Adres" v={`${base}/api/intake/website`} />
              <Row k="Başlık" v="x-sezar-secret: <WEBSITE_INTAKE_SECRET>" />
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">WordPress: Ayarlar → Genel → &quot;Sezar CRM&quot; alanlarına bu adres ve anahtar girilir.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Head name={checks[1].name} ok={checks[1].ok} need={checks[1].need} />
            <CardDescription>Facebook / Instagram lead formları doldurulduğunda Meta bu adrese haber verir, CRM formu Graph API&apos;den çeker.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="space-y-1">
              <Row k="Callback URL" v={`${base}/api/meta/webhook`} />
              <Row k="Verify token" v="<META_VERIFY_TOKEN>" />
              <Row k="Alan" v="Page → leadgen" />
            </dl>
            {checks[1].ok && <PullMetaButton />}
          </CardContent>
        </Card>
        <Card className="md:col-span-2">
          <CardHeader>
            <Head name="Meta satış bildirimi (Conversions API – CRM)" ok={crmOk} need="META_CRM_DATASET_ID, META_CRM_TOKEN, CRON_SECRET" />
            <CardDescription>
              Meta lead formlarından gelen lead&apos;lerin aşamaları Meta&apos;ya bildirilir; Meta reklamları satışa dönen kişilere benzeyenlere göstermeyi öğrenir.
              Sadece lead ID ve aşama gider. Red bildirilmez.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="space-y-1">
              <Row k="Olaylar" v={Object.values(META_STAGE_EVENTS).join(" → ")} />
              <Row k="Kaynak adı" v="lead_event_source: Sezar CRM · event_source: crm" />
              <Row k="Durum" v={`${ev.sent} gönderildi · ${ev.pending} bekliyor · ${ev.failed} hata · ${ev.expired} süresi doldu (7 gün)`} />
              <Row k="Son gönderim" v={ev.lastSentAt ? fmtDateTime(ev.lastSentAt) : "—"} />
              {ev.lastError && <Row k="Son hata" v={ev.lastError} />}
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              Aşama değişince hemen gönderilir; gönderilemeyenler her sabah 10:00&apos;da yeniden denenir.
            </p>
            {crmOk && <SendMetaEventsButton />}
          </CardContent>
        </Card>
        <Card className="md:col-span-2">
          <CardHeader>
            <Head name="Slack bildirimleri" ok={slackConfigured()} need="SLACK_WEBHOOK_URL" />
            <CardDescription>
              Siteden veya Meta&apos;dan yeni lead gelince, online poliçe satılınca ve bir form işlenemeyince Slack kanalına formdaki bilgilerle mesaj gider.
              {process.env.SLACK_SHOW_FULL_TC === "1" ? " T.C. kimlik numaraları tam gösterilir." : " T.C. kimlik numaralarının yalnızca son 3 hanesi görünür."}
            </CardDescription>
          </CardHeader>
          {slackConfigured() && (
            <CardContent>
              <TestSlackButton />
            </CardContent>
          )}
        </Card>
      </div>

      <SectionCard title="Son gelen kayıtlar">
        {rows.length === 0 ? (
          <EmptyText text="Henüz dışarıdan kayıt gelmedi." />
        ) : (
          <Table className="min-w-[640px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-5">Zaman</TableHead>
                <TableHead>Kanal</TableHead>
                <TableHead>Durum</TableHead>
                <TableHead className="pr-5">Hata</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="pl-5">{fmtDateTime(r.createdAt)}</TableCell>
                  <TableCell>{r.channel === "meta" ? "Meta" : r.channel === "instagram" ? `Instagram DM (test) · ${igNote(r.payload)}` : "Web sitesi"}</TableCell>
                  <TableCell>
                    {r.status === "processed" ? (
                      <Chip tone="border-emerald-200 bg-emerald-50 text-emerald-800">İşlendi</Chip>
                    ) : r.status === "failed" ? (
                      <Chip tone="border-orange-200 bg-orange-50 text-brand">Hata</Chip>
                    ) : (
                      <Chip tone="border-line text-ink-2">Bekliyor</Chip>
                    )}
                  </TableCell>
                  <TableCell className="pr-5 text-xs whitespace-normal text-muted-foreground">
                    <div className="flex items-center gap-3">
                      <span className="line-clamp-2 break-all">{r.error ?? ""}</span>
                      {r.status !== "processed" && <RetryButton id={r.id} />}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>
    </>
  );
}

function Head({ name, ok, need }: { name: string; ok: boolean; need: string }) {
  return (
    <CardTitle className="flex items-center gap-2 font-display text-base font-semibold">
      {name}
      {ok ? (
        <Chip tone="border-emerald-200 bg-emerald-50 text-emerald-800">Ayarlı</Chip>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0}>
              <Chip tone="border-orange-200 bg-orange-50 text-brand">Ayarlanmadı</Chip>
            </span>
          </TooltipTrigger>
          <TooltipContent>Eksik: {need}</TooltipContent>
        </Tooltip>
      )}
    </CardTitle>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid grid-cols-[110px_1fr] gap-2 text-sm">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="font-mono text-xs leading-5 break-all">{v}</dd>
    </div>
  );
}

/** Test stage of Instagram DMs (api/meta/instagram): "gelen · metin", plus whether another app owns the chat. */
function igNote(payload: unknown) {
  const p = (payload ?? {}) as { direction?: string; kind?: string; list?: string };
  return [p.direction, p.kind, p.list === "standby" && "başka uygulamada"].filter(Boolean).join(" · ");
}
