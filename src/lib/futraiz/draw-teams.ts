export type DrawPlayer = { id: string; levelRank: number };

type Pot = { count: number; strength: number; ids: string[] };

/** Reparte os jogadores em times equilibrados: cada nível é embaralhado e vai para o time mais fraco. */
export function drawTeamsByLevel(players: readonly DrawPlayer[], teamCount = 4, random: () => number = Math.random): Record<string, number> {
  if (teamCount < 1 || players.length === 0) return {};
  const pots: Pot[] = Array.from({ length: teamCount }, () => ({ count: 0, strength: 0, ids: [] }));
  const byLevel = new Map<number, DrawPlayer[]>();
  for (const player of players) {
    const group = byLevel.get(player.levelRank) ?? [];
    group.push(player);
    byLevel.set(player.levelRank, group);
  }
  const ranks = [...byLevel.keys()].sort((left, right) => right - left);
  for (const rank of ranks) {
    for (const player of shuffle(byLevel.get(rank) ?? [], random)) {
      const index = weakestPot(pots, random);
      const pot = pots[index];
      if (!pot) continue;
      pot.count += 1;
      pot.strength += rank;
      pot.ids.push(player.id);
    }
  }
  const assign: Record<string, number> = {};
  pots.forEach((pot, index) => {
    for (const id of pot.ids) assign[id] = index + 1;
  });
  return assign;
}

function weakestPot(pots: readonly Pot[], random: () => number) {
  let bestCount = Number.POSITIVE_INFINITY;
  let bestStrength = Number.POSITIVE_INFINITY;
  const tied: number[] = [];
  pots.forEach((pot, index) => {
    const lighter = pot.count < bestCount || (pot.count === bestCount && pot.strength < bestStrength);
    const equal = pot.count === bestCount && pot.strength === bestStrength;
    if (lighter) {
      bestCount = pot.count;
      bestStrength = pot.strength;
      tied.length = 0;
      tied.push(index);
    } else if (equal) tied.push(index);
  });
  const pick = tied[Math.floor(random() * tied.length)];
  return pick ?? 0;
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const next = [...items];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const current = next[index];
    const other = next[swap];
    if (current === undefined || other === undefined) continue;
    next[index] = other;
    next[swap] = current;
  }
  return next;
}
