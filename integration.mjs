import { io } from "socket.io-client";
import assert from "node:assert/strict";
const sockets = [];
function connect() {
  const s = io(process.env.URL || "http://localhost:5175");
  sockets.push(s);
  return s;
}
function until(s, event, test = () => true) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error(event + " timeout")), 13000);
    function receive(r) {
      if (test(r)) {
        clearTimeout(timer);
        s.off(event, receive);
        resolve(r);
      }
    }
    s.on(event, receive);
  });
}
try {
  const a = connect(),
    b = connect();
  a.emit("enter", {});
  const host = await until(a, "identity");
  const code = host.code;
  b.emit("enter", { code });
  const guest = await until(b, "identity");
  a.emit("ready", 1);
  b.emit("ready", 2);
  await until(a, "room", (r) => r.players.every((p) => p.ready));
  a.emit("start");
  const [ra, rb] = await Promise.all(
    [a, b].map((s) => until(s, "room", (r) => r.phase === "race")),
  );
  assert.equal(ra.t, rb.t);
  const c = connect();
  c.emit("enter", { code });
  assert.match(await until(c, "notice"), /progress/);
  let done = false;
  const play = (r) => {
    if (r.t < 0 || done) return;
    const [p, q] = r.players;
    if (p.rescues) {
      done = true;
      return;
    }
    a.emit("input", p.y >= 3.5 ? { r: true } : { e: true, z: -1 });
    b.emit("input", { e: true, z: q.y > 1 ? 0 : -1 });
  };
  a.on("room", play);
  const rescued = await until(a, "room", (r) => r.players[0].rescues === 1);
  assert.equal(rescued.players[1].state, "saved");
  a.off("room", play);
  a.disconnect();
  const migrated = await until(b, "room", (r) => r.host === guest.id);
  assert.equal(migrated.players.length, 2);
  console.log(
    "Synchronized countdown, late join rejection, rescue, host migration passed",
  );
} finally {
  for (const s of sockets) s.disconnect();
}
