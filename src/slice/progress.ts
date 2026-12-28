import type { Run } from "./engine";
export type Receipt = NonNullable<Run["receipt"]> & {
  level: number;
  bonus: boolean;
  coins: number;
};
export type Profile = {
  level: number;
  coins: number;
  best: number;
  skin: number;
  owned: number;
  bonus: boolean;
  pending: Receipt | null;
};
const key = "cloudslice.profile.v1";
export function profile(storage: Storage = localStorage): Profile {
  const raw = storage.getItem(key);
  return raw
    ? JSON.parse(raw)
    : {
        level: 1,
        coins: Number(storage.sliceCoins) || 0,
        best: Number(storage.sliceBest) || 0,
        skin: Number(storage.sliceSkin) || 0,
        owned: Number(storage.sliceOwned) || 1,
        bonus: false,
        pending: null,
      };
}
// The wallet, stage ticket and unclaimed receipt are committed in one write.
export function save(p: Profile, storage: Storage = localStorage) {
  storage.setItem(key, JSON.stringify(p));
  return p;
}
export function complete(p: Profile, s: Run): Profile {
  if (!s.receipt || p.pending || s.level !== p.level) return p;
  return {
    ...p,
    best: Math.max(p.best, s.score),
    pending: { ...s.receipt, level: s.level, bonus: s.bonus, coins: s.coins },
  };
}
export function claim(p: Profile): Profile {
  const r = p.pending;
  if (!r) return p;
  return {
    ...p,
    pending: null,
    coins: p.coins + r.result + r.coins,
    level: p.level + (r.bonus ? 0 : 1),
    bonus: !r.bonus && r.zone === 7,
  };
}
