import "server-only";

import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";
import { after } from "next/server";
import { getDb, schema } from "@/db";
import { STAGE_PATH, type StageCode } from "./constants";
import type { Tx } from "./policies";

// Meta Conversions API for CRM ("Conversion Leads"): tells Meta how far each Meta lead (Instant Form) got in the
// pipeline, so ads can be optimised for leads that turn into sales rather than for form fills.
// Spec: developers.facebook.com/documentation/ads-commerce/conversions-api/conversion-leads-integration/payload-specification
//
// - Every Meta lead id gets one event per stage on the path Yeni Lead → Ulaşıldı → Teklif Verildi → Satış,
//   always in that order: a lead moved straight to "Satış" also gets the stages it skipped. "Red" sends nothing.
// - Events carry only the lead id and the stage (no name, phone or answers).
// - They are written to the meta_events outbox in the same transaction as the stage change, sent right after,
//   and retried once a day by /api/cron/meta-events. Meta accepts event_time up to 7 days old; older ones expire.
//
// Env: META_CRM_DATASET_ID (Events Manager → Connect data sources → CRM: the dataset it uses; required, so nothing is
// sent before the CRM integration is set up there), META_CRM_TOKEN (falls back to META_CAPI_TOKEN),
// optional META_CRM_TEST_CODE for "Test events". Until it is set, events wait in the outbox (and expire after 7 days).

const { requests, metaEvents } = schema;

export const META_STAGE_EVENTS: Record<string, string> = {
  new: "Yeni lead",
  contacted: "Ulaşıldı",
  quoted: "Teklif verildi",
  won: "Satış oldu",
};
const LEAD_EVENT_SOURCE = "Sezar CRM";
const MAX_AGE_MS = 7 * 864e5 - 10 * 60e3; // a little inside Meta's 7-day window
const BATCH = 50;

export function metaCrmConfigured() {
  return !!(process.env.META_CRM_DATASET_ID && (process.env.META_CRM_TOKEN || process.env.META_CAPI_TOKEN));
}

/** "meta:123…" (requests.externalId) → "123…"; anything that is not a Meta lead id → null. */
export function metaLeadIdOf(externalId: string | null | undefined) {
  const m = /^meta:(\d{10,20})$/.exec(externalId ?? "");
  return m ? m[1] : null;
}

/** The path stages up to and including `stage` (none for "lost" or unknown stages). */
export function stagesUpTo(stage: string): StageCode[] {
  const i = STAGE_PATH.indexOf(stage as StageCode);
  return i < 0 ? [] : STAGE_PATH.slice(0, i + 1);
}

/**
 * Queues the events a request owes Meta now that it is at `stage`: every path stage up to it, for each of its
 * Meta lead ids. Already queued ones are kept as they are, so moving back and forth sends nothing twice.
 */
export async function queueMetaStageEvents(
  tx: Tx,
  r: { id: string; metaLeadIds: string[] | null; createdAt?: Date },
  stage: string,
  at: Date,
  leadIds: string[] = r.metaLeadIds ?? [],
  notBefore: Date | undefined = r.createdAt ? new Date(r.createdAt.getTime() + 1000) : undefined,
) {
  const stages = stagesUpTo(stage);
  if (!stages.length || !leadIds.length) return 0;
  // Skipped stages are stamped a second apart, ending at `at`, so Meta sees them in order;
  // never before `notBefore` (Meta drops events older than the lead itself).
  const time = (i: number) => new Date(Math.max(at.getTime() - (stages.length - 1 - i) * 1000, notBefore?.getTime() ?? 0));
  const rows = leadIds.flatMap((leadId) =>
    stages.map((s, i) => ({ requestId: r.id, leadId, stage: s, eventName: META_STAGE_EVENTS[s], eventTime: time(i) })),
  );
  const out = await tx.insert(metaEvents).values(rows).onConflictDoNothing().returning({ id: metaEvents.id });
  return out.length;
}

type Row = typeof metaEvents.$inferSelect;

/** One event in Meta's Conversion Leads format. lead_id goes out as a JSON number, as in Meta's example. */
function eventJson(e: Row) {
  return JSON.stringify({
    event_name: e.eventName,
    event_time: Math.floor(e.eventTime.getTime() / 1000),
    action_source: "system_generated",
    user_data: { lead_id: "__LEAD__" },
    custom_data: { lead_event_source: LEAD_EVENT_SOURCE, event_source: "crm" },
  }).replace('"__LEAD__"', e.leadId); // digits only (metaLeadIdOf), and too long for a JS number
}

async function post(events: Row[]) {
  const dataset = process.env.META_CRM_DATASET_ID;
  const token = process.env.META_CRM_TOKEN || process.env.META_CAPI_TOKEN;
  const version = process.env.META_GRAPH_VERSION || "v23.0";
  const test = process.env.META_CRM_TEST_CODE;
  const body = `{"data":[${events.map(eventJson).join(",")}]${test ? `,"test_event_code":${JSON.stringify(test)}` : ""}}`;
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${dataset}/events?access_token=${encodeURIComponent(token!)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return null;
    return `http_${res.status}: ${(await res.text()).slice(0, 300)}`;
  } catch (e) {
    return `network: ${String(e).slice(0, 200)}`;
  }
}

/**
 * Sends pending events (oldest first). A failed batch is retried one event at a time, so one bad lead id
 * does not hold back the others. Returns counts for the cron log / integrations page.
 */
export async function flushMetaEvents(limit = 500) {
  const result = { sent: 0, failed: 0, expired: 0, skipped: false };
  if (!metaCrmConfigured()) return { ...result, skipped: true };
  const db = await getDb();
  const now = new Date();
  const expired = await db
    .update(metaEvents)
    .set({ status: "expired" })
    .where(and(inArray(metaEvents.status, ["pending", "failed"]), lt(metaEvents.eventTime, new Date(now.getTime() - MAX_AGE_MS))))
    .returning({ id: metaEvents.id });
  result.expired = expired.length;

  const rows = await db
    .select()
    .from(metaEvents)
    .where(and(inArray(metaEvents.status, ["pending", "failed"]), lt(metaEvents.attempts, 10)))
    .orderBy(asc(metaEvents.eventTime), asc(metaEvents.createdAt))
    .limit(limit);

  const mark = async (ids: string[], error: string | null) => {
    if (!ids.length) return;
    await db
      .update(metaEvents)
      .set(
        error
          ? { status: "failed", error, attempts: sql`${metaEvents.attempts} + 1` }
          : { status: "sent", error: null, sentAt: new Date(), attempts: sql`${metaEvents.attempts} + 1` },
      )
      .where(inArray(metaEvents.id, ids));
  };

  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    const err = await post(batch);
    if (!err) {
      await mark(batch.map((e) => e.id), null);
      result.sent += batch.length;
      continue;
    }
    if (batch.length === 1 || err.startsWith("network")) {
      await mark(batch.map((e) => e.id), err);
      result.failed += batch.length;
      if (err.startsWith("network")) break; // Meta unreachable: leave the rest for the next run
      continue;
    }
    for (const e of batch) {
      const one = await post([e]);
      await mark([e.id], one);
      if (one) result.failed++;
      else result.sent++;
    }
  }
  if (result.failed) console.error("Meta CRM events failed", result);
  return result;
}

/** Sends queued events once the current request has answered (server actions, webhook). */
export function flushMetaEventsSoon() {
  if (!metaCrmConfigured()) return;
  after(() => flushMetaEvents().then(() => undefined, (e) => console.error("Meta CRM flush failed", e)));
}

/** Counts per status and the latest error, for the Entegrasyonlar page. */
export async function metaEventStats() {
  const db = await getDb();
  const rows = await db.select({ status: metaEvents.status, n: sql<number>`count(*)`.mapWith(Number) }).from(metaEvents).groupBy(metaEvents.status);
  const [last] = await db
    .select({ error: metaEvents.error, at: metaEvents.createdAt })
    .from(metaEvents)
    .where(eq(metaEvents.status, "failed"))
    .orderBy(sql`${metaEvents.createdAt} desc`)
    .limit(1);
  const [lastSent] = await db
    .select({ at: metaEvents.sentAt })
    .from(metaEvents)
    .where(eq(metaEvents.status, "sent"))
    .orderBy(sql`${metaEvents.sentAt} desc`)
    .limit(1);
  const n = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
  return { pending: n("pending"), sent: n("sent"), failed: n("failed"), expired: n("expired"), lastError: last?.error ?? null, lastSentAt: lastSent?.at ?? null };
}
