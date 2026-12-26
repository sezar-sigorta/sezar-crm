import labels from "./site-quiz-labels.json";
import { type ProductCode, guessProduct } from "./constants";
import type { IncomingLead } from "./ingest";

// Maps the payload sezarsigorta.com sends (see the site's build_theme.py → window.szSend)
// into an IncomingLead.
//   Quiz:       { type: 'teklif', a: { who, age, car, … }, c: { ad, tel, k, p, w }, seg, page, lang }
//   Call-back:  { type: 'arama', seg, ad, tel, konu, <other form fields>, page, lang }

const QUIZ = labels as Record<string, { q: string; o: Record<string, string> }>;
const QUIZ_WHEN = ["Hemen", "Öğleden sonra", "Akşam", "Yarın"];
// Technical fields the site sends (ad source, Meta browser ids, consent, ids): never shown as form answers.
const SKIP = new Set(["type", "a", "c", "seg", "page", "lang", "ad", "tel", "kvkk", "promo", "k", "p", "w", "konu",
  "src", "ck", "fbp", "fbc", "url", "ip", "ua", "event_id", "lk", "partial", "cevaplar"]);

const FIELD_LABELS: Record<string, string> = { not: "Not", note: "Not", mesaj: "Mesaj", email: "E-posta", eposta: "E-posta", gun: "Gün", saat: "Saat", slot: "Saat aralığı" };

type Payload = Record<string, unknown>;
const str = (v: unknown) => (v == null ? "" : Array.isArray(v) ? v.map(String).join(", ") : String(v)).trim();
const yes = (v: unknown) => v === true || v === "on" || v === "1" || v === "true" || v === "evet";

/**
 * Where the visitor came from (site → window.szSrc): utm_* parameters of the ad link, the referring site and
 * the landing page. Mapped onto the same keys Meta Lead Ads use (campaign / adset / ad) so the reports group
 * site leads by campaign too. Meta ad links should carry:
 *   utm_source=meta&utm_medium=paid&utm_campaign={{campaign.name}}&utm_term={{adset.name}}&utm_content={{ad.name}}
 */
export function siteSourceDetail(d: Payload, page: string, form: string): Record<string, string> {
  const src = (d.src && typeof d.src === "object" ? d.src : {}) as Payload;
  const out: Record<string, string> = { page: page || "/", form };
  const put = (k: string, v: unknown) => {
    const x = str(v).slice(0, 150);
    if (x) out[k] = x;
  };
  put("campaign", src.utm_campaign);
  put("adset", src.utm_term);
  put("ad", src.utm_content);
  put("utm_source", src.utm_source);
  put("utm_medium", src.utm_medium);
  put("referrer", src.ref);
  put("landing", src.land);
  // Meta adds fbclid to every link opened from its apps, ads or not, so this only says "from Facebook / Instagram".
  if (str(src.fbclid)) out.click = "Meta bağlantısı (fbclid)";
  else if (str(src.gclid)) out.click = "Google reklamı (gclid)";
  return out;
}

// Product quote form ("Ürün teklif formu", type 'urun'):
//   { type: 'urun', form, pol, pk: [product ids], urun, mode, seg, c: { ad, tel, k, p },
//     email, dogum, sehir, adres, answers: { <question label>: value }, page, lang }
// Its product ids → CRM products. 'uzman' = "let an expert call me", no product chosen.
export const SITE_PRODUCTS: Record<string, ProductCode> = {
  trafik: "trafik", kasko: "kasko", imm: "imm", dask: "dask", konut: "konut",
  tss: "tamamlayici_saglik", ozs: "ozel_saglik", hayat: "hayat", ferdi: "ferdi_kaza", seyahat: "seyahat_saglik",
  evcil: "evcil_hayvan", isyeri: "isyeri", tpl: "ucuncu_sahis", ims: "isveren_mali", siber: "siber_risk",
  mesleki: "mesleki_sorumluluk", gsaglik: "grup_saglik", dno: "yonetici_sorumluluk", filo: "filo", nakliyat: "nakliyat",
};
const BUSINESS: ProductCode[] = ["isyeri", "ucuncu_sahis", "isveren_mali", "siber_risk", "mesleki_sorumluluk", "grup_saglik", "yonetici_sorumluluk", "filo", "nakliyat"];

/** One lead per product: the product form can ask for a package (e.g. Kasko + Trafik). */
export function websitePayloadToLeads(d: Payload): IncomingLead[] {
  if (d.type !== "urun") return [websitePayloadToLead(d)];
  const c = (d.c && typeof d.c === "object" ? d.c : {}) as Payload;
  const ids = (Array.isArray(d.pk) && d.pk.length ? d.pk : [d.pol]).map(String);
  const products = [...new Set(ids.map((id) => SITE_PRODUCTS[id] ?? guessProduct(id)))];
  if (!products.length) products.push("genel");

  const answers: Record<string, string> = {};
  if (str(d.urun) && products.length > 1) answers["Paket"] = str(d.urun);
  if (d.pol === "uzman") answers["Talep"] = "Uzman arasın (ürün seçilmedi)";
  const given = (d.answers && typeof d.answers === "object" ? d.answers : {}) as Payload;
  for (const [k, v] of Object.entries(given)) if (str(v)) answers[k.slice(0, 100)] = str(v).slice(0, 500);
  if (str(d.adres)) answers["Adres"] = [str(d.adres), str(d.sehir)].filter(Boolean).join(", ").slice(0, 500);
  if (d.lang && d.lang !== "tr") answers["Dil"] = str(d.lang);
  if (str(d.not)) answers["Not"] = str(d.not).slice(0, 500);
  if (d.partial) answers["Durum"] = "Form yarıda bırakıldı: kişi telefonunu bıraktı, kalan soruları yanıtlamadı.";

  const birth = /^\d{4}-\d{2}-\d{2}$/.test(str(d.dogum)) ? str(d.dogum) : null;
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(d.email)) ? str(d.email).slice(0, 200) : null;
  const business = d.seg === "biz" || products.some((p) => BUSINESS.includes(p));

  return products.map((product) => ({
    fullName: str(c.ad),
    phone: str(c.tel),
    email,
    city: str(d.sehir) || null,
    birthDate: birth,
    product,
    segment: business ? "kurumsal" : "bireysel",
    companyName: business ? str(d.sirket).slice(0, 200) || null : null,
    source: "website" as const,
    sourceDetail: siteSourceDetail(d, str(d.page), (str(d.form) || "Ürün teklif formu") + (d.partial ? " (yarım)" : "")),
    answers,
    kvkkConsent: yes(c.k),
    marketingConsent: yes(c.p),
  }));
}

export function websitePayloadToLead(d: Payload): IncomingLead {
  const c = (d.c && typeof d.c === "object" ? d.c : d) as Payload;
  const quiz = (d.a && typeof d.a === "object" ? d.a : quizCodesFromText(d.cevaplar)) as Payload;
  const isCall = d.type === "arama";
  const page = str(d.page);

  const answers: Record<string, string> = {};
  for (const [k, v] of Object.entries(quiz)) {
    const def = QUIZ[k];
    const vals = (Array.isArray(v) ? v : [v]).map((x) => def?.o[String(x)] ?? String(x));
    answers[def?.q ?? k] = vals.length ? vals.join(", ") : "—";
  }
  // Since the site's build turns quiz codes into readable text, quiz answers arrive as { cevaplar: { question: answer } }.
  if (d.cevaplar && typeof d.cevaplar === "object")
    for (const [k, v] of Object.entries(d.cevaplar as Payload)) if (str(v)) answers[k.slice(0, 100)] = str(v).slice(0, 500);
  if (d.konu) answers["Konu"] = str(d.konu);
  for (const [k, v] of Object.entries(d)) if (!SKIP.has(k) && str(v)) answers[FIELD_LABELS[k] ?? k] = str(v).slice(0, 500);
  if (d.lang && d.lang !== "tr") answers["Dil"] = str(d.lang);

  const segment = d.seg === "biz" || quiz.who === "biz" ? "kurumsal" : "bireysel";
  const product = productFromSite(page, str(d.konu), quiz, segment);

  let preferredCallTime: string | null = null;
  if (typeof c.w === "number" || /^\d$/.test(str(c.w))) preferredCallTime = QUIZ_WHEN[Number(c.w)] ?? null;
  else if (str(c.w)) preferredCallTime = str(c.w);

  return {
    fullName: str(c.ad),
    phone: str(c.tel),
    product,
    segment,
    source: "website",
    sourceDetail: siteSourceDetail(d, page, isCall ? "Sizi arayalım" : "Teklif sihirbazı"),
    answers,
    kvkkConsent: yes(c.k ?? c.kvkk),
    marketingConsent: yes(c.p ?? c.promo),
    preferredCallTime,
  };
}

/** Readable quiz answers (Turkish) back to the quiz codes, so the product can still be guessed from them. */
function quizCodesFromText(v: unknown): Payload {
  const out: Payload = {};
  if (!v || typeof v !== "object") return out;
  const given = v as Payload;
  for (const [code, def] of Object.entries(QUIZ)) {
    const ans = given[def.q];
    if (ans == null) continue;
    const parts = str(ans).split(", ");
    const codes = Object.entries(def.o).filter(([, label]) => parts.includes(label)).map(([c]) => c);
    if (codes.length) out[code] = codes.length > 1 ? codes : codes[0];
  }
  return out;
}

function productFromSite(page: string, konu: string, quiz: Payload, segment: string): ProductCode {
  const fromPage = guessProduct(page);
  if (fromPage !== "genel") return fromPage;
  const k = konu.toLocaleLowerCase("tr");
  if (k.includes("araç")) return "kasko";
  if (k.includes("konut")) return "konut";
  if (k.includes("sağlık")) return "tamamlayici_saglik";
  if (k.includes("işyeri")) return "isyeri";
  if (segment === "kurumsal") return "isyeri";
  if (quiz.health === "tss") return "tamamlayici_saglik";
  if (quiz.health === "ozs") return "ozel_saglik";
  if (quiz.car === "y") return "kasko";
  if (quiz.home === "own") return "konut";
  return "genel";
}
