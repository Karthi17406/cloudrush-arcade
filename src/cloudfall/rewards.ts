import type { Run } from "./engine";
export const themes = [
  "Sunset Rush",
  "Arctic Descent",
  "Cloud City",
  "Cosmic Drop",
  "Midnight Circuit",
];
export const skins = [
  ["Glacier", "#15edff"],
  ["Lime", "#9eff59"],
  ["Orchid", "#ff78f8"],
  ["Pearl", "#fffbe9"],
];
export const levels = [0, 10, 25, 50, 100];
export type Profile = {
  coins: number;
  depth: number;
  combo: number;
  skin: number;
  theme: number;
  awards: string[];
};
export function profile(name: string): Profile {
  return (
    JSON.parse(localStorage.getItem("cfProgress:" + name) || "null") ?? {
      coins: 0,
      depth: 0,
      combo: 0,
      skin: 0,
      theme: -1,
      awards: [],
    }
  );
}
export function save(name: string, p: Profile) {
  localStorage.setItem("cfProgress:" + name, JSON.stringify(p));
}
export function reward(p: Profile, s: Run, record: boolean) {
  const achievements = [
    s.cleared >= 10 && "First ten",
    s.cleared >= 50 && "Deep diver",
    s.cleared >= 100 && "Century",
    s.highest >= 5 && "Chain five",
    s.score >= 1000 && "Four digits",
    record && "Record breaker",
  ].filter((a): a is string => !!a && !p.awards.includes(a));
  const news = [...achievements];
  levels.forEach((depth, i) => {
    if (p.depth < depth && s.cleared >= depth) news.push(themes[i]);
  });
  skins.forEach(([title], i) => {
    if (p.coins < i * 20 && p.coins + s.coins >= i * 20)
      news.push(title + " orb");
  });
  p.coins += s.coins;
  p.depth = Math.max(p.depth, s.cleared);
  p.combo = Math.max(p.combo, s.highest);
  p.awards.push(...achievements);
  return news;
}
