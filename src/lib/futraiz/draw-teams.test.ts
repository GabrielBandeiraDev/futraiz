import { describe, expect, it } from "vitest";
import { drawTeamsByLevel, type DrawPlayer } from "./draw-teams";

function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function playersOf(ranks: number[]): DrawPlayer[] {
  return ranks.map((levelRank, index) => ({ id: `p${index}`, levelRank }));
}

function sizes(assign: Record<string, number>, teamCount = 4) {
  return Array.from({ length: teamCount }, (_, index) => Object.values(assign).filter((slot) => slot === index + 1).length);
}

describe("sorteio por nível", () => {
  it("espalha cada nível e deixa os times do mesmo tamanho", () => {
    const assign = drawTeamsByLevel(playersOf([6, 6, 6, 6, 1, 1, 1, 1]), 4, rng(1));
    expect(Object.keys(assign)).toHaveLength(8);
    expect(sizes(assign).every((size) => size === 2)).toBe(true);
    for (let slot = 1; slot <= 4; slot += 1) {
      const ranks = Object.entries(assign)
        .filter(([, team]) => team === slot)
        .map(([id]) => Number(id.slice(1)) < 4 ? 6 : 1);
      expect(ranks.sort()).toEqual([1, 6]);
    }
  });

  it("aceita uma sobra e continua equilibrado", () => {
    const assign = drawTeamsByLevel(playersOf([5, 5, 4, 3, 3, 2, 1]), 4, rng(7));
    const counted = sizes(assign);
    expect(Math.max(...counted) - Math.min(...counted)).toBeLessThanOrEqual(1);
    expect(Object.values(assign).every((slot) => slot >= 1 && slot <= 4)).toBe(true);
  });

  it("muda o sorteio quando o acaso muda", () => {
    const roster = playersOf([6, 5, 5, 4, 4, 3, 2, 1]);
    const first = drawTeamsByLevel(roster, 4, rng(1));
    const second = drawTeamsByLevel(roster, 4, rng(99));
    expect(first).not.toEqual(second);
  });
});
