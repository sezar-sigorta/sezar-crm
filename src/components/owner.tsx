import { cn } from "@/lib/utils";

type Team = { id: string; name: string }[];

/** One colour per team member, in the team list's (alphabetical) order: Cihan navy, Kağan teal, then the rest. */
const OWNER_COLORS = ["bg-primary", "bg-teal-600", "bg-rose-600", "bg-violet-600", "bg-amber-600"];

export function ownerColor(team: Team, id: string) {
  const i = team.findIndex((u) => u.id === id);
  return i < 0 ? "bg-stone-400" : OWNER_COLORS[i % OWNER_COLORS.length];
}

/** Name with the person's colour dot, for the "Atanan" menus. */
export function OwnerName({ team, id }: { team: Team; id: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className={cn("size-2 shrink-0 rounded-full", ownerColor(team, id))} aria-hidden="true" />
      <span className="truncate">{team.find((u) => u.id === id)?.name}</span>
    </span>
  );
}
