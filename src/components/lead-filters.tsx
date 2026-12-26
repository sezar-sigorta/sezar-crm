"use client";

import { LoaderCircleIcon, SearchIcon, XIcon } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/** Radix Select can't hold "", so "Tümü" uses this value in the UI; it never reaches the URL. */
const ALL = "all";
const SEARCH_DELAY_MS = 350;
const KEYS = ["urun", "sorumlu", "form", "kampanya", "reklam"] as const;

type Key = (typeof KEYS)[number];
type Values = Record<Key, string>;
type Option = { value: string; label: string };

/** Lead Merkezi filters. They live in the URL and apply on their own: selects at once, the search box shortly after typing stops. */
export function LeadFilters({ products, owners, forms, campaigns, ads }: { products: Option[]; owners: Option[]; forms: Option[]; campaigns: Option[] | null; ads: Option[] }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const fromUrl = (k: string) => {
    const v = sp.get(k) ?? "";
    return v === ALL ? "" : v;
  };
  const [values, setValues] = useOptimistic<Values>({
    urun: fromUrl("urun"),
    sorumlu: fromUrl("sorumlu"),
    form: fromUrl("form"),
    kampanya: campaigns ? fromUrl("kampanya") : "",
    reklam: fromUrl("reklam"),
  });
  const urlQ = fromUrl("q");
  const [q, setQ] = useState(urlQ);
  const sentQ = useRef(urlQ);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The search timer fires later than the render that set it, so it reads the selects from here.
  const latest = useRef(values);
  useEffect(() => {
    latest.current = values;
  });

  // Back / forward or a link changed the search: show it. Our own searches are skipped, so typing is never overwritten.
  useEffect(() => {
    if (urlQ === sentQ.current) return;
    clearTimeout(timer.current);
    sentQ.current = urlQ;
    setQ(urlQ);
  }, [urlQ]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function apply(nextValues: Values, nextQ: string, mode: "push" | "replace") {
    clearTimeout(timer.current);
    const text = nextQ.trim();
    sentQ.current = text;
    // Source tab and view stay as they are; an open lead panel closes.
    const next = new URLSearchParams(window.location.search);
    next.delete("lead");
    for (const [k, v] of Object.entries({ ...nextValues, q: text })) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const s = next.toString();
    start(() => {
      setValues(nextValues);
      router[mode](s ? `/talepler?${s}` : "/talepler", { scroll: false });
    });
  }

  const select = (key: Key, label: string, allLabel: string, options: Option[], className?: string) => (
    <Select value={values[key] || ALL} onValueChange={(v) => apply({ ...values, [key]: v === ALL ? "" : v }, q, "push")}>
      <SelectTrigger size="sm" aria-label={label} className={cn("w-auto min-w-36", values[key] && "border-primary/50", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper">
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const Icon = pending ? LoaderCircleIcon : SearchIcon;

  return (
    <form
      role="search"
      aria-busy={pending}
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        apply(values, q, "replace");
      }}
    >
      <div className="relative w-full sm:w-64">
        <Icon className={cn("pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground", pending && "animate-spin")} aria-hidden="true" />
        <Input
          value={q}
          onChange={(e) => {
            const v = e.target.value;
            setQ(v);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => apply(latest.current, v, "replace"), SEARCH_DELAY_MS);
          }}
          placeholder="İsim, telefon, e-posta…"
          className="h-8 pl-8"
          aria-label="Ara"
        />
      </div>
      {select("urun", "Sigorta türü", "Tüm ürünler", products)}
      {select("sorumlu", "Atanan", "Herkes", owners)}
      {select("form", "Form", "Tüm formlar", forms, "max-w-56")}
      {campaigns && select("kampanya", "Kampanya", "Tüm kampanyalar", campaigns, "max-w-56")}
      {(ads.length > 0 || values.reklam) && select("reklam", "Reklam", "Tüm reklamlar", ads, "max-w-56")}
      {(q || KEYS.some((k) => values[k])) && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setQ("");
            apply({ urun: "", sorumlu: "", form: "", kampanya: "", reklam: "" }, "", "push");
          }}
        >
          <XIcon data-icon="inline-start" />
          Temizle
        </Button>
      )}
    </form>
  );
}
