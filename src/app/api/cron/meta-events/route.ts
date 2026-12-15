import { NextResponse } from "next/server";
import { flushMetaEvents } from "@/lib/meta-crm";
import { safeEqual } from "@/lib/secrets";

// Daily retry of Meta CRM stage events that could not be sent right away (vercel.json → crons).
// Vercel calls it with "Authorization: Bearer $CRON_SECRET".
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const res = await flushMetaEvents();
  return NextResponse.json({ ok: true, ...res });
}
