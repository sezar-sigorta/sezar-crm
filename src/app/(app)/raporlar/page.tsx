import { redirect } from "next/navigation";

/** Old address: the report is now two pages, Reklamlar and Funnel'lar. */
export default async function Raporlar({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { grup, donem } = await searchParams;
  redirect(`${grup === "form" ? "/funnel" : "/reklamlar"}${donem ? `?${new URLSearchParams({ donem })}` : ""}`);
}
