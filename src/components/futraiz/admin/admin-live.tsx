import { Pause, Play, Undo2, Flag } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CloseDayButton, DayBoard, FormDay } from "@/components/futraiz/admin/admin-day";
import { describeEvent, EventFeed, Scoreboard } from "@/components/futraiz/live";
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
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { db as supabase } from "@/lib/futraiz/db";
import type { Derived } from "@/lib/futraiz/data";
import { clockSeconds, matchScore } from "@/lib/futraiz/stats";
import type { Match, MatchEvent, Player, Team } from "@/lib/futraiz/types";
import { useAdminRun } from "./common";

type Flow =
  | { kind: "goal"; team: Team; step: "scorer" }
  | { kind: "goal"; team: Team; step: "assist"; scorerId: string }
  | { kind: "mark"; step: "scorer" }
  | { kind: "mark"; step: "side"; scorerId: string }
  | { kind: "mark"; step: "assist"; scorerId: string; team: Team }
  | { kind: "own_goal" }
  | { kind: "yellow" }
  | { kind: "red" };

export function AdminLive({ d }: { d: Derived }) {
  if (d.liveMatch) return <LiveControl d={d} match={d.liveMatch} />;
  if (d.openDay) return <DayBoard d={d} />;
  return <FormDay d={d} />;
}

function LiveControl({ d, match }: { d: Derived; match: Match }) {
  const run = useAdminRun();
  const [flow, setFlow] = useState<Flow | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const events = d.liveEvents;
  const lineup = useMemo(() => d.matchPlayers.filter((mp) => mp.match_id === match.id), [d.matchPlayers, match.id]);
  const teamOf = useMemo(() => new Map(lineup.map((mp) => [mp.player_id, mp.team as Team])), [lineup]);
  const running = !!match.clock_started_at;

  const minute = () => Math.max(1, Math.ceil(clockSeconds(match) / 60));

  async function ensureInLineup(playerId: string, team: Team) {
    if (teamOf.has(playerId)) return;
    const { error } = await supabase.from("match_players").upsert({ match_id: match.id, player_id: playerId, team }, { onConflict: "match_id,player_id" });
    if (error) throw new Error(error.message);
  }

  async function addEvent(e: Pick<MatchEvent, "type" | "team" | "player_id" | "assist_player_id">) {
    if (saving) return;
    setSaving(true);
    try {
      if (e.player_id && e.type !== "own_goal") await ensureInLineup(e.player_id, e.team as Team);
      if (e.assist_player_id) await ensureInLineup(e.assist_player_id, e.team as Team);
      const saved = await run(() => supabase.from("match_events").insert({ ...e, match_id: match.id, minute: minute() }), e.type === "goal" ? "Gol registrado! ⚽" : "Lance registrado");
      if (saved) { setFlow(null); setShowAll(false); }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível registrar o lance");
    } finally {
      setSaving(false);
    }
  }

  async function toggleClock() {
    if (running) {
      await run(() =>
        supabase.from("matches").update({ clock_started_at: null, clock_offset_seconds: clockSeconds(match) }).eq("id", match.id),
      );
    } else {
      await run(() => supabase.from("matches").update({ clock_started_at: new Date().toISOString() }).eq("id", match.id));
    }
  }

  async function undo() {
    const last = events[events.length - 1];
    if (!last) { toast("Nada pra desfazer"); return; }
    const d2 = describeEvent(last, d.playerById);
    await run(() => supabase.from("match_events").delete().eq("id", last.id), `Desfeito: ${d2.text}`);
  }

  async function finish() {
    const s = matchScore(events);
    const winner = s.A > s.B ? "A" : s.B > s.A ? "B" : "draw";
    await run(
      () =>
        supabase
          .from("matches")
          .update({
            status: "finished",
            winner,
            finished_at: new Date().toISOString(),
            clock_started_at: null,
            clock_offset_seconds: clockSeconds(match),
          })
          .eq("id", match.id),
      "Jogo encerrado 🏁",
    );
  }

  function onPick(playerId: string | null) {
    if (!flow) return;
    if (flow.kind === "goal" && flow.step === "scorer" && playerId) {
      setShowAll(false);
      setFlow({ kind: "goal", team: flow.team, step: "assist", scorerId: playerId });
    } else if (flow.kind === "goal" && flow.step === "assist") {
      void addEvent({ type: "goal", team: flow.team, player_id: flow.scorerId, assist_player_id: playerId });
    } else if (flow.kind === "mark" && flow.step === "scorer" && playerId) {
      const side = teamOf.get(playerId);
      setFlow(side ? { kind: "mark", step: "assist", scorerId: playerId, team: side } : { kind: "mark", step: "side", scorerId: playerId });
    } else if (flow.kind === "mark" && flow.step === "assist") {
      void addEvent({ type: "goal", team: flow.team, player_id: flow.scorerId, assist_player_id: playerId });
    } else if (flow.kind === "own_goal" && playerId) {
      const own = teamOf.get(playerId) ?? "A";
      void addEvent({ type: "own_goal", team: own === "A" ? "B" : "A", player_id: playerId, assist_player_id: null });
    } else if ((flow.kind === "yellow" || flow.kind === "red") && playerId) {
      void addEvent({ type: flow.kind, team: teamOf.get(playerId) ?? "A", player_id: playerId, assist_player_id: null });
    }
  }

  const byName = (left: Player, right: Player) => left.nickname.localeCompare(right.nickname, "pt-BR");

  const pickerPlayers = (): Player[] => {
    const active = d.players.filter((p) => p.active).sort(byName);
    if (!flow) return [];
    if (flow.kind === "mark") {
      if (flow.step === "assist") return active.filter((p) => p.id !== flow.scorerId);
      if (flow.step === "scorer") return active;
      return [];
    }
    let base: Player[];
    if (flow.kind === "goal") {
      base = active.filter((p) => teamOf.get(p.id) === flow.team);
      if (flow.step === "assist") base = base.filter((p) => p.id !== flow.scorerId);
    } else base = active.filter((p) => teamOf.has(p.id));
    if (showAll || base.length === 0) {
      const scorer = flow.kind === "goal" && flow.step === "assist" ? flow.scorerId : null;
      return active.filter((p) => p.id !== scorer);
    }
    return base;
  };

  const title = !flow
    ? ""
    : flow.kind === "mark"
      ? flow.step === "scorer"
        ? "Quem fez o gol?"
        : flow.step === "side"
          ? "O gol conta para qual time?"
          : "Quem foi o garçom? (assistência)"
      : flow.kind === "goal"
      ? flow.step === "scorer"
        ? `Quem fez o gol? (${flow.team === "A" ? match.team_a_name : match.team_b_name})`
        : "Quem foi o garçom? (assistência)"
      : flow.kind === "own_goal"
        ? "Quem fez gol contra?"
        : flow.kind === "yellow"
          ? "Cartão amarelo pra quem?"
          : "Cartão vermelho pra quem?";

  return (
    <div className="space-y-3">
      <Scoreboard match={match} events={events} compact />

      <Button
        variant="gold"
        size="huge"
        className="h-auto min-h-20 w-full font-display text-2xl"
        onClick={() => { setShowAll(true); setFlow({ kind: "mark", step: "scorer" }); }}
      >
        MARCAR GOL
      </Button>

      <div className="grid grid-cols-2 gap-3">
        <Button size="huge" className="h-auto min-h-24 w-full min-w-0 flex-col gap-0 whitespace-normal bg-card-yellow px-2 text-primary-foreground font-display hover:brightness-110" onClick={() => setFlow({ kind: "goal", team: "A", step: "scorer" })}>
          GOL
          <span className="max-w-full truncate font-heading text-sm">{match.team_a_name}</span>
        </Button>
        <Button variant="grass" size="huge" className="h-auto min-h-24 w-full min-w-0 flex-col gap-0 whitespace-normal px-2 font-display" onClick={() => setFlow({ kind: "goal", team: "B", step: "scorer" })}>
          GOL
          <span className="max-w-full truncate font-heading text-sm">{match.team_b_name}</span>
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Button variant="board" size="xl" className="h-auto min-h-16 min-w-0 flex-col gap-1 whitespace-normal px-1 py-2 text-center text-[11px] leading-tight sm:text-sm" onClick={() => setFlow({ kind: "own_goal" })}>🙈 Gol contra</Button>
        <Button variant="board" size="xl" className="h-auto min-h-16 min-w-0 flex-col gap-1 whitespace-normal px-1 py-2 text-center text-[11px] leading-tight sm:text-sm" onClick={() => setFlow({ kind: "yellow" })}>
          <span className="h-5 w-4 rounded-sm bg-card-yellow" /> Amarelo
        </Button>
        <Button variant="board" size="xl" className="h-auto min-h-16 min-w-0 flex-col gap-1 whitespace-normal px-1 py-2 text-center text-[11px] leading-tight sm:text-sm" onClick={() => setFlow({ kind: "red" })}>
          <span className="h-5 w-4 rounded-sm bg-card-red" /> Vermelho
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Button variant="outline" size="xl" onClick={undo} disabled={events.length === 0 || saving} className="h-auto min-h-16 min-w-0 flex-col gap-1 whitespace-normal px-1 py-2 text-center text-[11px] leading-tight sm:text-sm">
          <Undo2 /> Desfazer
        </Button>
        <Button variant="outline" size="xl" onClick={toggleClock} className="h-auto min-h-16 min-w-0 flex-col gap-1 whitespace-normal px-1 py-2 text-center text-[11px] leading-tight sm:text-sm">
          {running ? <Pause /> : <Play />} {running ? "Pausar" : "Rodar"}
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" size="xl" className="h-auto min-h-16 min-w-0 flex-col gap-1 whitespace-normal px-1 py-2 text-center text-[11px] leading-tight sm:text-sm"><Flag /> Encerrar</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Encerrar o jogo?</AlertDialogTitle>
              <AlertDialogDescription>
                O placar fica {matchScore(events).A} × {matchScore(events).B} e o vencedor é registrado.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Voltar</AlertDialogCancel>
              <AlertDialogAction onClick={finish}>Encerrar</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      {d.openDay && <CloseDayButton live />}

      <div className="rounded-xl border border-border bg-card p-3">
        <h3 className="mb-2 font-heading text-sm text-gold">Lances</h3>
        <EventFeed events={events} players={d.playerById} match={match} />
      </div>

      <Drawer open={!!flow} onOpenChange={(o) => { if (!o && !saving) { setFlow(null); setShowAll(false); } }}>
        <DrawerContent className="max-h-[85dvh]">
          <DrawerHeader>
            <DrawerTitle className="font-heading text-lg text-gold">{title}</DrawerTitle>
          </DrawerHeader>
          <div className="overflow-y-auto px-4 pb-6">
            {(flow?.kind === "goal" || flow?.kind === "mark") && flow.step === "assist" && (
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">⚽ Gol de <b className="text-foreground">{d.playerById.get(flow.scorerId)?.nickname}</b></p>
                <Button variant="ghost" size="sm" disabled={saving} onClick={() => { setFlow(flow.kind === "mark" ? { kind: "mark", step: "scorer" } : { kind: "goal", team: flow.team, step: "scorer" }); setShowAll(flow.kind === "mark"); }}>Voltar</Button>
              </div>
            )}
            {flow?.kind === "mark" && flow.step === "side" && (
              <div className="mb-3 grid grid-cols-2 gap-2">
                <Button type="button" size="xl" disabled={saving} className="h-auto min-h-16 bg-card-yellow text-primary-foreground" onClick={() => setFlow({ kind: "mark", step: "assist", scorerId: flow.scorerId, team: "A" })}>
                  {match.team_a_name}
                </Button>
                <Button type="button" variant="grass" size="xl" disabled={saving} className="h-auto min-h-16" onClick={() => setFlow({ kind: "mark", step: "assist", scorerId: flow.scorerId, team: "B" })}>
                  {match.team_b_name}
                </Button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(flow?.kind === "goal" || flow?.kind === "mark") && flow.step === "assist" && (
                <Button type="button" variant="outline" disabled={saving} onClick={() => onPick(null)} className="col-span-2 h-auto rounded-lg border-2 border-dashed p-4 font-heading text-muted-foreground sm:col-span-3">
                  {saving ? "Registrando…" : "Sem assistência"}
                </Button>
              )}
              {pickerPlayers().map((p) => (
                <Button
                  key={p.id}
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => onPick(p.id)}
                  className="h-auto justify-start gap-2 rounded-lg border-2 border-border bg-muted/50 p-3 text-left active:border-gold active:bg-gold/10"
                >
                  <PlayerAvatar player={p} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{p.nickname}</span>
                    {teamOf.get(p.id) && (
                      <span className="text-[10px] text-muted-foreground">
                        {teamOf.get(p.id) === "A" ? match.team_a_name : match.team_b_name}
                      </span>
                    )}
                  </span>
                </Button>
              ))}
            </div>
            {flow?.kind !== "mark" && !showAll && (
              <Button variant="ghost" disabled={saving} className="mt-3 w-full" onClick={() => setShowAll(true)}>
                Mostrar todos os jogadores
              </Button>
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
