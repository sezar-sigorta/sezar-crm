import { NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import { safeEqual, validMetaSignature } from "@/lib/secrets";

// Meta webhook for Instagram direct messages ("messages" field of the Instagram object).
// Setup: developers.facebook.com → the same app as Lead Ads → Webhooks → Instagram → "messages",
// callback URL https://<crm>/api/meta/instagram, verify token = META_VERIFY_TOKEN.
// Separate from /api/meta/webhook on purpose, so nothing done here can touch the lead forms.
//
// TEST STAGE: this only proves that Meta delivers messages from the public. It records that a message arrived and
// what kind it was; no text, no sender and no message id is kept or logged until the privacy texts cover it.

/** Meta's one-time verification handshake. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const token = process.env.META_VERIFY_TOKEN ?? "";
  if (u.searchParams.get("hub.mode") === "subscribe" && token && safeEqual(u.searchParams.get("hub.verify_token") ?? "", token)) {
    return new NextResponse(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return new NextResponse("forbidden", { status: 403 });
}

type Message = { text?: string; attachments?: { type?: string }[]; is_echo?: boolean; is_deleted?: boolean };
type Event = { timestamp?: number; message?: Message };
type Body = { object?: string; entry?: { messaging?: Event[]; standby?: Event[] }[] };

/** What arrived, without anything about who wrote it or what they wrote. */
function describe(e: Event, list: "messaging" | "standby") {
  const m = e.message!;
  return {
    test: true,
    // Our own reply (from the phone or another tool) comes back as an echo.
    direction: m.is_echo ? "giden" : "gelen",
    kind: m.is_deleted ? "silindi" : m.text ? "metin" : (m.attachments?.[0]?.type ?? "diğer"),
    // "standby": another connected app (e.g. ManyChat) owns the conversation and we only listen.
    list,
    sentAt: e.timestamp ? new Date(e.timestamp).toISOString() : null,
  };
}

export async function POST(req: Request) {
  const raw = await req.text();
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret || !validMetaSignature(raw, req.headers.get("x-hub-signature-256"), appSecret)) {
    console.error("instagram webhook: bad signature");
    return new NextResponse("bad signature", { status: 401 });
  }
  let body: Body;
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse("bad json", { status: 400 });
  }
  if (body?.object !== "instagram") return NextResponse.json({ ok: true });

  const rows = (body.entry ?? []).flatMap((entry) =>
    (["messaging", "standby"] as const).flatMap((list) => (entry[list] ?? []).filter((e) => e.message).map((e) => describe(e, list))),
  );
  if (rows.length) {
    const db = await getDb();
    await db.insert(schema.inbox).values(rows.map((payload) => ({ channel: "instagram", status: "processed", payload })));
  }
  return NextResponse.json({ ok: true });
}
