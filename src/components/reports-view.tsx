"use client";

import { createColumnHelper } from "@tanstack/react-table";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ProductChip } from "@/components/chips";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Feats, SortHeader } from "@/components/data-table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type ChartConfig, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type ReportRow = {
  id: string;
  name: string | null;
  missing: string;
  /** null: a Meta ad without leads, nothing to open. */
  href: string | null;
  meta: string;
  products: string[];
  total: number;
  reached: number;
  won: number;
  avgFirstResponseMin: number | null;
  waiting: number;
  lost: number;
  topLostReason: string | null;
  /** From Meta, only for its ads. TL. */
  spend: number | null;
  clicks: number | null;
  visits: number | null;
  /** Ads: campaign, Instagram accounts (without @), post, running now (null: not known to Meta). */
  campaign?: string | null;
  instagram?: string[];
  post?: string | null;
  active?: boolean | null;
  /** Funnels: times the form was opened (counted on the website) and leads that stopped half-way. */
  opens?: number | null;
  partial?: number;
};

export type ReportKind = "ad" | "other" | "funnel";

const h = createColumnHelper<Feats, ReportRow>();

const chartConfig = {
  total: { label: "Talep", color: "var(--chart-5)" },
  reached: { label: "Ulaşılan", color: "var(--chart-3)" },
  won: { label: "Satış", color: "var(--chart-1)" },
} satisfies ChartConfig;

const fmtInt = (n: number) => n.toLocaleString("tr-TR");
const fmtTl = (n: number) => `${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;
const dash = <span className="text-muted-foreground">—</span>;

function fmtMinutes(m: number) {
  if (m < 60) return `${Math.round(m)} dk`;
  if (m < 1440) return `${(m / 60).toFixed(1)} sa`;
  return `${(m / 1440).toFixed(1)} gün`;
}

export function ReportsView({
  rows,
  col,
  kind,
  minSample,
  spend = false,
  chartTitle,
  empty = "Bu dönemde talep yok.",
}: {
  rows: ReportRow[];
  col: string;
  kind: ReportKind;
  minSample: number;
  /** Show Meta's numbers (ads only). */
  spend?: boolean;
  /** No title, no chart. */
  chartTitle?: string;
  empty?: string;
}) {
  const maxRate = Math.max(0.0001, ...rows.map((r) => (r.total ? r.won / r.total : 0)));
  const top = rows
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 8)
    .map((r) => ({ name: r.name ?? r.missing, total: r.total, reached: r.reached, won: r.won }));

  const columns = h.columns([
    h.accessor((r) => (r.name ?? r.missing).toLocaleLowerCase("tr"), {
      id: "name",
      header: ({ column }) => <SortHeader column={column} label={col} />,
      cell: ({ row: { original: r } }) => (
        <div className="min-w-60 whitespace-normal">
          {r.href ? (
            <Link href={r.href} className="font-medium hover:underline">
              {r.name ?? <span className="text-muted-foreground">{r.missing}</span>}
            </Link>
          ) : (
            <span className="font-medium">{r.name}</span>
          )}
          {r.active != null && (
            <Badge variant="outline" className={cn("ml-2 h-5 px-1.5 text-[10px]", r.active ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "text-muted-foreground")}>
              {r.active ? "Yayında" : "Yayında değil"}
            </Badge>
          )}
          <div className="text-xs text-muted-foreground">{r.meta}</div>
        </div>
      ),
      enableHiding: false,
    }),
    ...(kind === "ad"
      ? [
          h.accessor((r) => (r.campaign ?? "").toLocaleLowerCase("tr"), {
            id: "campaign",
            header: ({ column }) => <SortHeader column={column} label="Kampanya" />,
            cell: ({ row: { original: r } }) => <div className="max-w-56 min-w-40 text-xs whitespace-normal">{r.campaign || dash}</div>,
          }),
          h.accessor((r) => (r.instagram ?? []).join(","), {
            id: "instagram",
            header: ({ column }) => <SortHeader column={column} label="Instagram hesabı" />,
            cell: ({ row: { original: r } }) =>
              r.instagram?.length ? (
                <div className="text-xs">
                  {r.instagram.map((u) =>
                    u.startsWith("hesap ") ? (
                      <div key={u}>{u}</div>
                    ) : (
                      <a key={u} href={`https://www.instagram.com/${u}/`} target="_blank" rel="noopener noreferrer" className="block font-medium hover:underline">
                        @{u}
                      </a>
                    ),
                  )}
                  {r.post && (
                    <a href={r.post} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:underline">
                      Gönderiyi aç
                    </a>
                  )}
                </div>
              ) : (
                dash
              ),
          }),
        ]
      : []),
    h.accessor((r) => r.products.join(","), {
      id: "products",
      header: "Ürün",
      enableSorting: false,
      cell: ({ row: { original: r } }) => (
        <div className="flex max-w-56 flex-wrap gap-1">
          {r.products.slice(0, 3).map((p) => (
            <ProductChip key={p} code={p} />
          ))}
          {r.products.length > 3 && <span className="text-xs text-muted-foreground">+{r.products.length - 3}</span>}
        </div>
      ),
    }),
    ...(kind === "funnel"
      ? [
          h.accessor((r) => r.opens ?? -1, {
            id: "opens",
            header: ({ column }) => <SortHeader column={column} label="Form açıldı" />,
            cell: ({ row: { original: r } }) => (r.opens == null ? dash : <span className="tabular-nums">{fmtInt(r.opens)}</span>),
          }),
        ]
      : []),
    h.accessor("total", { header: ({ column }) => <SortHeader column={column} label="Talep" />, cell: ({ getValue }) => <span className="font-medium tabular-nums">{getValue()}</span> }),
    ...(kind === "funnel"
      ? [
          h.accessor((r) => r.partial ?? 0, {
            id: "partial",
            header: ({ column }) => <SortHeader column={column} label="Yarım kalan" />,
            cell: ({ getValue }) => <span className={cn("tabular-nums", !getValue() && "text-muted-foreground")}>{getValue() || "—"}</span>,
          }),
        ]
      : []),
    ...(!spend
      ? []
      : [
          h.accessor((r) => r.spend ?? -1, {
            id: "spend",
            header: ({ column }) => <SortHeader column={column} label="Harcama" />,
            cell: ({ row: { original: r } }) => (r.spend == null ? dash : <span className="tabular-nums">{fmtTl(r.spend)}</span>),
          }),
          h.accessor((r) => r.clicks ?? -1, {
            id: "clicks",
            header: ({ column }) => <SortHeader column={column} label="Tıklama" />,
            cell: ({ row: { original: r } }) => (r.clicks == null ? dash : <span className="tabular-nums">{fmtInt(r.clicks)}</span>),
          }),
          h.accessor((r) => r.visits ?? -1, {
            id: "visits",
            header: ({ column }) => <SortHeader column={column} label="Site açılışı" />,
            cell: ({ row: { original: r } }) => (r.visits ? <span className="tabular-nums">{fmtInt(r.visits)}</span> : dash),
          }),
          h.accessor((r) => (r.spend != null && r.total ? r.spend / r.total : Number.MAX_SAFE_INTEGER), {
            id: "cpl",
            header: ({ column }) => <SortHeader column={column} label="Talep başına" />,
            cell: ({ row: { original: r } }) => (r.spend != null && r.total ? <span className="tabular-nums">{fmtTl(r.spend / r.total)}</span> : dash),
          }),
        ]),
    h.accessor("reached", { header: ({ column }) => <SortHeader column={column} label="Ulaşılan" />, cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span> }),
    h.accessor("won", { header: ({ column }) => <SortHeader column={column} label="Satış" />, cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span> }),
    h.accessor((r) => (r.total ? r.won / r.total : 0), {
      id: "rate",
      header: ({ column }) => <SortHeader column={column} label="Dönüşüm" />,
      cell: ({ row: { original: r }, getValue }) => {
        const rate = getValue();
        const few = r.total < minSample;
        const bar = (
          <div className="flex w-40 items-center gap-2">
            <Progress value={(rate / maxRate) * 100} className={cn("h-1.5 flex-1", few && "opacity-40")} />
            <span className={cn("w-10 text-right text-xs tabular-nums", few ? "text-muted-foreground" : "font-medium")}>%{Math.round(rate * 100)}</span>
          </div>
        );
        return few ? (
          <Tooltip>
            <TooltipTrigger asChild>{bar}</TooltipTrigger>
            <TooltipContent>Az veri: oran henüz güvenilir değil</TooltipContent>
          </Tooltip>
        ) : (
          bar
        );
      },
    }),
    h.accessor((r) => r.avgFirstResponseMin ?? Number.MAX_SAFE_INTEGER, {
      id: "response",
      header: ({ column }) => <SortHeader column={column} label="Ort. ilk dönüş" />,
      cell: ({ row: { original: r } }) => <span className="tabular-nums">{r.avgFirstResponseMin == null ? "—" : fmtMinutes(r.avgFirstResponseMin)}</span>,
    }),
    h.accessor("waiting", {
      header: ({ column }) => <SortHeader column={column} label="Bekleyen" />,
      cell: ({ getValue }) => <span className={cn("tabular-nums", getValue() ? "font-medium text-brand" : "text-muted-foreground")}>{getValue() || "—"}</span>,
    }),
    h.accessor((r) => r.lost, {
      id: "lost",
      header: "En sık kayıp nedeni",
      enableSorting: false,
      cell: ({ row: { original: r } }) => <span className="text-xs whitespace-normal text-muted-foreground">{r.topLostReason ? `${r.topLostReason} (${r.lost} kayıp)` : "—"}</span>,
    }),
  ]);

  return (
    <>
      {chartTitle && top.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{chartTitle}</CardTitle>
            <CardDescription>Talep, ulaşılan ve kazanılan sayıları</CardDescription>
          </CardHeader>
          <CardContent className="px-2 sm:px-6">
            <ChartContainer config={chartConfig} className="aspect-auto h-[280px] w-full">
              <BarChart data={top} margin={{ left: 0, right: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} interval={0} tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 13)}…` : v)} />
                <YAxis tickLine={false} axisLine={false} width={28} allowDecimals={false} />
                <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dashed" />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar dataKey="total" fill="var(--color-total)" radius={4} />
                <Bar dataKey="reached" fill="var(--color-reached)" radius={4} />
                <Bar dataKey="won" fill="var(--color-won)" radius={4} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
      )}
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        labels={{ campaign: "Kampanya", instagram: "Instagram hesabı", opens: "Form açıldı", partial: "Yarım kalan", products: "Ürün", total: "Talep", spend: "Harcama", clicks: "Tıklama", visits: "Site açılışı", cpl: "Talep başına", reached: "Ulaşılan", won: "Satış", rate: "Dönüşüm", response: "Ort. ilk dönüş", waiting: "Bekleyen", lost: "Red nedeni" }}
        initialSorting={[{ id: spend ? "spend" : "total", desc: true }]}
        empty={empty}
        minWidth={kind === "ad" ? (spend ? 1680 : 1300) : 1040}
        toolbar={<span className="text-sm text-muted-foreground">{rows.length} satır · tıklayınca o satırdaki talepler açılır</span>}
      />
    </>
  );
}
