// @vitest-environment node
import { describe, expect, it } from "vitest";
import { handleLocalRequest } from "./local-db.server";

async function query(table: string, order?: { column: string; ascending: boolean }) {
  const response = await handleLocalRequest(
    new Request("http://local/api/local", {
      method: "POST",
      headers: { "content-type": "application/json" },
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
});
