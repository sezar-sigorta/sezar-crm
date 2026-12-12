import Link from "next/link";
import { AlertCircleIcon, ChevronRightIcon } from "lucide-react";
import { PageHeader } from "@/components/chips";
import { FunnelChart, type FunnelPoint } from "@/components/funnel-chart";
import { EmptyText, SectionCard } from "@/components/section-card";
import { StatCard as Stat, StatGrid } from "@/components/stat-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { productLabel } from "@/lib/constants";
import { type FunnelData, type FunnelRow, FUNNEL_PERIODS, contactCount, fetchFunnel } from "@/lib/funnel";
import { SITE_PRODUCTS } from "@/lib/website";

export const dynamic = "force-dynamic";

const FORM_ORDER = ["urun", "teklif", "arama"];
const FORM_SUB: Record<string, string> = {
  urun: "Sigorta sayfalarındaki ve ana sayfadaki “Teklif al” formu",
  teklif: "“Hangisine ihtiyacım var?” soruları",
  arama: "Üst menüdeki “Biz sizi arayalım” paneli",
};

export default async function FormHunisi({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const days = FUNNEL_PERIODS.find((d) => String(d) === sp.gun) ?? 30;
  const res = await fetchFunnel(days);

  return (
    <>
      <PageHeader title="Form hunisi" sub="Sitedeki formlar kaç kez açıldı, hangi adımda bırakıldı, kaçı gönderildi." />
      <Tabs value={String(days)}>
        <TabsList aria-label="Dönem">
          {FUNNEL_PERIODS.map((d) => (
            <TabsTrigger key={d} value={String(d)} asChild>
              <Link href={`/form-hunisi?gun=${d}`} aria-current={d === days ? "page" : undefined}>
                {d} gün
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
  const partial = Math.max(0, sum(rows.filter((r) => r.form === "urun"), (r) => contactCount(r) - r.done));

  return (
    <>
      <StatGrid>
        <Stat label="Form açıldı" value={String(open)} foot={`Son ${data.days} gün`} sub="Tüm formlar" />
        <Stat label="Telefon bırakıldı" value={String(contact)} foot={`Açılışların ${pct(contact, open)}`} sub="Aranabilir kişi" />
        <Stat label="Gönderildi" value={String(done)} foot={`Açılışların ${pct(done, open)}`} sub="Formu sonuna kadar dolduran" />
        <Stat label="Yarıda bırakılan" value={String(partial)} foot="Telefonu bırakıp formu bitirmeyen" sub="Lead Merkezi’ne “yarım” olarak düşer" />
      </StatGrid>

      <SectionCard title="Günlük" sub={`${fmtDay(data.from)} – ${fmtDay(data.to)}`} bodyClassName="px-2 pt-4 sm:px-6">
        {open ? <FunnelChart data={daily(data)} /> : <EmptyText text="Bu dönemde kayıt yok." />}
      </SectionCard>

      {FORM_ORDER.filter((f) => rows.some((r) => r.form === f)).map((f) => (
        <FormSection key={f} name={data.forms[f] ?? f} sub={FORM_SUB[f]} rows={rows.filter((r) => r.form === f).sort((a, b) => b.open - a.open)} />
      ))}
    </>
  );
}

function FormSection({ name, sub, rows }: { name: string; sub?: string; rows: FunnelRow[] }) {
  const byPolicy = rows.length > 1 || rows[0]?.policy !== "";
  const showContact = rows[0]?.form === "urun";
  return (
    <SectionCard title={name} sub={sub}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-6">{byPolicy ? "Sigorta" : "Form"}</TableHead>
            <TableHead className="text-right">Açıldı</TableHead>
            {showContact && <TableHead className="text-right">Telefon bırakıldı</TableHead>}
            <TableHead className="text-right">Gönderildi</TableHead>
            <TableHead className="w-56 pr-6">Açılış → gönderim</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.policy || "-"}>
              <TableCell className="pl-6 font-medium">{policyName(r)}</TableCell>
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

function policyName(r: FunnelRow) {
  if (!r.policy) return r.form === "urun" ? "Sigorta seçilmeden açıldı" : "Tümü";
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

function sum(rows: FunnelRow[], f: (r: FunnelRow) => number) {
  return rows.reduce((a, r) => a + f(r), 0);
}

function pct(a: number, b: number) {
  return b ? `%${Math.round((a / b) * 100)}` : "—";
}

function fmtDay(ymd: string) {
  return new Date(`${ymd}T12:00:00+03:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long" });
}
