import "server-only";

// Form hunisi: anonymous counts of how far visitors get in the website's forms.
// The counts live in WordPress (sezarsigorta.com, option sz_funnel); we read them from
// POST /wp-json/sezar/v1/funnel (POST so the host's edge cache never answers it) with the same shared key the site uses to send leads here
// (WEBSITE_INTAKE_SECRET = WordPress Ayarlar → Genel → Sezar CRM → CRM anahtarı).

export type FunnelStep = { step: number; label: string; n: number };
export type FunnelRow = { form: string; policy: string; open: number; contact: number; done: number; steps: FunnelStep[] };
export type FunnelDay = { day: string; form: string; open?: number; contact?: number; done?: number };
export type FunnelData = { days: number; from: string; to: string; forms: Record<string, string>; rows: FunnelRow[]; daily: FunnelDay[] };

export type FunnelResult = { ok: true; data: FunnelData } | { ok: false; reason: string };

export const FUNNEL_PERIODS = [7, 30, 90] as const;

export async function fetchFunnel(days: number): Promise<FunnelResult> {
  const secret = process.env.WEBSITE_INTAKE_SECRET;
  if (!secret) return { ok: false, reason: "WEBSITE_INTAKE_SECRET tanımlı değil." };
  const base = (process.env.WEBSITE_URL || "https://sezarsigorta.com").replace(/\/+$/, "");
  try {
    const res = await fetch(`${base}/wp-json/sezar/v1/funnel`, {
      method: "POST",
      headers: { "x-sezar-secret": secret, accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ gun: days }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, reason: "Web sitesi anahtarı kabul etmedi. WordPress'teki CRM anahtarı ile WEBSITE_INTAKE_SECRET aynı olmalı." };
    }
    if (res.status === 404) return { ok: false, reason: "Web sitesinde form hunisi uç noktası bulunamadı (tema güncel değil)." };
    if (!res.ok) return { ok: false, reason: `Web sitesi ${res.status} yanıtı verdi.` };
    const data = (await res.json()) as FunnelData;
    if (!data || !Array.isArray(data.rows) || !Array.isArray(data.daily)) return { ok: false, reason: "Web sitesinden beklenmeyen yanıt geldi." };
    return { ok: true, data };
  } catch (e) {
    return { ok: false, reason: e instanceof Error && e.name === "TimeoutError" ? "Web sitesi 10 saniyede yanıt vermedi." : "Web sitesine ulaşılamadı." };
  }
}

/** The product quote form counts "phone left" separately; the short forms only have "sent". */
export function contactCount(r: Pick<FunnelRow, "form" | "contact" | "done">) {
  return r.form === "urun" ? Math.max(r.contact, r.done) : r.done;
}
