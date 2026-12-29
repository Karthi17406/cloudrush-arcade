import { records } from "../platform/guest";
export type Profile = {
  coins: number;
  best: number;
  skin: number;
  owned: number;
};
const key = "cloudslice.profile.v1";
export function profile(
  storage: Pick<Storage, "getItem" | "setItem"> = records(),
): Profile {
  const raw = storage.getItem(key);
  if (raw) {
    const { coins, skin, owned, best, pending } = JSON.parse(raw);
    // Roll an unclaimed legacy level into the wallet exactly once.
    const wallet = { coins, skin, owned, best };
    if (pending)
      return save(
        { ...wallet, coins: coins + pending.result + pending.coins },
        storage,
      );
    return wallet;
  }
  return {
    coins: Number(storage.getItem("sliceCoins")) || 0,
    best: Number(storage.getItem("sliceBest")) || 0,
    skin: Number(storage.getItem("sliceSkin")) || 0,
    owned: Number(storage.getItem("sliceOwned")) || 1,
  };
}
export function save(
  p: Profile,
  storage: Pick<Storage, "getItem" | "setItem"> = records(),
) {
  storage.setItem(key, JSON.stringify(p));
  return p;
}
