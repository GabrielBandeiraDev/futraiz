const LEVELS: [number, number, number][] = [
  [6, 22, 16],
  [5, 14, 10],
  [4, 8, 6],
  [3, 4, 3],
  [2, 2, 1],
  [1, 0, 0],
];

export function levelRank(goals: number, assists: number) {
  for (const [rank, minGoals, minAssists] of LEVELS) {
    if (goals >= minGoals && assists >= minAssists) return rank;
  }
  return 1;
}

const RAW: [string, number, number][] = [
  ["Renan", 20, 8],
  ["Daniel", 10, 6],
  ["Vinícius", 9, 9],
  ["GIU", 8, 7],
  ["Estevão", 8, 3],
  ["Lúcio", 8, 1],
  ["Maike", 6, 5],
  ["João Valois", 5, 6],
  ["Guilherme", 5, 3],
  ["Johnny", 4, 5],
  ["Elivelton", 4, 3],
  ["Gabriel", 4, 3],
  ["Lucas", 4, 2],
  ["Flávio", 3, 1],
  ["JV", 3, 1],
  ["Mateus", 3, 0],
  ["Tchu", 2, 1],
  ["Leandro", 2, 1],
  ["Abraão", 2, 1],
  ["Azevedo", 2, 1],
  ["Isaías", 2, 1],
  ["Daniel S", 2, 1],
  ["Pedro", 2, 0],
  ["VG", 2, 0],
  ["Ryan", 1, 1],
  ["Pedrinho", 1, 1],
  ["Marco Aurélio", 1, 0],
  ["Érik", 1, 0],
  ["Roberto", 0, 2],
  ["Vitinho", 0, 1],
  ["Guilherme Marinho", 0, 1],
  ["Esdras", 0, 0],
  ["Thadeu", 0, 0],
];

export const ROSTER_VERSION = "1";

export const ROSTER = RAW.map(([name, goals, assists], index) => ({
  id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  name,
  nickname: name,
  goals,
  assists,
  levelRank: levelRank(goals, assists),
  order: index + 1,
}));
