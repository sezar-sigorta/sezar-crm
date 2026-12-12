import "server-only";

// Meta Conversions API: the server-side copy of the site's pixel "Lead" event.
//
// Only for visitors who accepted ad measurement in the site's cookie notice (payload.ck). The event carries
// exactly what the pixel already sends and what the site's cookie policy lists: that a form was sent, the page,
// IP address, browser (user agent) and Meta's own browser ids (_fbp / _fbc). No name, phone, e-mail or answers,
// hashed or not. Meta deduplicates it with the pixel's event by event_id, so a lead counts once; when the pixel
// was blocked (ad blocker, Safari/iOS limits), this one still arrives.
//
// Env: META_PIXEL_ID, META_CAPI_TOKEN (Events Manager → dataset → Settings → Conversions API → Generate access
// token). Optional META_CAPI_TEST_CODE to see events under "Test events" while checking.

type Payload = Record<string, unknown>;
const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function capiConfigured() {
  return !!(process.env.META_PIXEL_ID && process.env.META_CAPI_TOKEN);
}

/** Builds the event, or null when it must not be sent (no consent, unfinished form, missing ids). */
export function capiLeadEvent(d: Payload, now = new Date()) {
  if (d.ck !== true || d.partial) return null;
  if (!["urun", "teklif", "arama"].includes(String(d.type))) return null;
  const eventId = str(d.event_id, 100);
  if (!eventId) return null;
  const userData: Record<string, string> = {};
  const put = (k: string, v: string) => v && (userData[k] = v);
  put("client_ip_address", str(d.ip, 64));
  put("client_user_agent", str(d.ua, 400));
  put("fbp", str(d.fbp, 200));
  put("fbc", str(d.fbc, 600));
  // Meta needs at least the IP + user agent pair (or a browser id) to match a website event.
  if (!(userData.client_ip_address && userData.client_user_agent) && !userData.fbp && !userData.fbc) return null;
  const url = str(d.url) || `https://sezarsigorta.com${str(d.page, 200) || "/"}`;
  return {
    event_name: "Lead",
    event_time: Math.floor(now.getTime() / 1000),
    event_id: eventId,
    action_source: "website",
    event_source_url: url,
    user_data: userData,
    custom_data: { content_category: String(d.type) },
  };
}

export async function sendCapiLead(d: Payload) {
  if (!capiConfigured()) return { ok: false as const, error: "not_configured" };
  const event = capiLeadEvent(d);
  if (!event) return { ok: false as const, error: "skipped" };
  const version = process.env.META_GRAPH_VERSION || "v23.0";
  const body: Record<string, unknown> = { data: [event] };
  if (process.env.META_CAPI_TEST_CODE) body.test_event_code = process.env.META_CAPI_TEST_CODE;
  try {
    const res = await fetch(
      `https://graph.facebook.com/${version}/${process.env.META_PIXEL_ID}/events?access_token=${encodeURIComponent(process.env.META_CAPI_TOKEN!)}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) {
      console.error("Meta CAPI Lead failed", res.status, (await res.text()).slice(0, 300));
      return { ok: false as const, error: `http_${res.status}` };
    }
    return { ok: true as const };
  } catch (e) {
    console.error("Meta CAPI Lead failed", e);
    return { ok: false as const, error: "network" };
  }
}
