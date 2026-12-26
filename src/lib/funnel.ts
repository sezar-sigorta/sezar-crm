import "server-only";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { PARTIAL_NOTE } from "./constants";
import { todayYmd } from "./format";

// Form hunisi: anonymous counts of how far visitors get in the website's forms.
// The counts live in WordPress (sezarsigorta.com, option sz_funnel); we read them from
// POST /wp-json/sezar/v1/funnel (POST so the host's edge cache never answers it) with the same shared key the site uses to send leads here
// (WEBSITE_INTAKE_SECRET = WordPress Ayarlar → Genel → Sezar CRM → CRM anahtarı).

export type FunnelStep = { step: number; label: string; n: number };
export type FunnelRow = { form: string; policy: string; open: number; contact: number; done: number; steps: FunnelStep[] };
export type FunnelDay = { day: string; form: string; open?: number; contact?: number; done?: number };
export type FunnelHour = FunnelDay & { hour: number };
export type FunnelData = {
  days: number;
  from: string;
  to: string;
  /** Site time when the counts were read, "YYYY-MM-DD HH:MM" (Istanbul). */
  now?: string;
  forms: Record<string, string>;
  rows: FunnelRow[];
  daily: FunnelDay[];
  /** Counted since 12 Dec 2026; older days have no hourly rows. */
  hourly?: FunnelHour[];
};

export type FunnelResult = { ok: true; data: FunnelData } | { ok: false; reason: string };

/** 1 = today only. */
export const FUNNEL_PERIODS = [1, 7, 30, 90] as const;
/** First day with hourly counts. */
export const HOURLY_SINCE = "2026-12-12";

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

/** Forms that ask for the phone before the last step: they count "phone left" separately; the short forms only have "sent". */
export const PHONE_FIRST_FORMS = ["urun", "saglik_lp", "evcil_lp"];

export function contactCount(r: Pick<FunnelRow, "form" | "contact" | "done">) {
  return PHONE_FIRST_FORMS.includes(r.form) ? Math.max(r.contact, r.done) : r.done;
}


export type PartialRequest = {
  id: string;
  contactId: string;
  name: string;
  product: string;
  stage: string;
  createdAt: Date;
  /** What the visitor filled in, as label → value (form answers plus e-mail / birth date / city on the profile). */
  filled: [string, string][];
};

/**
 * Website requests that are still marked half-way (the note goes away when the same person later sends the full form),
 * created since the start of the period (Istanbul days).
 */
export async function partialRequests(days: number, limit = 100): Promise<PartialRequest[]> {
  const { requests, contacts } = schema;
  const since = new Date(`${todayYmd(new Date(Date.now() - (days - 1) * 864e5))}T00:00:00+03:00`);
  const db = await getDb();
  const rows = await db
    .select({
      id: requests.id,
      contactId: requests.contactId,
      product: requests.product,
      stage: requests.stage,
      answers: requests.answers,
      createdAt: requests.createdAt,
      name: contacts.fullName,
      email: contacts.email,
      birthDate: contacts.birthDate,
      city: contacts.city,
    })
    .from(requests)
    .innerJoin(contacts, eq(contacts.id, requests.contactId))
    .where(and(eq(requests.source, "website"), gte(requests.createdAt, since), sql`${requests.answers}->>'Durum' like ${PARTIAL_NOTE + "%"}`))
    .orderBy(desc(requests.createdAt))
    .limit(limit);
  return rows.map((r) => {
    const filled = Object.entries(r.answers ?? {}).filter(([k, v]) => k !== "Durum" && String(v).trim());
    if (r.email) filled.push(["E-posta", r.email]);
    if (r.birthDate) filled.push(["Doğum tarihi", r.birthDate.split("-").reverse().join(".")]);
    if (r.city && !filled.some(([k]) => k === "Adres")) filled.push(["Şehir", r.city]);
    return { id: r.id, contactId: r.contactId, name: r.name, product: r.product, stage: r.stage, createdAt: r.createdAt, filled };
  });
}

