import Link from "next/link";
import { AlertCircleIcon, ChevronRightIcon, ExternalLinkIcon } from "lucide-react";
import { PageHeader } from "@/components/chips";
import { FunnelChart, type FunnelPoint } from "@/components/funnel-chart";
import { EmptyText, SectionCard } from "@/components/section-card";
import { StatCard as Stat, StatGrid } from "@/components/stat-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { productLabel, stage } from "@/lib/constants";
import { fmtDateTime } from "@/lib/format";
import {
  type FunnelData,
  type FunnelRow,
  FUNNEL_PERIODS,
  HOURLY_SINCE,
  type PartialRequest,
  contactCount,
  fetchFunnel,
  partialRequests,
  PHONE_FIRST_FORMS,
} from "@/lib/funnel";
import { SITE_PRODUCTS } from "@/lib/website";

export const dynamic = "force-dynamic";

const FORM_ORDER = ["urun", "evcil_lp", "saglik_lp", "teklif", "arama"];
const FORM_SUB: Record<string, string> = {
  urun: "Sigorta sayfalarındaki ve ana sayfadaki “Teklif al” formu",
  teklif: "“Hangisine ihtiyacım var?” soruları",
  arama: "Üst menüdeki “Biz sizi arayalım” paneli",
  evcil_lp: "Evcil hayvan reklam sayfası (sezarsigorta.com/teklif/evcil-hayvan/)",
  saglik_lp: "Meta / TikTok reklamlarının açtığı sağlık sayfası (sezarsigorta.com/teklif/saglik/)",
};

export default async function FormHunisi({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const days = FUNNEL_PERIODS.find((d) => String(d) === sp.gun) ?? 30;
  const [res, partials] = await Promise.all([fetchFunnel(days), partialRequests(days)]);

  return (
    <>
      <PageHeader title="Form Bitirmeyenler" sub="Sitedeki formlar kaç kez açıldı, hangi adımda bırakıldı, kaçı sonuna kadar dolduruldu.">
        {res.ok && res.data.now && <span className="text-xs text-muted-foreground">Son okuma: {fmtStamp(res.data.now)}</span>}
      </PageHeader>
      <Tabs value={String(days)}>
        <TabsList aria-label="Dönem">
          {FUNNEL_PERIODS.map((d) => (
            <TabsTrigger key={d} value={String(d)} asChild>
              <Link href={`/form-hunisi?gun=${d}`} aria-current={d === days ? "page" : undefined}>
                {d === 1 ? "Bugün" : `${d} gün`}
              </Link>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {res.ok ? (
        <FunnelView data={res.data} />
      ) : (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Sayılar web sitesinden alınamadı</AlertTitle>
          <AlertDescription>{res.reason}</AlertDescription>
        </Alert>
      )}
      <PartialList rows={partials} days={days} />
      <p className="text-xs text-muted-foreground">
        Sayımlar web sitesinde tutulur ve kimlik içermez; çerezleri reddeden ziyaretçiler de sayılır. Aynı kişi formu iki kez açarsa iki kez sayılır, bu yüzden
        buradaki “gönderildi” sayısı Lead Merkezi’ndeki talep sayısından biraz farklı olabilir.
      </p>
    </>
  );
}

function FunnelView({ data }: { data: FunnelData }) {
  const rows = data.rows;
  const open = sum(rows, (r) => r.open);
  const contact = sum(rows, contactCount);
  const done = sum(rows, (r) => r.done);
  const partial = Math.max(0, sum(rows.filter((r) => PHONE_FIRST_FORMS.includes(r.form)), (r) => contactCount(r) - r.done));

  return (
    <>
      <StatGrid>
        <Stat label="Form açıldı" value={String(open)} foot={data.days === 1 ? "Bugün" : `Son ${data.days} gün`} sub="Tüm formlar" />
        <Stat label="Telefon bırakıldı" value={String(contact)} foot={`Açılışların ${pct(contact, open)}`} sub="Aranabilir kişi" />
        <Stat label="Gönderildi" value={String(done)} foot={`Açılışların ${pct(done, open)}`} sub="Formu sonuna kadar dolduran" />
        <Stat label="Yarıda bırakılan" value={String(partial)} foot="Telefonu bırakıp formu bitirmeyen" sub="Lead Merkezi’ne “yarım” olarak düşer" />
      </StatGrid>

      {data.days === 1 ? (
        <SectionCard title="Saat saat" sub={`Bugün, ${fmtDay(data.to)}`} bodyClassName="px-2 pt-4 sm:px-6">
          {open ? <FunnelChart data={hourly(data, true)} by="hour" day={data.to} /> : <EmptyText text="Bugün henüz kayıt yok." />}
        </SectionCard>
      ) : (
        <div className="grid gap-4 @5xl/main:grid-cols-2">
          <SectionCard title="Günlük" sub={`${fmtDay(data.from)} – ${fmtDay(data.to)}`} bodyClassName="px-2 pt-4 sm:px-6">
            {open ? <FunnelChart data={daily(data)} /> : <EmptyText text="Bu dönemde kayıt yok." />}
          </SectionCard>
          <SectionCard
            title="Günün saatlerine göre"
            sub={`Dönemdeki tüm günler toplanır${data.from < HOURLY_SINCE ? ` · saatlik sayım ${fmtDay(HOURLY_SINCE)}’dan beri tutuluyor` : ""}`}
            bodyClassName="px-2 pt-4 sm:px-6"
          >
            {data.hourly?.length ? <FunnelChart data={hourly(data, false)} by="hour" /> : <EmptyText text="Bu dönemde saatlik kayıt yok." />}
          </SectionCard>
        </div>
      )}

      {FORM_ORDER.filter((f) => rows.some((r) => r.form === f)).map((f) => (
        <FormSection key={f} name={data.forms[f] ?? f} sub={FORM_SUB[f]} rows={rows.filter((r) => r.form === f).sort((a, b) => b.open - a.open)} />
      ))}
    </>
  );
}

function FormSection({ name, sub, rows }: { name: string; sub?: string; rows: FunnelRow[] }) {
  const byPolicy = rows.length > 1 || rows[0]?.policy !== "";
  const showContact = PHONE_FIRST_FORMS.includes(rows[0]?.form ?? "");
  return (
    <SectionCard title={name} sub={sub}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-6">{byPolicy ? "Sigorta / buton" : "Form"}</TableHead>
            <TableHead className="text-right">Açıldı</TableHead>
            {showContact && <TableHead className="text-right">Telefon bırakıldı</TableHead>}
            <TableHead className="text-right">Gönderildi</TableHead>
            <TableHead className="w-56 pr-6" title="Formu açanların yüzde kaçı sonuna kadar doldurup gönderdi">Gönderme oranı</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.policy || "-"}>
              <TableCell className="pl-6 font-medium">
                {siteUrl(r) ? (
                  <a href={siteUrl(r)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">
                    {policyName(r)}
                    <ExternalLinkIcon className="size-3 text-muted-foreground" aria-label="Sitede aç" />
                  </a>
                ) : (
                  policyName(r)
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">{r.open}</TableCell>
              {showContact && <TableCell className="text-right tabular-nums">{contactCount(r)}</TableCell>}
              <TableCell className="text-right tabular-nums">{r.done}</TableCell>
              <TableCell className="pr-6">
                <Rate a={r.done} b={r.open} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {rows.some((r) => r.steps.length) && (
        <div className="border-t px-6 py-3">
          {rows
            .filter((r) => r.steps.length)
            .map((r) => (
              <Steps key={r.policy || "-"} row={r} />
            ))}
        </div>
      )}
    </SectionCard>
  );
}

function Steps({ row }: { row: FunnelRow }) {
  const lines = [{ screen: 1, label: "Form açıldı", n: row.open }, ...row.steps.map((s) => ({ screen: s.step + 1, label: s.label || "—", n: s.n }))];
  return (
    <details className="group py-1">
      <summary className="flex cursor-pointer list-none items-center gap-1 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
        Adım adım: {policyName(row)}
      </summary>
      <Table className="mt-2">
        <TableHeader>
          <TableRow>
            <TableHead className="w-16">Ekran</TableHead>
            <TableHead>Adım</TableHead>
            <TableHead className="text-right">Kişi</TableHead>
            <TableHead className="w-56">Açılışa göre</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((l) => (
            <TableRow key={l.screen}>
              <TableCell className="tabular-nums text-muted-foreground">{l.screen}</TableCell>
              <TableCell>{l.label}</TableCell>
              <TableCell className="text-right tabular-nums">{l.n}</TableCell>
              <TableCell>
                <Rate a={l.n} b={row.open} />
              </TableCell>
            </TableRow>
          ))}
          <TableRow>
            <TableCell />
            <TableCell className="font-medium">Gönderildi</TableCell>
            <TableCell className="text-right font-medium tabular-nums">{row.done}</TableCell>
            <TableCell>
              <Rate a={row.done} b={row.open} />
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </details>
  );
}

function Rate({ a, b }: { a: number; b: number }) {
  return (
    <div className="flex items-center gap-2">
      <Progress value={b ? Math.min(100, (a / b) * 100) : 0} className="h-1.5 flex-1" />
      <span className="w-10 text-right text-xs tabular-nums">{pct(a, b)}</span>
    </div>
  );
}

/** Forms opened without a chosen cover are named after the button that opened them (site sends g_… since 13 Dec 2026). */
const BUTTONS: Record<string, string> = {
  g_kendin: "“Kendin yap” kartı formu (ana sayfa)",
  g_tektik: "“Tek tıkla: Teklif al” formu (ana sayfa altı)",
  g_arayalim: "“Biz sizi arayalım” butonu formu",
  g_test: "Test sonucu “Bu önerilerle teklif al” formu",
  g_yeni: "Gönderdikten sonra “Yeni teklif” formu",
  g_anasayfa: "Ana sayfadaki “Teklif al” formu",
  g_blog: "Blog yazısındaki “Teklif al” formu",
  g_sss: "SSS sayfasındaki “Teklif al” formu",
  g_iletisim: "İletişim sayfasındaki “Teklif al” formu",
  g_hakkimizda: "Hakkımızda sayfasındaki “Teklif al” formu",
  g_hasaryardimi: "Hasar yardımı sayfasındaki “Teklif al” formu",
  g_sigortalar: "Sigortalar sayfasındaki “Teklif al” formu",
  g_diger: "Diğer “Teklif al” formu",
};

const SITE = "https://sezarsigorta.com";
/** Site cover id → page slug under /sigortalar/. */
const POLICY_SLUG: Record<string, string> = {
  trafik: "zorunlu-trafik", kasko: "kasko", imm: "imm", dask: "dask-zorunlu-deprem", konut: "konut", tss: "tamamlayici-saglik",
  ozs: "ozel-saglik", hayat: "hayat", ferdi: "ferdi-kaza", seyahat: "seyahat-saglik", evcil: "evcil-hayvan", isyeri: "isyeri",
  tpl: "ucuncu-sahis-mali-sorumluluk", ims: "isveren-mali-sorumluluk", siber: "siber-risk", mesleki: "mesleki-sorumluluk",
  gsaglik: "grup-saglik", dno: "yonetici-sorumluluk", filo: "filo", nakliyat: "nakliyat",
};
/** Pages for the g_… button codes; the home page holds the "Kendin yap", "Tek tıkla" and "Biz sizi arayalım" buttons. */
const BUTTON_PATH: Record<string, string> = { g_blog: "/blog/", g_sss: "/sss/", g_iletisim: "/iletisim/", g_hakkimizda: "/hakkimizda/", g_hasaryardimi: "/hasar-yardimi/", g_sigortalar: "/sigortalar/" };

/** Where on the website the form in this row is opened from (undefined when unknown). */
function siteUrl(r: FunnelRow): string | undefined {
  if (r.form === "evcil_lp") return `${SITE}/teklif/evcil-hayvan/`;
  if (r.form === "saglik_lp") return `${SITE}/teklif/saglik/`;
  if (r.form !== "urun" || !r.policy) return undefined;
  if (POLICY_SLUG[r.policy]) return `${SITE}/sigortalar/${POLICY_SLUG[r.policy]}-sigortasi/`;
  if (!r.policy.startsWith("g_") || r.policy === "g_diger") return undefined;
  return SITE + (BUTTON_PATH[r.policy] ?? "/");
}

function policyName(r: FunnelRow) {
  if (!r.policy) return r.form === "urun" ? "Önceki kayıtlar (buton bilgisi yok)" : "Tümü";
  if (r.policy.startsWith("g_")) return BUTTONS[r.policy] ?? `${r.policy.slice(2)} sayfasındaki “Teklif al” formu`;
  return SITE_PRODUCTS[r.policy] ? productLabel(SITE_PRODUCTS[r.policy]) : r.policy;
}

/** One point per day of the period (empty days included), all forms together. */
function daily(data: FunnelData): FunnelPoint[] {
  const by = new Map<string, FunnelPoint>();
  for (let d = new Date(`${data.from}T12:00:00Z`); d.toISOString().slice(0, 10) <= data.to; d.setUTCDate(d.getUTCDate() + 1)) {
    const k = d.toISOString().slice(0, 10);
    by.set(k, { date: k, open: 0, contact: 0, done: 0 });
  }
  for (const x of data.daily) {
    const p = by.get(x.day);
    if (!p) continue;
    p.open += x.open ?? 0;
    p.done += x.done ?? 0;
    p.contact += contactCount({ form: x.form, contact: x.contact ?? 0, done: x.done ?? 0 });
  }
  return [...by.values()];
}

/** One point per hour: today's hours up to now, or all 24 hours summed over the period. */
function hourly(data: FunnelData, todayOnly: boolean): FunnelPoint[] {
  const nowHour = data.now ? Number(data.now.slice(11, 13)) : 23;
  const last = todayOnly ? nowHour : 23;
  const pts: FunnelPoint[] = Array.from({ length: last + 1 }, (_, h) => ({ date: String(h).padStart(2, "0"), open: 0, contact: 0, done: 0 }));
  for (const x of data.hourly ?? []) {
    if (todayOnly && x.day !== data.to) continue;
    const p = pts[x.hour];
    if (!p) continue;
    p.open += x.open ?? 0;
    p.done += x.done ?? 0;
    p.contact += contactCount({ form: x.form, contact: x.contact ?? 0, done: x.done ?? 0 });
  }
  return pts;
}

function PartialList({ rows, days }: { rows: PartialRequest[]; days: number }) {
  return (
    <SectionCard
      title="Yarıda bırakılan talepler"
      sub={`Telefonunu bırakıp formu bitirmeyenler ve doldurdukları bilgiler (${days === 1 ? "bugün" : `son ${days} gün`}). Formu sonradan tamamlayanlar listeden çıkar.`}
    >
      {rows.length ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-32 pl-6">Tarih / saat</TableHead>
              <TableHead>Kişi</TableHead>
              <TableHead>Sigorta</TableHead>
              <TableHead>Doldurulan bilgiler</TableHead>
              <TableHead className="pr-6">Durum</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="pl-6 align-top whitespace-nowrap tabular-nums text-muted-foreground">{fmtDateTime(r.createdAt)}</TableCell>
                <TableCell className="align-top">
                  <Link href={`/kisiler/${r.contactId}`} className="font-medium hover:underline">
                    {r.name}
                  </Link>
                </TableCell>
                <TableCell className="align-top">{productLabel(r.product)}</TableCell>
                <TableCell className="align-top whitespace-normal">
                  {r.filled.length ? (
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                      {r.filled.map(([k, v]) => (
                        <div key={k} className="contents">
                          <dt className="text-muted-foreground">{k}</dt>
                          <dd className="max-w-96 break-words">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <span className="text-xs text-muted-foreground">Yalnızca ad ve telefon</span>
                  )}
                </TableCell>
                <TableCell className="pr-6 align-top">
                  <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs ${stage(r.stage).tone}`}>{stage(r.stage).label}</span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <EmptyText text="Bu dönemde yarıda bırakılan talep yok." />
      )}
    </SectionCard>
  );
}

function sum(rows: FunnelRow[], f: (r: FunnelRow) => number) {
  return rows.reduce((a, r) => a + f(r), 0);
}

function pct(a: number, b: number) {
  return b ? `%${Math.round((a / b) * 100)}` : "—";
}

function fmtStamp(s: string) {
  const [ymd, hm] = s.split(" ");
  return `${fmtDay(ymd)} ${hm ?? ""}`.trim();
}

function fmtDay(ymd: string) {
  return new Date(`${ymd}T12:00:00+03:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long" });
}
