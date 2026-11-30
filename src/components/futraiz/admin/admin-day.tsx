import { Flag, Play, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PlayerAvatar } from "@/components/futraiz/player-bits";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db as supabase } from "@/lib/futraiz/db";
import type { Derived } from "@/lib/futraiz/data";
import { matchDayId } from "@/lib/futraiz/data";
import { DAY_TONES, dayTone } from "@/lib/futraiz/day";
import { cn } from "@/lib/utils";
import { useAdminRun } from "./common";

export function FormDay({ d }: { d: Derived }) {
  const run = useAdminRun();
  const [names, setNames] = useState<string[]>(DAY_TONES.map((tone) => tone.name));
  const [assign, setAssign] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const players = d.players.filter((player) => player.active);
  const counts = [1, 2, 3, 4].map((slot) => Object.values(assign).filter((value) => value === slot).length);
  const ready = counts.every((count) => count > 0);

  function cycle(id: string) {
    setAssign((current) => {
      const next = { ...current };
      const slot = current[id] ?? 0;
      if (slot >= 4) delete next[id];
      else next[id] = slot + 1;
      return next;
    });
  }

  async function confirm() {
    if (!d.currentSeason) {
      toast.error("Nenhuma temporada ativa");
      return;
    }
    if (!ready) {
      toast.error("Cada time precisa de pelo menos um jogador");
      return;
    }
    setBusy(true);
    const playersOn = Object.entries(assign).map(([player_id, slot]) => ({ player_id, slot }));
    await run(
      () => supabase.rpc("open_day", { p_names: names.map((name) => name.trim()), p_players: playersOn }),
      "Times do dia fechados",
    );
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <div className="panel-crest rounded-2xl p-4">
        <h2 className="font-display text-2xl text-gold">Times do dia</h2>
        <p className="mt-1 text-xs text-muted-foreground">Esses quatro times ficam até você encerrar o dia. No próximo dia você monta de novo.</p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {DAY_TONES.map((tone, index) => (
            <div key={tone.slot} className="space-y-1">
              <Label className="flex items-center gap-1.5">
                <span className={cn("h-2 w-5 rounded", tone.bar)} /> Time {tone.slot}
              </Label>
              <Input
                value={names[index] ?? ""}
                maxLength={24}
                onChange={(event) =>
                  setNames((current) => current.map((name, nameIndex) => (nameIndex === index ? event.target.value : name)))
                }
              />
              <p className="text-[11px] text-muted-foreground">{(counts[index] ?? 0) === 1 ? "1 jogador" : `${counts[index] ?? 0} jogadores`}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 font-heading text-sm text-gold">
            <Users className="h-4 w-4" /> Escalação
          </h3>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">Toque no jogador para passar de time. O quinto toque tira ele.</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {players.map((player) => {
            const slot = assign[player.id];
            const tone = slot ? dayTone(slot) : null;
            return (
              <button
                key={player.id}
                type="button"
                onClick={() => cycle(player.id)}
                className={cn(
                  "flex min-h-14 items-center gap-2 rounded-lg border-2 p-2 text-left",
                  tone ? cn(tone.border, tone.wash) : "border-border bg-muted/40",
                )}
              >
                <PlayerAvatar player={player} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{player.nickname}</span>
                  <span className="block truncate text-[10px] text-muted-foreground">{typeof slot === "number" ? (names[slot - 1] ?? tone?.name ?? "Time") : "Fora"}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <Button variant="gold" size="huge" className="w-full" onClick={confirm} disabled={busy || !ready}>
        Confirmar times do dia
      </Button>
    </div>
  );
}

export function DayBoard({ d }: { d: Derived }) {
  const run = useAdminRun();
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const day = d.openDay;
  if (!day) return null;
  const games = d.seasonMatches.filter((match) => matchDayId(match) === day.id);
  const home = d.openTeams.find((team) => team.id === picked[0]);
  const away = d.openTeams.find((team) => team.id === picked[1]);

  function toggle(id: string) {
    setPicked((current) => {
      if (current.includes(id)) return current.filter((teamId) => teamId !== id);
      if (current.length >= 2) return [current[1] ?? id, id];
      return [...current, id];
    });
  }

  async function start() {
    const [teamA, teamB] = picked;
    if (!teamA || !teamB) {
      toast.error("Escolhe dois times");
      return;
    }
    setBusy(true);
    const ok = await run(() => supabase.rpc("start_game", { p_home: teamA, p_away: teamB }), "Bola rolando! ⚽");
    if (ok) setPicked([]);
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <div className="panel-crest rounded-2xl p-4">
        <h2 className="font-display text-2xl text-gold">Times do dia</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {games.length === 0 ? "Nenhum jogo ainda. Escolhe quem entra agora." : `${games.length} jogo${games.length === 1 ? "" : "s"} neste dia.`}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {d.openTeams.map((team) => {
          const tone = dayTone(team.slot);
          const selected = picked.includes(team.id);
          const names = d.openMembers
            .filter((member) => member.team_id === team.id)
            .map((member) => d.playerById.get(member.player_id)?.nickname)
            .filter((name): name is string => !!name);
          return (
            <button
              key={team.id}
              type="button"
              onClick={() => toggle(team.id)}
              className={cn(
                "min-h-24 rounded-xl border-2 bg-card p-3 text-left",
                tone.border,
                selected && "ring-2 ring-gold",
              )}
            >
              <span className="block truncate font-heading text-sm">{team.name}</span>
              <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">{names.join(" · ")}</span>
            </button>
          );
        })}
      </div>
      <Button variant="gold" size="huge" className="w-full" onClick={start} disabled={busy || picked.length !== 2}>
        <Play /> {home && away ? `${home.name} × ${away.name}` : "Escolhe dois times"}
      </Button>
      <CloseDayButton live={false} />
    </div>
  );
}

export function CloseDayButton({ live }: { live: boolean }) {
  const run = useAdminRun();
  const [busy, setBusy] = useState(false);

  async function closeDay() {
    setBusy(true);
    await run(() => supabase.rpc("close_day", {}), "Dia encerrado");
    setBusy(false);
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="destructive" size="xl" className="h-auto min-h-14 w-full" disabled={busy}>
          <Flag /> Encerrar o dia
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Encerrar o dia?</AlertDialogTitle>
          <AlertDialogDescription>
            Os quatro times saem. O próximo dia começa com uma escalação nova.
            {live ? " O jogo que está rolando também é encerrado." : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Voltar</AlertDialogCancel>
          <AlertDialogAction onClick={closeDay}>Encerrar o dia</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
