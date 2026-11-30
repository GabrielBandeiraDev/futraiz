export const DAY_TONES = [
  { slot: 1, name: "Amarelo", bar: "bg-card-yellow", border: "border-card-yellow", wash: "bg-card-yellow/15" },
  { slot: 2, name: "Verde", bar: "bg-grass", border: "border-grass", wash: "bg-grass/15" },
  { slot: 3, name: "Branco", bar: "bg-cream", border: "border-cream", wash: "bg-cream/10" },
  { slot: 4, name: "Vermelho", bar: "bg-card-red", border: "border-card-red", wash: "bg-card-red/15" },
] as const;

export function dayTone(slot: number) {
  const tone = DAY_TONES.find((item) => item.slot === slot);
  const fallback = DAY_TONES[0];
  if (tone) return tone;
  if (!fallback) throw new Error("Times do dia sem cor");
  return fallback;
}
