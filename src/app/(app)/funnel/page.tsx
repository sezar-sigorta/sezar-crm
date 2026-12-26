import Link from "next/link";
import { PageHeader } from "@/components/chips";
import { MIN_SAMPLE, PeriodTabs, dateSpan, pct, readPeriod } from "@/components/report-parts";
import { type ReportRow, ReportsView } from "@/components/reports-view";
import { StatCard as Stat, StatGrid } from "@/components/stat-card";
import { fetchFunnel } from "@/lib/funnel";
import { campaignReport } from "@/lib/queries";

export const dynamic = "force-dynamic";

/** Website funnels: the form name their leads carry, the code the site counts openings under, and where they live. */
const FUNNELS = [
  { form: "Evcil hayvan funnel page", code: "evcil_lp", name: "Evcil hayvan sayfası", where: "sezarsigorta.com/teklif/evcil-hayvan/" },
  { form: "Sağlık funnel page", code: "saglik_lp", name: "Sağlık sayfası", where: "sezarsigorta.com/teklif/saglik/" },
  { form: "Ürün teklif formu", code: "urun", name: "Ana site teklif formu", where: "Ana sayfa ve sigorta sayfalarındaki “Teklif al”" },
  { form: "Teklif sihirbazı", code: "teklif", name: "Teklif sihirbazı", where: "“Hangisine ihtiyacım var?” soruları" },
  { form: "Sizi arayalım", code: "arama", name: "Sizi arayalım", where: "Üst menüdeki arama talebi" },
];

/** Every funnel (landing page or form) with how often it was opened and what became of its leads. */
export default async function Funnellar({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { period, days } = readPeriod((await searchParams).donem);
  const [all, site] = await Promise.all([campaignReport("form", days), days ? fetchFunnel(days) : null]);
  // Leads typed in by hand went through no funnel.
  const rows = all.filter((r) => r.key || r.source === "website" || r.source === "meta");
  const byHand = all.reduce((a, r) => a + r.total, 0) - rows.reduce((a, r) => a + r.total, 0);
  const opens = (code: string) => (site?.ok ? site.data.rows.filter((r) => r.form === code).reduce((a, r) => a + r.open, 0) : null);

  const none = { spend: null, clicks: null, visits: null };
  const view: ReportRow[] = rows.map((r) => {
    const f = r.source === "website" ? FUNNELS.find((x) => x.form === r.key) : undefined;
    return {
      id: `${r.source}|${r.key}`,
      name: f?.name ?? r.key,
      missing: "Funnel bilgisi yok",
      href: `/talepler?${new URLSearchParams(r.key ? { form: r.key } : { kaynak: r.source })}`,
      meta: `${f?.where ?? (r.source === "meta" ? "Meta reklam formu" : "Web sitesi")} · ${dateSpan(r.first, r.last)}`,
      products: r.products,
      total: r.total,
      reached: r.reached,
      won: r.won,
      avgFirstResponseMin: r.avgFirstResponseMin,
      waiting: r.waiting,
      lost: r.lost,
      topLostReason: r.topLostReason,
      partial: r.partial,
      opens: f ? opens(f.code) : null,
      ...none,
    };
  });
  // Opened but no lead yet.
  for (const f of FUNNELS) {
    const n = opens(f.code);
    if (!n || rows.some((r) => r.source === "website" && r.key === f.form)) continue;
    view.push({
      id: `site-only|${f.code}`, name: f.name, missing: "", href: null, meta: `${f.where} · Talep yok`, products: [], total: 0, reached: 0, won: 0,
      avgFirstResponseMin: null, waiting: 0, lost: 0, topLostReason: null, partial: 0, opens: n, ...none,
    });
  }

  const sum = (f: (r: ReportRow) => number | null | undefined) => view.reduce((a, r) => a + (f(r) ?? 0), 0);
  const total = sum((r) => r.total);
  const reached = sum((r) => r.reached);
  const won = sum((r) => r.won);
  const partial = sum((r) => r.partial);

  return (
    <>
      <PageHeader title="Funnel'lar" sub="Hangi sayfa ya da form kaç talep getirdi, kaçı satışa döndü." />
      <PeriodTabs path="/funnel" period={period} />

      <StatGrid>
        <Stat label="Toplam talep" value={String(total)} foot={`${view.length} funnel`} sub={byHand ? `Elle eklenen ${byHand} talep hariç` : "Seçili dönemde gelen"} />
        <Stat label="Yarım kalan" value={String(partial)} foot={`Taleplerin ${pct(partial, total)}`} sub="Telefonu bırakıp formu bitirmeyen" />
        <Stat label="Ulaşılan" value={pct(reached, total)} foot={`${reached} talep`} sub="İlk dönüşü yapılanlar" />
        <Stat label="Satış" value={pct(won, total)} foot={`${won} talep`} sub="Poliçeye dönenler" />
      </StatGrid>

      <ReportsView rows={view} col="Funnel" kind="funnel" minSample={MIN_SAMPLE} chartTitle="Funnel'lara göre talepler" />
      {site && !site.ok && <p className="text-sm text-brand">Form açılma sayıları alınamadı: {site.reason}</p>}
      <p className="text-xs text-muted-foreground">
        Form açıldı: web sitesinin kendi sayımıdır{days ? "" : "; “Tümü” seçiliyken gösterilmez"}. Hangi adımda bırakıldığı{" "}
        <Link href="/form-hunisi" className="underline">
          Form Bitirmeyenler
        </Link>{" "}
        sayfasındadır. Yarım kalanlar talep sayısının içindedir. {MIN_SAMPLE}&apos;ten az talebi olan satırların oranı soluk gösterilir.
      </p>
    </>
  );
}
