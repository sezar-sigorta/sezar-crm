import Link from "next/link";
import { PageHeader } from "@/components/chips";
import { type ReportRow, ReportsView } from "@/components/reports-view";
import { StatCard as Stat, StatGrid } from "@/components/stat-card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { adLabel, channelOf, formLabel, isAd, sourceLabel } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import { adStatsKey, groupAdStats, metaAdStats } from "@/lib/meta-ads";
import { type ReportGroup, campaignReport } from "@/lib/queries";

export const dynamic = "force-dynamic";

const GROUPS: { v: ReportGroup; label: string; col: string }[] = [
  { v: "form", label: "Formlar", col: "Form" },
  { v: "campaign", label: "Kampanyalar", col: "Kampanya" },
  { v: "ad", label: "Reklamlar", col: "Reklam" },
];
const PERIODS = [
  { v: "7", label: "7 gün" },
  { v: "30", label: "30 gün" },
  { v: "90", label: "90 gün" },
  { v: "all", label: "Tümü" },
];
/** Below this many leads a rate says little. */
const MIN_SAMPLE = 5;

export default async function Raporlar({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const group = (GROUPS.find((g) => g.v === sp.grup)?.v ?? "form") as ReportGroup;
  const period = PERIODS.find((p) => p.v === sp.donem)?.v ?? "30";
  const days = period === "all" ? null : Number(period);
  const [rows, meta] = await Promise.all([campaignReport(group, days), group === "form" ? null : metaAdStats(days)]);
  // Spend and clicks per ad / campaign from Meta. What is left after matching had no leads: added as its own row.
  const stats = meta?.ok && group !== "form" ? groupAdStats(meta.ads, group) : new Map<string, never>();
  const spendTotal = meta?.ok ? meta.ads.reduce((a, r) => a + r.spend, 0) : null;
  const takeStats = (campaign: string | null, ad: string | null) => {
    const k = adStatsKey(campaign, ad);
    const s = stats.get(k) ?? null;
    stats.delete(k);
    return s;
  };
  const col = GROUPS.find((g) => g.v === group)!.col;
  const qs = (o: Record<string, string>) => `?${new URLSearchParams({ grup: group, donem: period, ...o })}`;

  const label = group === "ad" ? adLabel : formLabel;
  // In the ad report some rows are a source (profile link, no ad name): shown, but never counted as an ad.
  const named = rows.filter((r) => (group === "ad" ? isAd(r.key) : r.key));
  const fromAds = named.reduce((a, r) => a + r.total, 0);
  const total = rows.reduce((a, r) => a + r.total, 0);
  const won = rows.reduce((a, r) => a + r.won, 0);
  const reached = rows.reduce((a, r) => a + r.reached, 0);
  const tracked = named.filter((r) => r.total >= MIN_SAMPLE);
  const best = tracked.length ? tracked.reduce((a, r) => (r.won / r.total > a.won / a.total ? r : a)) : null;
  const view: ReportRow[] = rows.map((r) => ({
    id: `${r.source}|${r.parent}|${r.key}`,
    name: label(r.key),
    missing: r.source === "meta" || r.source === "website" ? `(${col.toLocaleLowerCase("tr")} bilgisi yok)` : "Elle eklenenler",
    href: r.key
      ? `/talepler?${new URLSearchParams(group === "form" ? { form: r.key } : group === "ad" ? { reklam: r.key, ...(r.parent ? { kampanya: r.parent } : {}) } : { kampanya: r.key })}`
      : `/talepler?${new URLSearchParams({ kaynak: channelOf(r.source) })}`,
    meta: `${sourceLabel(r.source)}${r.parent ? ` · ${r.parent}` : ""} · ${fmtDate(r.first)}${r.first.toDateString() !== r.last.toDateString() ? ` – ${fmtDate(r.last)}` : ""}`,
    products: r.products,
    total: r.total,
    reached: r.reached,
    won: r.won,
    avgFirstResponseMin: r.avgFirstResponseMin,
    waiting: r.waiting,
    lost: r.lost,
    topLostReason: r.topLostReason,
    ...adNumbers(r.key ? (group === "ad" ? takeStats(r.parent, r.key) : takeStats(r.key, null)) : null),
  }));
  for (const [k, s] of stats) {
    view.push({
      id: `meta-only|${k}`,
      name: group === "ad" ? s.ad : s.campaign,
      missing: "",
      href: null,
      meta: group === "ad" && s.campaign !== s.ad ? `Meta reklamı · ${s.campaign} · CRM'de talep yok` : "Meta reklamı · CRM'de talep yok",
      products: [],
      total: 0,
      reached: 0,
      won: 0,
      avgFirstResponseMin: null,
      waiting: 0,
      lost: 0,
      topLostReason: null,
      ...adNumbers(s),
    });
  }

  return (
    <>
      <PageHeader title="Raporlar" sub="Hangi form, kampanya ve reklam lead getiriyor, hangisi satışa dönüyor." />

      <div className="flex flex-wrap items-center gap-3">
        <LinkTabs label="Gruplama" value={group} items={GROUPS.map((g) => ({ v: g.v, label: g.label, href: `/raporlar${qs({ grup: g.v })}` }))} />
        <LinkTabs label="Dönem" value={period} items={PERIODS.map((p) => ({ v: p.v, label: p.label, href: `/raporlar${qs({ donem: p.v })}` }))} />
      </div>

      <StatGrid>
        <Stat label="Toplam talep" value={String(total)} foot={group === "ad" ? `${fromAds} talep adı belli ${named.length} reklamdan` : `${named.length} ${col.toLocaleLowerCase("tr")}`} sub="Seçili dönemde gelen" />
        <Stat label="Ulaşılan" value={pct(reached, total)} foot={`${reached} talep`} sub="İlk dönüşü yapılanlar" />
        <Stat label="Satış" value={pct(won, total)} foot={`${won} talep`} sub="Poliçeye dönenler" />
        <Stat
          label={`En iyi dönüşen ${col.toLocaleLowerCase("tr")}`}
          value={best ? pct(best.won, best.total) : "—"}
          foot={best ? (label(best.key) ?? "—") : "Yeterli veri yok"}
          sub={`En az ${MIN_SAMPLE} talebi olanlar arasında`}
        />
      </StatGrid>

      <ReportsView rows={view} col={col} minSample={MIN_SAMPLE} spendTotal={spendTotal} />
      {meta && !meta.ok && <p className="text-sm text-brand">Meta harcama ve tıklama rakamları alınamadı: {meta.error}</p>}
      <p className="text-xs text-muted-foreground">
        {MIN_SAMPLE}&apos;ten az talebi olan satırların oranı soluk gösterilir, çünkü az veriyle oran yanıltıcı olabilir. Bekleyen: henüz aranmamış.
        {group === "ad" && " Instagram profil linki bir reklam değildir: profildeki bağlantıya tıklayanlardır; profile bir reklamdan gelmiş de olabilirler."}
        {meta?.ok && " Harcama, tıklama ve site açılışı Meta'dan gelir, 15 dakikada bir yenilenir. Instagram profiline yönlendiren reklamların talepleri Instagram profil linki satırında sayılır."}
      </p>
    </>
  );
}

function LinkTabs({ label, value, items }: { label: string; value: string; items: { v: string; label: string; href: string }[] }) {
  return (
    <Tabs value={value}>
      <TabsList aria-label={label}>
        {items.map((i) => (
          <TabsTrigger key={i.v} value={i.v} asChild>
            <Link href={i.href} aria-current={value === i.v ? "page" : undefined}>
              {i.label}
            </Link>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

function adNumbers(s: { spend: number; clicks: number; visits: number } | null) {
  return { spend: s?.spend ?? null, clicks: s?.clicks ?? null, visits: s?.visits ?? null };
}

function pct(a: number, b: number) {
  return b ? `%${Math.round((a / b) * 100)}` : "—";
}
