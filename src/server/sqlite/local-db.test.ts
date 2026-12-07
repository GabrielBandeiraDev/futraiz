// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ROSTER } from "../../lib/futraiz/roster";
import { TEST_ADMIN_PASSWORD, TEST_ADMIN_USERNAME } from "../../lib/futraiz/test-login";
import { handleLocalRequest } from "./local-db.server";

async function query(table: string, order?: { column: string; ascending: boolean }, token?: string) {
  const headers = new Headers({ "content-type": "application/json" });
  if (token) headers.set("authorization", `Bearer ${token}`);
  const response = await handleLocalRequest(
    new Request("http://local/api/local", {
      method: "POST",
      headers,
      body: JSON.stringify({ op: "query", table, action: "select", order: order ?? null }),
    }),
  );
  return response.json() as Promise<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>;
}

describe("banco local", () => {
  it("abre os 33 jogadores com gols e assistências e sem jogo", async () => {
    const players = await query("players", { column: "roster_order", ascending: true });
    const matches = await query("matches");
    expect(players.error).toBeNull();
    expect(players.data).toHaveLength(33);
    expect(players.data?.[0]).toMatchObject({ nickname: "Renan", base_goals: 20, base_assists: 8 });
    expect(players.data?.[1]).toMatchObject({ nickname: "Daniel", base_goals: 10, base_assists: 6 });
    expect(players.data?.[32]).toMatchObject({ nickname: "Thadeu", base_goals: 0, base_assists: 0 });
    expect(matches.data).toEqual([]);
  });

  it("anota horário e login de quem entra e de quem erra a senha", async () => {
    const hidden = await query("login_logs");
    expect(hidden.error?.message).toBe("Sem permissão de admin");
    const wrong = await post({ op: "login", username: "admin", password: "senha-errada" });
    expect(wrong.error).not.toBeNull();
    const login = await post({ op: "login", username: TEST_ADMIN_USERNAME, password: TEST_ADMIN_PASSWORD });
    const token = login.token ?? "";
    const logs = await query("login_logs", { column: "logged_at", ascending: false }, token);
    expect(logs.error).toBeNull();
    const newest = logs.data?.[0];
    expect(newest).toMatchObject({ username: "admin", ok: true });
    expect(typeof newest?.["logged_at"]).toBe("string");
    expect(logs.data?.some((row) => row["username"] === "admin" && row["ok"] === false)).toBe(true);
    expect(JSON.stringify(logs.data)).not.toContain(TEST_ADMIN_PASSWORD);
  });

  it("mantém os quatro times no dia e encerra junto com o jogo", async () => {
    const login = await post({ op: "login", username: TEST_ADMIN_USERNAME, password: TEST_ADMIN_PASSWORD });
    const token = login.token ?? "";
    expect(token).not.toBe("");
    const assigned = ROSTER.slice(0, 8).map((player, index) => ({ player_id: player.id, slot: (index % 4) + 1 }));
    try {
      const opened = await post(
        { op: "rpc", fn: "open_day", args: { p_names: ["Amarelo", "Verde", "Branco", "Vermelho"], p_players: assigned } },
        token,
      );
      expect(opened.error).toBeNull();
      const days = await query("match_days");
      const open = (days.data ?? []).find((day) => day["status"] === "open");
      expect(open?.["status"]).toBe("open");
      const teams = (await query("day_teams")).data ?? [];
      const ofDay = teams.filter((team) => team["day_id"] === open?.["id"]);
      expect(ofDay).toHaveLength(4);
      const home = ofDay.find((team) => team["slot"] === 1);
      const away = ofDay.find((team) => team["slot"] === 2);
      const started = await post({ op: "rpc", fn: "start_game", args: { p_home: home?.["id"], p_away: away?.["id"] } }, token);
      expect(started.error).toBeNull();
      const live = await query("matches");
      expect(live.data?.[0]).toMatchObject({ team_a_name: "Amarelo", team_b_name: "Verde", status: "live", day_id: open?.["id"] });
      const squad = await query("match_players");
      expect(squad.data?.filter((row) => row["match_id"] === live.data?.[0]?.["id"])).toHaveLength(4);
      const closed = await post({ op: "rpc", fn: "close_day", args: {} }, token);
      expect(closed.error).toBeNull();
      const finished = await query("matches");
      expect(finished.data?.[0]).toMatchObject({ status: "finished", winner: "draw" });
      const after = await query("match_days");
      expect(after.data?.find((day) => day["id"] === open?.["id"])?.["status"]).toBe("closed");
    } finally {
      const matches = await query("matches");
      for (const match of matches.data ?? []) {
        await post({ op: "query", table: "matches", action: "delete", filters: [{ column: "id", value: match["id"] }] }, token);
      }
      const days = await query("match_days");
      for (const day of days.data ?? []) {
        await post({ op: "query", table: "match_days", action: "delete", filters: [{ column: "id", value: day["id"] }] }, token);
      }
    }
  });

  it("zera gols, assistências e deixa todo mundo pereba", async () => {
    const login = await post({ op: "login", username: TEST_ADMIN_USERNAME, password: TEST_ADMIN_PASSWORD });
    const token = login.token ?? "";
    const before = await query("players");
    const saved = (before.data ?? []).map((row) => ({
      id: row["id"],
      base_goals: row["base_goals"],
      base_assists: row["base_assists"],
      level_rank: row["level_rank"],
    }));
    try {
      const reset = await post({ op: "rpc", fn: "close_season", args: { p_new_name: "", p_reset: true } }, token);
      expect(reset.error).toBeNull();
      const after = await query("players");
      expect(after.data?.length).toBe(saved.length);
      expect(after.data?.every((row) => row["base_goals"] === 0 && row["base_assists"] === 0 && row["level_rank"] === 1)).toBe(true);
    } finally {
      for (const row of saved) {
        await post({
          op: "query",
          table: "players",
          action: "update",
          filters: [{ column: "id", value: row.id }],
          payload: { base_goals: row.base_goals, base_assists: row.base_assists, level_rank: row.level_rank },
        }, token);
      }
    }
  });
});

async function post(body: unknown, token?: string) {
  const headers = new Headers({ "content-type": "application/json" });
  if (token) headers.set("authorization", `Bearer ${token}`);
  const response = await handleLocalRequest(
    new Request("http://local/api/local", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
  return response.json() as Promise<{ data: unknown; error: { message: string } | null; token?: string }>;
}
