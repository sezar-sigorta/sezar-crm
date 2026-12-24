import { eq } from "drizzle-orm";
import { NextResponse, after } from "next/server";
import { getDb, schema } from "@/db";
import { sendCapiLead } from "@/lib/capi";
import { ingestLead } from "@/lib/ingest";
import { flushMetaEventsSoon } from "@/lib/meta-crm";
import { recordOnlinePolicy } from "@/lib/online-policy";
import { safeEqual } from "@/lib/secrets";
import { notifyFailureSoon, notifyLeadSoon, notifyPolicySoon } from "@/lib/slack";
import { websitePayloadToLeads } from "@/lib/website";

// Called by the WordPress theme on sezarsigorta.com for every quote / call-back form.
// Auth: header "x-sezar-secret" must equal WEBSITE_INTAKE_SECRET.

export async function POST(req: Request) {
  const secret = process.env.WEBSITE_INTAKE_SECRET;
  const given = req.headers.get("x-sezar-secret") ?? "";
  if (!secret || !safeEqual(given, secret)) return NextResponse.json({ ok: false }, { status: 401 });

  const raw = await req.text();
  if (raw.length > 20000) return NextResponse.json({ ok: false, error: "too_large" }, { status: 413 });
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(raw);
    if (!payload || typeof payload !== "object") throw new Error();
  } catch {
    return NextResponse.json({ ok: false, error: "bad_json" }, { status: 400 });
  }

  // IP and user agent are only needed for the Meta event below; they are not kept in the inbox copy.
  const meta = { ip: payload.ip, ua: payload.ua };
  delete payload.ip;
  delete payload.ua;

  const db = await getDb();
  const [row] = await db.insert(schema.inbox).values({ channel: "website", payload }).returning({ id: schema.inbox.id });

  try {
    // A policy bought online (AXA pages): closes the request as won and records the policy.
    if (payload.type === "police") {
      const r = await recordOnlinePolicy(payload);
      await db
        .update(schema.inbox)
        .set(r.ok ? { status: "processed", requestId: r.requestId } : { status: "failed", error: r.error })
        .where(eq(schema.inbox.id, row.id));
      if (r.ok) notifyPolicySoon(payload, r);
      else notifyFailureSoon("website", r.error, whoIn(payload));
      flushMetaEventsSoon(); // a Meta lead that bought online: "Satış oldu" (lib/meta-crm.ts)
      return NextResponse.json(r, { status: r.ok ? 200 : 422 });
    }

    // The product form can ask for a package: one request per product, same person.
    const items = [];
    for (const lead of websitePayloadToLeads(payload)) items.push({ lead, result: await ingestLead(lead) });
    const results = items.map((i) => i.result);
    const ok = results.filter((r) => r.ok);
    const failed = results.find((r) => !r.ok);
    await db
      .update(schema.inbox)
      .set(
        ok.length
          ? { status: "processed", requestId: ok[0].ok ? ok[0].requestId : null }
          : { status: "failed", error: failed && !failed.ok ? failed.error : "unknown" },
      )
      .where(eq(schema.inbox.id, row.id));
    if (ok.length) notifyLeadSoon(items);
    else notifyFailureSoon("website", failed && !failed.ok ? failed.error : "unknown", items[0]?.lead);
    // Server-side copy of the pixel's Lead event (only with the visitor's ad-measurement consent; see lib/capi.ts).
    if (ok.length) after(() => sendCapiLead({ ...payload, ...meta }));
    const result = ok.length ? { ...ok[0], requests: ok.length } : failed;
    return NextResponse.json(result, { status: ok.length ? 200 : 422 });
  } catch (e) {
    await db
      .update(schema.inbox)
      .set({ status: "failed", error: String(e).slice(0, 500) })
      .where(eq(schema.inbox.id, row.id));
    console.error("website intake failed", e);
    notifyFailureSoon("website", "unexpected", whoIn(payload));
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

/** Name and phone as typed, for the "could not be saved" notification. */
function whoIn(payload: Record<string, unknown>) {
  const c = (payload.c && typeof payload.c === "object" ? payload.c : payload) as Record<string, unknown>;
  return { fullName: String(c.ad ?? "").slice(0, 120), phone: String(c.tel ?? "").slice(0, 40) };
}
