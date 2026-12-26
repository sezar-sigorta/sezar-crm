import Link from "next/link";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fmtDate } from "@/lib/format";

// Shared by the Reklamlar and Funnel'lar pages.

const PERIODS = [
  { v: "7", label: "7 gün" },
  { v: "30", label: "30 gün" },
  { v: "90", label: "90 gün" },
  { v: "all", label: "Tümü" },
];

/** Below this many leads a rate says little. */
export const MIN_SAMPLE = 5;

/** ?donem=… → the tab value and the number of days (null = all time). */
export function readPeriod(donem: string | undefined) {
  const period = PERIODS.find((p) => p.v === donem)?.v ?? "30";
  return { period, days: period === "all" ? null : Number(period) };
}

export function PeriodTabs({ path, period }: { path: string; period: string }) {
  return (
    <Tabs value={period}>
      <TabsList aria-label="Dönem">
        {PERIODS.map((p) => (
          <TabsTrigger key={p.v} value={p.v} asChild>
            <Link href={`${path}?donem=${p.v}`} aria-current={period === p.v ? "page" : undefined}>
              {p.label}
            </Link>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

export function pct(a: number, b: number) {
  return b ? `%${Math.round((a / b) * 100)}` : "—";
}

export function dateSpan(first: Date, last: Date) {
  return fmtDate(first) + (first.toDateString() !== last.toDateString() ? ` – ${fmtDate(last)}` : "");
}
