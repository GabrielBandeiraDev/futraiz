import type { Derived } from "@/lib/futraiz/data";
import { dayTone } from "@/lib/futraiz/day";
import { cn } from "@/lib/utils";

export function DaySquads({ d }: { d: Derived }) {
  if (!d.openDay) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-heading text-sm text-gold">Times do dia</h2>
      <div className="grid grid-cols-2 gap-2">
        {d.openTeams.map((team) => {
          const tone = dayTone(team.slot);
          const names = d.openMembers
            .filter((member) => member.team_id === team.id)
            .map((member) => d.playerById.get(member.player_id)?.nickname)
            .filter((name): name is string => !!name);
          return (
            <div key={team.id} className={cn("min-w-0 rounded-xl border bg-card p-3", tone.border)}>
              <p className="truncate font-heading text-sm">{team.name}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{names.join(" · ")}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
