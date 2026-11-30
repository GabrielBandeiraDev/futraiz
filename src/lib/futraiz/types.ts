import type { Tables } from "@/integrations/supabase/types";

export type Player = Tables<"players">;
export type Level = Tables<"levels">;
export type Settings = Tables<"settings">;
export type Season = Tables<"seasons">;
export type Match = Tables<"matches">;
export type MatchPlayer = Tables<"match_players">;
export type MatchEvent = Tables<"match_events">;
export type LevelChange = Tables<"level_changes">;
export type Team = "A" | "B";

export type MatchDay = {
  id: string;
  season_id: string;
  played_on: string;
  status: "open" | "closed";
  created_at: string;
  closed_at: string | null;
};

export type DayTeam = {
  id: string;
  day_id: string;
  slot: number;
  name: string;
};

export type DayPlayer = {
  day_id: string;
  team_id: string;
  player_id: string;
};

export type FutraizData = {
  players: Player[];
  levels: Level[];
  settings: Settings;
  seasons: Season[];
  matches: Match[];
  matchPlayers: MatchPlayer[];
  events: MatchEvent[];
  levelChanges: LevelChange[];
  matchDays: MatchDay[];
  dayTeams: DayTeam[];
  dayPlayers: DayPlayer[];
};

export const POSITION_LABEL: Record<Player["position"], string> = {
  goleiro: "Goleiro",
  zagueiro: "Zagueiro",
  meia: "Meia",
  atacante: "Atacante",
};
