export type Profile={coins:number;best:number;skin:number;owned:number};
const key = "cloudslice.profile.v1";
export function profile(storage: Storage = localStorage): Profile {
  const raw = storage.getItem(key);
  if(raw){
    const {coins,skin,owned,best,pending}=JSON.parse(raw)
    // Roll an unclaimed legacy level into the wallet exactly once.
    const wallet={coins,skin,owned,best}
    if(pending)return save({...wallet,coins:coins+pending.result+pending.coins},storage)
    return wallet
  }
  return {
        coins: Number(storage.sliceCoins) || 0,
        best: Number(storage.sliceBest) || 0,
        skin: Number(storage.sliceSkin) || 0,
        owned: Number(storage.sliceOwned) || 1,
      };
}
export function save(p: Profile, storage: Storage = localStorage) {
  storage.setItem(key, JSON.stringify(p));
  return p;
}
