"use client";

import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { type ChartConfig, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

/** `date` is YYYY-MM-DD (by day) or "HH" (by hour of the day). */
export type FunnelPoint = { date: string; open: number; contact: number; done: number };

const chartConfig = {
  open: { label: "Açıldı", color: "var(--chart-2)" },
  contact: { label: "Telefon bırakıldı", color: "var(--chart-3)" },
  done: { label: "Gönderildi", color: "var(--chart-1)" },
} satisfies ChartConfig;

const fmtDay = (ymd: string, opts: Intl.DateTimeFormatOptions) => new Date(`${ymd}T12:00:00+03:00`).toLocaleDateString("tr-TR", opts);

const fmtHour = (h: string) => `${h}:00`;

export function FunnelChart({ data, by = "day", day }: { data: FunnelPoint[]; by?: "day" | "hour"; day?: string }) {
  const tick = (v: string) => (by === "hour" ? fmtHour(v) : fmtDay(v, { day: "numeric", month: "short" }));
  const label = (v: string) =>
    by === "hour"
      ? `${day ? `${fmtDay(day, { day: "numeric", month: "long" })} · ` : ""}${fmtHour(v)}–${String(Number(v) + 1).padStart(2, "0")}:00`
      : fmtDay(v, { day: "numeric", month: "long", weekday: "short" });
  return (
    <ChartContainer config={chartConfig} className="aspect-auto h-[240px] w-full">
      <BarChart data={data} barGap={2}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          tickFormatter={tick}
        />
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent labelFormatter={(v) => label(String(v))} indicator="dot" />}
        />
        <Bar dataKey="open" fill="var(--color-open)" radius={[3, 3, 0, 0]} />
        <Bar dataKey="contact" fill="var(--color-contact)" radius={[3, 3, 0, 0]} />
        <Bar dataKey="done" fill="var(--color-done)" radius={[3, 3, 0, 0]} />
        <ChartLegend content={<ChartLegendContent />} />
      </BarChart>
    </ChartContainer>
  );
}
