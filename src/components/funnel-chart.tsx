"use client";

import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { type ChartConfig, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

export type FunnelPoint = { date: string; open: number; contact: number; done: number };

const chartConfig = {
  open: { label: "Açıldı", color: "var(--chart-2)" },
  contact: { label: "Telefon bırakıldı", color: "var(--chart-3)" },
  done: { label: "Gönderildi", color: "var(--chart-1)" },
} satisfies ChartConfig;

const fmtDay = (ymd: string, opts: Intl.DateTimeFormatOptions) => new Date(`${ymd}T12:00:00+03:00`).toLocaleDateString("tr-TR", opts);

export function FunnelChart({ data }: { data: FunnelPoint[] }) {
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
          tickFormatter={(v: string) => fmtDay(v, { day: "numeric", month: "short" })}
        />
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent labelFormatter={(v) => fmtDay(String(v), { day: "numeric", month: "long", weekday: "short" })} indicator="dot" />}
        />
        <Bar dataKey="open" fill="var(--color-open)" radius={[3, 3, 0, 0]} />
        <Bar dataKey="contact" fill="var(--color-contact)" radius={[3, 3, 0, 0]} />
        <Bar dataKey="done" fill="var(--color-done)" radius={[3, 3, 0, 0]} />
        <ChartLegend content={<ChartLegendContent />} />
      </BarChart>
    </ChartContainer>
  );
}
