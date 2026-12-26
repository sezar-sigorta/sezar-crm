import "server-only";

// Spend and clicks of the Meta ads (Marketing API insights), for the Reklamlar page. Read only, nothing is stored:
// the answer is cached for 15 minutes.
// Env: META_SYSTEM_USER_TOKEN (system user with ads_read on the ad account), optional META_AD_ACCOUNT_ID.

const AD_ACCOUNT = () => (process.env.META_AD_ACCOUNT_ID || "1172494592395385").replace(/^act_/, "");
const CACHE_SECONDS = 15 * 60;

/** Instagram accounts of the ad account. The CRM's token can only read the name of the first one, so they are listed here. */
const INSTAGRAM: Record<string, string> = {
  "17841427774710820": "sezarsigorta",
  "17841434034253416": "saglik.sigortacim",
  "17841412502496192": "sigortaciulvi",
};

export type AdStats = {
  campaign: string;
  ad: string;
  spend: number;
  impressions: number;
  clicks: number;
  visits: number;
  /** Instagram accounts the ad runs from, and its post. */
  instagram: string[];
  post: string | null;
  active: boolean;
};
export type AdStatsResult = { ok: true; ads: AdStats[] } | { ok: false; error: string };

type Insight = {
  ad_id?: string;
  ad_name?: string;
  campaign_name?: string;
  spend?: string;
  impressions?: string;
  inline_link_clicks?: string;
  actions?: { action_type: string; value: string }[];
};
type Ad = {
  id: string;
  name?: string;
  effective_status?: string;
  campaign?: { name?: string };
  adset?: { end_time?: string };
  creative?: { instagram_user_id?: string; instagram_permalink_url?: string };
};
type Page<T> = { data?: T[]; paging?: { cursors?: { after?: string }; next?: string }; error?: { message?: string } };

const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(d);

async function read<T>(path: string, params: Record<string, string>, token: string): Promise<T[]> {
  const q = new URLSearchParams({ ...params, limit: "200" });
  const out: T[] = [];
  for (let i = 0; i < 10; i++) {
    const res = await fetch(`https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v23.0"}/${path}?${q}`, {
      headers: { Authorization: `Bearer ${token}` },
      next: { revalidate: CACHE_SECONDS },
      signal: AbortSignal.timeout(8000),
    });
    const json = (await res.json()) as Page<T>;
    if (!res.ok) throw new Error(json.error?.message ?? `HTTP ${res.status}`);
    out.push(...(json.data ?? []));
    const after = json.paging?.next && json.paging.cursors?.after;
    if (!after) break;
    q.set("after", after);
  }
  return out;
}

/** One row per ad that was shown in the last `days` days, today included (null = since the account's first ads), plus ads running now. */
export async function metaAdStats(days: number | null): Promise<AdStatsResult> {
  const token = process.env.META_SYSTEM_USER_TOKEN;
  if (!token) return { ok: false, error: "META_SYSTEM_USER_TOKEN ayarlı değil" };
  const since = days ? day(new Date(Date.now() - days * 864e5)) : null;
  const account = `act_${AD_ACCOUNT()}`;
  try {
    const [insights, ads] = await Promise.all([
      read<Insight>(
        `${account}/insights`,
        {
          level: "ad",
          fields: "ad_id,ad_name,campaign_name,spend,impressions,inline_link_clicks,actions",
          ...(since ? { time_range: JSON.stringify({ since, until: day(new Date()) }) } : { date_preset: "maximum" }),
        },
        token,
      ),
      // Account and status are extras: without them the numbers still show.
      read<Ad>(`${account}/ads`, { fields: "id,name,effective_status,campaign{name},adset{end_time},creative{instagram_user_id,instagram_permalink_url}" }, token).catch((e) => {
        console.error("Meta ad list failed", e);
        return [] as Ad[];
      }),
    ]);
    const extra = (ad: Ad | undefined) => {
      const ig = ad?.creative?.instagram_user_id;
      return {
        instagram: ig ? [INSTAGRAM[ig] ?? `hesap ${ig}`] : [],
        post: ad?.creative?.instagram_permalink_url ?? null,
        // Meta keeps "ACTIVE" after the end date.
        active: ad?.effective_status === "ACTIVE" && !(ad.adset?.end_time && new Date(ad.adset.end_time.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")) < new Date()),
      };
    };
    const byId = new Map(ads.map((x) => [x.id, x]));
    const shown = new Set(insights.map((r) => r.ad_id));
    return {
      ok: true,
      ads: [
        ...insights.map((r) => ({
          campaign: r.campaign_name ?? "",
          ad: r.ad_name ?? "",
          spend: Number(r.spend ?? 0),
          impressions: Number(r.impressions ?? 0),
          clicks: Number(r.inline_link_clicks ?? 0),
          visits: Number(r.actions?.find((x) => x.action_type === "landing_page_view")?.value ?? 0),
          ...extra(byId.get(r.ad_id ?? "")),
        })),
        ...ads
          .map((x) => ({ campaign: x.campaign?.name ?? "", ad: x.name ?? "", spend: 0, impressions: 0, clicks: 0, visits: 0, ...extra(x), id: x.id }))
          .filter((x) => x.active && !shown.has(x.id)),
      ],
    };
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

/** Sums ads that share a name inside one campaign: a lead cannot tell them apart. */
export function groupAdStats(ads: AdStats[]) {
  const map = new Map<string, AdStats>();
  for (const a of ads) {
    const k = adStatsKey(a.campaign, a.ad);
    const m = map.get(k);
    if (!m) map.set(k, { ...a });
    else {
      m.spend += a.spend;
      m.impressions += a.impressions;
      m.clicks += a.clicks;
      m.visits += a.visits;
      m.instagram = [...new Set([...m.instagram, ...a.instagram])];
      m.active ||= a.active;
    }
  }
  return map;
}
