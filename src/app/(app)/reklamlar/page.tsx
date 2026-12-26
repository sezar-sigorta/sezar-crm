import { PageHeader } from "@/components/chips";
import { MIN_SAMPLE, PeriodTabs, dateSpan, pct, readPeriod } from "@/components/report-parts";
import { type ReportRow, ReportsView } from "@/components/reports-view";
import { StatCard as Stat, StatGrid } from "@/components/stat-card";
import { adLabel, channelOf, isAd, sourceLabel } from "@/lib/constants";
import { type AdStats, adStatsKey, groupAdStats, metaAdStats } from "@/lib/meta-ads";
import { campaignReport } from "@/lib/queries";

export const dynamic = "force-dynamic";

const tl = (n: number) => `${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;
const int = (n: number) => n.toLocaleString("tr-TR");

/** Every ad with its spend (Meta) and what became of its leads (CRM). Leads that came without an ad are a second table. */
export default async function Reklamlar({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { period, days } = readPeriod((await searchParams).donem);
  const [rows, meta] = await Promise.all([campaignReport("ad", days), metaAdStats(days)]);
  const stats = meta.ok ? groupAdStats(meta.ads) : new Map<string, AdStats>();

  const base = (r: (typeof rows)[number]) => ({
    id: `${r.source}|${r.parent}|${r.key}`,
    products: r.products,
    total: r.total,
    reached: r.reached,
    won: r.won,
    avgFirstResponseMin: r.avgFirstResponseMin,
    waiting: r.waiting,
    lost: r.lost,
    topLostReason: r.topLostReason,
  });

  const adRows = rows.filter((r) => isAd(r.key));
  const ads: ReportRow[] = adRows.map((r) => {
    const k = adStatsKey(r.parent, r.key);
    const s = stats.get(k);
    stats.delete(k);
    return {
      ...base(r),
      name: r.key,
      missing: "",
      href: `/talepler?${new URLSearchParams({ reklam: r.key!, ...(r.parent ? { kampanya: r.parent } : {}) })}`,
      meta: `${sourceLabel(r.source)} · ${dateSpan(r.first, r.last)}`,
      ...adFields(s),
      campaign: r.parent,
    };
  });
  // Left after matching: ads without a lead in this period.
  for (const [k, s] of stats) {
    ads.push({
      id: `meta-only|${k}`,
      name: s.ad,
      missing: "",
      href: null,
      meta: "Talep yok",
      products: [],
      total: 0,
      reached: 0,
      won: 0,
      avgFirstResponseMin: null,
      waiting: 0,
      lost: 0,
      topLostReason: null,
      ...adFields(s),
    });
  }

  const otherRows = rows.filter((r) => !isAd(r.key));
  const others: ReportRow[] = otherRows.map((r) => ({
    ...base(r),
    name: adLabel(r.key),
    missing: r.source === "meta" || r.source === "website" ? "Kaynağı bilinmeyen" : `Elle eklenen (${sourceLabel(r.source)})`,
    href: `/talepler?${new URLSearchParams(r.key ? { reklam: r.key } : { kaynak: channelOf(r.source) })}`,
    meta: `${sourceLabel(r.source)} · ${dateSpan(r.first, r.last)}`,
    ...adFields(undefined),
  }));

  const sum = (f: (r: ReportRow) => number | null) => ads.reduce((a, r) => a + (f(r) ?? 0), 0);
  const leads = sum((r) => r.total);
  const won = sum((r) => r.won);
  const spend = sum((r) => r.spend);
  const all = rows.reduce((a, r) => a + r.total, 0);

  return (
    <>
      <PageHeader title="Reklamlar" sub="Hangi reklam ne kadar harcadı, kaç talep ve satış getirdi." />
      <PeriodTabs path="/reklamlar" period={period} />

      <StatGrid>
        <Stat label="Harcama" value={meta.ok ? tl(spend) : "—"} foot={`${ads.length} reklam`} sub="Seçili dönemde, Meta" />
        <Stat label="Tıklama" value={meta.ok ? int(sum((r) => r.clicks)) : "—"} foot={meta.ok ? `${int(sum((r) => r.visits))} site açılışı` : "Meta'dan alınamadı"} sub="Bağlantı tıklamaları" />
        <Stat label="Reklamdan gelen talep" value={String(leads)} foot={meta.ok && leads ? `Talep başına ${tl(spend / leads)}` : "Talep başına —"} sub={`Dönemdeki ${all} talebin ${leads} tanesi`} />
        <Stat label="Satış" value={String(won)} foot={`Taleplerin ${pct(won, leads)}`} sub="Reklamdan gelip poliçeye dönenler" />
      </StatGrid>

      {!meta.ok && <p className="text-sm text-brand">Meta harcama ve tıklama rakamları alınamadı: {meta.error}</p>}
      <ReportsView rows={ads} col="Reklam" kind="ad" spend={meta.ok} minSample={MIN_SAMPLE} empty="Bu dönemde reklam yok." />

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Reklama bağlanamayan talepler</h2>
          <p className="text-sm text-muted-foreground">
            Reklam adı taşımadan gelenler. Instagram profil linki, profildeki bağlantıya tıklayanlardır; profile bir reklamdan gelmiş de olabilirler.
          </p>
        </div>
        <ReportsView rows={others} col="Kaynak" kind="other" minSample={MIN_SAMPLE} />
      </section>

      <p className="text-xs text-muted-foreground">
        Harcama, tıklama ve site açılışı Meta&apos;dan gelir, 15 dakikada bir yenilenir. {MIN_SAMPLE}&apos;ten az talebi olan satırların oranı soluk gösterilir, çünkü az veriyle
        oran yanıltıcı olabilir. Bekleyen: henüz aranmamış.
      </p>
    </>
  );
}

function adFields(s: AdStats | undefined) {
  return {
    spend: s?.spend ?? null,
    clicks: s?.clicks ?? null,
    visits: s?.visits ?? null,
    campaign: s?.campaign ?? null,
    instagram: s?.instagram ?? [],
    post: s?.post ?? null,
    active: s ? s.active : null,
  };
}
