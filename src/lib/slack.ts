import "server-only";

import { after } from "next/server";
import { adLabel, isPartial, productLabel, sourceLabel } from "./constants";
import { fmtYmd } from "./format";
import type { IncomingLead, IngestResult } from "./ingest";
import type { OnlinePolicyResult } from "./online-policy";
import { formatPhone, normalizePhone } from "./phone";

// Slack notifications (Incoming Webhook of one private channel): a new lead from the site or Meta, a policy bought
// online, and a form that could not be saved.
//
// - Messages carry everything the person wrote in the form. Identity numbers are the exception: like the WordPress
//   form e-mails they show the last 3 digits only, unless SLACK_SHOW_FULL_TC=1.
// - Sent after the lead is stored and the request answered. If Slack is down the message is lost, never the lead.
// - Nothing is sent for work done by hand in the CRM (manual lead, "Yeniden dene", "Meta'dan çek").
//
// Env: SLACK_WEBHOOK_URL (secret: whoever has it can post to the channel). Empty = off.
//      SLACK_MENTION_IDS (Slack member ids, comma separated): people tagged on every lead message. Empty = nobody.

type Payload = Record<string, unknown>;
type Line = [label: string, value: string | null | undefined];
type Message = { title: string; lines: Line[]; answers?: Line[]; contactId?: string; mention?: boolean };

const FAILURES: Record<string, string> = {
  invalid_phone: "Telefon numarası geçersiz",
  invalid_name: "Ad soyad geçersiz",
  invalid_policy: "Poliçe bilgisi eksik ya da tanınmıyor",
};

export function slackConfigured() {
  return !!process.env.SLACK_WEBHOOK_URL;
}

/** Slack's three control characters; without this a form could write links or @channel into the message. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const str = (v: unknown, max = 500) => (v == null ? "" : String(v)).trim().slice(0, max);

const lastThree = (v: string) => {
  const d = v.replace(/\D/g, "");
  return `${"*".repeat(Math.max(0, d.length - 3))}${d.slice(-3)} (tamamı CRM'de)`;
};

function answerLine([k, v]: [string, string]): Line {
  if (process.env.SLACK_SHOW_FULL_TC === "1") return [k, v];
  // "TC kimlik no", "TC / Vergi no", "TC kimlik no – Eşim"; and identity numbers typed into any other answer.
  if (/^T\.?C\.?[\s/]/i.test(k) && /\d/.test(v)) return [k, lastThree(v)];
  return [k, v.replace(/(?<!\d)[1-9]\d{10}(?!\d)/g, lastThree)];
}

function crmUrl(contactId?: string) {
  const base = (process.env.PUBLIC_URL || "https://crm.sezarsigorta.com").replace(/\/$/, "");
  return contactId ? `${base}/kisiler/${contactId}` : `${base}/entegrasyonlar`;
}

/** Tappable on a phone when it is a valid number. */
function phoneText(raw: string) {
  const p = normalizePhone(raw);
  return p ? `<tel:+90${p}|${formatPhone(p)}>` : esc(raw);
}

/** "<@U…> <@U…>": Slack notifies these people. Anything that is not a member id is skipped, so a typo cannot tag a whole channel. */
function mentions() {
  const ids = (process.env.SLACK_MENTION_IDS ?? "").split(/[\s,]+/).filter((id) => /^[UW][A-Z0-9]{6,}$/.test(id));
  return [...new Set(ids)].map((id) => `<@${id}>`).join(" ");
}

function toBody(m: Message) {
  const render = (lines: Line[]) =>
    lines.filter(([, v]) => v).map(([k, v]) => `*${esc(k)}:* ${k === "Telefon" ? phoneText(v!) : esc(v!)}`);
  // One Slack section holds 3000 characters: long forms are split over several.
  const sections: string[] = [];
  for (const group of [render(m.lines), render(m.answers ?? [])]) {
    let cur = "";
    for (const l of group) {
      const line = l.slice(0, 2900);
      if (cur && cur.length + line.length > 2900) {
        sections.push(cur);
        cur = "";
      }
      cur += (cur ? "\n" : "") + line;
    }
    if (cur) sections.push(cur);
  }
  const text = (t: string) => ({ type: "section", text: { type: "mrkdwn", text: t } });
  const name = m.lines.find(([k]) => k === "Ad soyad")?.[1];
  const tagged = m.mention ? mentions() : "";
  return {
    // Shown in the phone's push notification.
    text: esc([m.title, name].filter(Boolean).join(" · ")),
    unfurl_links: false,
    blocks: [
      { type: "header", text: { type: "plain_text", text: m.title.slice(0, 150), emoji: true } },
      ...(tagged ? [text(tagged)] : []),
      ...sections.slice(0, 45).map(text),
      text(`<${crmUrl(m.contactId)}|CRM'de aç →>`),
    ],
  };
}

/** Returns null when sent, otherwise a short error without any personal data. */
async function post(m: Message): Promise<string | null> {
  const url = process.env.SLACK_WEBHOOK_URL;
  if (!url) return "SLACK_WEBHOOK_URL ayarlı değil";
  const body = JSON.stringify(toBody(m));
  let error = "";
  for (let i = 0; i < 2; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1500));
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) return null;
      error = `http_${res.status}: ${(await res.text()).slice(0, 100)}`;
      if (res.status !== 429 && res.status < 500) break; // a wrong address or message will not get better
    } catch (e) {
      // Only the kind of error: its text could contain the secret address.
      error = e instanceof Error ? e.name : "network";
    }
  }
  return error;
}

function sendSoon(build: () => Message) {
  if (!slackConfigured()) return;
  after(async () => {
    try {
      const error = await post(build());
      if (error) console.error("Slack notification failed", error);
    } catch (e) {
      console.error("Slack notification failed", e instanceof Error ? e.name : "error");
    }
  });
}

/**
 * One message per submitted form: a package (Kasko + Trafik…) is one message with all its products.
 * Forms the CRM already had (Meta repeats its webhooks) are left out.
 */
export function notifyLeadSoon(items: { lead: IncomingLead; result: IngestResult }[]) {
  const fresh = items.flatMap(({ lead, result }) => (result.ok && result.created !== "duplicate" ? [{ lead, result }] : []));
  if (!fresh.length) return;
  sendSoon(() => {
    const { lead, result } = fresh[0];
    const products = [...new Set(fresh.map((f) => productLabel(f.lead.product)))].join(" + ");
    const d = lead.sourceDetail ?? {};
    const partial = isPartial(lead.answers);
    const again = fresh.every((f) => f.result.created === "merged");
    const title = partial ? "🟡 Yarım kalan form" : again ? "🔁 Formu tamamladı ya da yeniden doldurdu" : "🟢 Yeni lead";
    return {
      title: `${title} · ${products}`,
      mention: true,
      contactId: result.contactId,
      lines: [
        ["Ad soyad", lead.fullName],
        ["Telefon", lead.phone],
        ["E-posta", lead.email],
        ["Şirket", lead.companyName],
        ["Unvan", lead.contactTitle],
        ["Doğum tarihi", lead.birthDate ? fmtYmd(lead.birthDate) : null],
        ["Şehir", lead.city],
        ["Aranmak istediği zaman", lead.preferredCallTime],
        ["Kaynak", [sourceLabel(lead.source), d.platform].filter(Boolean).join(" · ")],
        ["Form", d.form],
        ["Kampanya", d.campaign],
        ["Reklam seti", d.adset],
        ["Reklam", adLabel(d.ad)],
        ["Sayfa", d.page],
        ["Kampanya mesajı izni", lead.marketingConsent ? "Var" : "Yok"],
      ],
      // "Form" is already above.
      answers: Object.entries(lead.answers ?? {}).filter(([k]) => k !== "Form").map(answerLine),
    };
  });
}

/** A policy bought and paid on the site. */
export function notifyPolicySoon(payload: Payload, result: OnlinePolicyResult) {
  if (!result.ok || result.created === "duplicate") return;
  sendSoon(() => {
    const c = (payload.c && typeof payload.c === "object" ? payload.c : {}) as Payload;
    const premium = Number(payload.prim);
    const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? fmtYmd(str(v)) : null);
    return {
      title: "🎉 Online poliçe satıldı",
      contactId: result.contactId,
      lines: [
        ["Ad soyad", str(c.ad)],
        ["Telefon", str(c.tel)],
        ["Ürün", str(payload.urun) || str(payload.form)],
        ["Sigorta şirketi", str(payload.sigortaci)],
        ["Poliçe no", str(payload.policeNo)],
        ["Prim", premium > 0 ? new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(premium) : null],
        ["Başlangıç", day(payload.baslangic)],
        ["Bitiş", day(payload.bitis)],
        ["Konu", str(payload.konu)],
      ],
    };
  });
}

/** A form that arrived but is not in the pipeline: someone has to look at it. */
export function notifyFailureSoon(channel: "website" | "meta", error: string, who?: { fullName?: string; phone?: string }) {
  sendSoon(() => ({
    title: "🔴 Form CRM'e işlenemedi",
    lines: [
      ["Ad soyad", who?.fullName],
      ["Telefon", who?.phone],
      ["Kanal", sourceLabel(channel)],
      ["Sebep", FAILURES[error] ?? "Beklenmeyen hata (ayrıntısı Entegrasyonlar sayfasında)"],
    ],
  }));
}

/** "Deneme mesajı gönder" on the Entegrasyonlar page. */
export function sendSlackTest(by: string) {
  return post({ title: "✅ Sezar CRM bağlantısı çalışıyor", mention: true, lines: [["Deneyen", by], ["Not", "Yeni lead'ler bu kanala düşecek."]] });
}
