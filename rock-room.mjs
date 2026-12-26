import { io } from "socket.io-client";
import { once } from "node:events";
import assert from "node:assert/strict";
import { rocks } from "./src/game.ts";
import { rockfall, at, contact } from "./src/rockfall.ts";
const url = process.env.URL || "http://localhost:5175";
const a = io(url),
  b = io(url);
function room(s,test){
return new Promise((resolve,reject)=>{
const timer=setTimeout(()=>reject(Error('Room timeout')),30000)
function onRoom(r){if(test(r)){clearTimeout(timer);s.off("room",onRoom);resolve(r)}}
s.on("room",onRoom)
})
}
try {
  a.emit("enter", {});
  const [{ code }] = await once(a, "identity");
  b.emit("enter", { code });
  await once(b, "identity");
  a.emit("ready", 0);
  b.emit("ready", 2);
  await room(a, (r) => r.players.every((p) => p.ready));
  a.emit("start");
  const [r, s] = await Promise.all(
    [a, b].map((sock) => room(sock, (r) => r.phase === "race")),
  );
  assert.equal(r.seed, s.seed);
  const stream = rockfall(r.seed, rocks);
  const target = stream.frames
    .flat()
    .find((k) => k.x < 0 && k.z > -0.8 && k.z < 3.5 && k.y < 1.8);
  assert.ok(target);
  function play({ players, t }) {
    if (t < 0) return;
    const [p, q] = players;
    a.emit("input", { x: (target.x - p.x) * 1.6, z: (target.z - p.z) * 1.6 });
    b.emit("input", { x: -q.x * 1.6, z: p.out ? -1 : 0 });
  }
  a.on("room", play);
  const hit = await room(a, (r) => r.players[0].out > 0);
  const victim = hit.players[0];
  assert.equal(hit.phase, "race");
  assert.ok(at(stream, victim.out).some((k) => contact(victim, k)));
  const later = await room(b, (r) => r.t > victim.out + 1);
  assert.equal(later.players[1].out, 0);
  assert.ok(later.players[1].z < hit.players[1].z - 2);
  assert.deepEqual(later.players[0], victim);
  console.log(
    "Same seed, predicted collision at",
    victim.out,
    "s, frozen victim, second player still moving",
  );
} finally {
  a.disconnect();
  b.disconnect();
}
