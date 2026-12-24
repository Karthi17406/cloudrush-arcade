import { io } from "socket.io-client";
import assert from "node:assert/strict";
import { once } from "node:events";
const sockets = [];
function connect() {
  const s = io(process.env.URL || "http://localhost:5175");
  sockets.push(s);
  return s;
}
try {
  const a = connect();
  a.emit("enter", { code: "not-a-code" });
  assert.match((await once(a, "notice"))[0], /not found/);
  a.emit("enter", {});
  const [{ code }] = await once(a, "identity");
  for (let count = 2; count <= 4; count++) {
    const p = connect();
    p.emit("enter", { code });
    const [room] = await once(p, "room");
    assert.equal(room.players.length, count);
    assert.equal(new Set(room.players.map((p) => p.name)).size, count);
  }
  const fifth = connect();
  fifth.emit("enter", { code });
  assert.match((await once(fifth, "notice"))[0], /full/);
  console.log("Invalid code, unique names, 4 slots, fifth denied");
} finally {
  for (const s of sockets) s.disconnect();
}
