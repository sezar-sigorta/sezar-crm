import "server-only";

// Spend and clicks of the Meta ads (Marketing API insights), for the Raporlar page. Read only, nothing is stored:
// the answer is cached for 15 minutes.
// Env: META_SYSTEM_USER_TOKEN (system user with ads_read on the ad account), optional META_AD_ACCOUNT_ID.

const AD_ACCOUNT = () => (process.env.META_AD_ACCOUNT_ID || "1172494592395385").replace(/^act_/, "");
const CACHE_SECONDS = 15 * 60;

export type AdStats = { campaign: string; ad: string; spend: number; impressions: number; clicks: number; visits: number };
export type AdStatsResult = { ok: true; ads: AdStats[] } | { ok: false; error: string };

type Insight = {
  ad_name?: string;
  campaign_name?: string;
  spend?: string;
  impressions?: string;
  inline_link_clicks?: string;
  actions?: { action_type: string; value: string }[];
};
type Page = { data?: Insight[]; paging?: { cursors?: { after?: string }; next?: string }; error?: { message?: string } };

const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(d);

/** One row per ad that was shown in the last `days` days, today included (null = since the account's first ads). */
export async function metaAdStats(days: number | null): Promise<AdStatsResult> {
  const token = process.env.META_SYSTEM_USER_TOKEN;
  if (!token) return { ok: false, error: "META_SYSTEM_USER_TOKEN ayarlı değil" };
  const since = days ? day(new Date(Date.now() - days * 864e5)) : null;
  const params = new URLSearchParams({
    level: "ad",
    fields: "ad_name,campaign_name,spend,impressions,inline_link_clicks,actions",
    limit: "200",
    ...(since ? { time_range: JSON.stringify({ since, until: day(new Date()) }) } : { date_preset: "maximum" }),
  });
  const out: AdStats[] = [];
  try {
    for (let i = 0; i < 10; i++) {
      const res = await fetch(`https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v23.0"}/act_${AD_ACCOUNT()}/insights?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
        next: { revalidate: CACHE_SECONDS },
        signal: AbortSignal.timeout(8000),
      });
      const json = (await res.json()) as Page;
      if (!res.ok) throw new Error(json.error?.message ?? `HTTP ${res.status}`);
      for (const r of json.data ?? []) {
        out.push({
          campaign: r.campaign_name ?? "",
          ad: r.ad_name ?? "",
          spend: Number(r.spend ?? 0),
          impressions: Number(r.impressions ?? 0),
          clicks: Number(r.inline_link_clicks ?? 0),
          visits: Number(r.actions?.find((a) => a.action_type === "landing_page_view")?.value ?? 0),
        });
      }
      const after = json.paging?.next && json.paging.cursors?.after;
      if (!after) break;
      params.set("after", after);
    }
    return { ok: true, ads: out };
  } catch (e) {
    console.error("Meta ad stats failed", e);
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "Bilinmeyen hata" };
  }
}

/** Leads carry the names cut to 150 characters (siteSourceDetail), so both sides are compared that way. */
export function adStatsKey(campaign: string | null, ad: string | null) {
  const n = (s: string | null) => (s ?? "").trim().slice(0, 150).trim();
  return `${n(campaign)}|${n(ad)}`;
}

/** Sums ads that share a name (or, without ad names, a campaign). */
export function groupAdStats(ads: AdStats[], by: "ad" | "campaign") {
  const map = new Map<string, AdStats>();
  for (const a of ads) {
    const k = by === "ad" ? adStatsKey(a.campaign, a.ad) : adStatsKey(a.campaign, null);
    const m = map.get(k);
    if (!m) map.set(k, { ...a });
    else {
      m.spend += a.spend;
      m.impressions += a.impressions;
      m.clicks += a.clicks;
      m.visits += a.visits;
    }
  }
  return map;
}
