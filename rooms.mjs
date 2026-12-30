import { rockfall } from "./src/rockfall.ts";
import { Server } from "socket.io";
import {
  rocks,
  player,
  empty,
  physics,
  step,
  rescue,
  clamp,
} from "./src/game.ts";
import { randomUUID, randomInt } from "node:crypto";
export function rooms(http, save, options = {}) {
  const io = new Server(http, { ...options, maxHttpBufferSize: 4096 }),
    all = new Map(),
    env = physics();
  const snapshot = (r) => ({
    code: r.code,
    seed: r.stream?.seed,
    phase: r.phase,
    host: r.members[0]?.p.id,
    players: r.members.map((m) => ({
      ...m.p,
      connected: !!m.sock,
      ready: m.ready,
    })),
    taken: r.taken,
    t: r.start ? (r.frame ? r.frame / 60 : (Date.now() - r.start) / 1000) : 0,
  });
  const push = (r) => io.to(r.code).emit("room", snapshot(r));
  function reset(r) {
    r.phase = "lobby";
    r.stream = undefined;
    r.start = 0;
    r.taken = [];
    r.used = [];
    r.members.forEach((m) => {
      m.ready = false;
      m.input = { ...empty };
      m.p = player(m.p.id, m.p.name, m.p.color);
    });
  }
  io.on("connection", (sock) => {
    let r, m;
    const error = (msg) => sock.emit("notice", msg);
    sock.on("enter", (data = {}) => {
      if (m || !data) return;
      let code = String(data.code || "")
        .trim()
        .toUpperCase();
      if (!code) {
        do {
          code = randomInt(100000, 1000000).toString();
        } while (all.has(code));
        all.set(code, {
          code,
          members: [],
          phase: "lobby",
          taken: [],
          used: [],
        });
      }
      const room = all.get(code);
      if (!room) return error("Room not found");
      let member = room.members.find((a) => a.token === data.token && !a.sock);
      if (!member) {
        if (room.phase !== "lobby")
          return error("Climb in progress. Join after the round.");
        if (room.members.length >= 4) return error("Room is full");
        let name =
          String(data.name || "Scout")
            .trim()
            .slice(0, 14) || "Scout";
        while (
          room.members.some(
            (a) => a.p.name.toLowerCase() === name.toLowerCase(),
          )
        )
          name += "2";
        member = {
          token: randomUUID(),
          p: player(randomUUID(), name, room.members.length),
          input: { ...empty },
          ready: false,
        };
        room.members.push(member);
      }
      r = room;
      m = member;
      m.sock = sock;
      sock.join(code);
      sock.emit("identity", { id: m.p.id, token: m.token, code });
      push(r);
    });
    sock.on("ready", (color) => {
      if (!m || r.phase !== "lobby") return;
      if (Number.isInteger(color) && color >= 0 && color < 4) m.p.color = color;
      m.ready = !m.ready;
      push(r);
    });
    sock.on("start", () => {
      if (
        !m ||
        r.members[0] !== m ||
        r.phase !== "lobby" ||
        r.members.length < 2 ||
        !r.members.every((a) => a.ready && a.sock)
      )
        return error("Everyone must be ready • 2–4 climbers");
      r.phase = "race";
      r.start = Date.now() + 3000;
      r.frame = 0;
      r.stream = rockfall(randomInt(1, 2147483647), rocks);
      r.members.forEach((a, i) => {
        a.p.x += i * 0.65;
      });
      push(r);
    });
    sock.on("again", () => {
      if (m && r.phase === "results" && r.members[0] === m) {
        reset(r);
        push(r);
      }
    });
    sock.on("input", (k) => {
      if (!m || r.phase !== "race" || Date.now() < r.start || !k) return;
      for (const axis of ["x", "z"])
        m.input[axis] = Number.isFinite(k[axis]) ? clamp(k[axis], -1, 1) : 0;
      for (const key of ["e", "s", "r", "f", "j"]) m.input[key] = !!k[key];
      m.last = Date.now();
    });
    function leave(immediate) {
      if (!m) return;
      m.sock = null;
      m.ready = false;
      m.left = immediate ? 0 : Date.now();
      m.input = { ...empty };
      r.members.sort((a, b) => Number(!!b.sock) - Number(!!a.sock));
      push(r);
      m = null;
    }
    sock.on("leave", () => {
      if (m) {
        sock.leave(r.code);
        leave(true);
      }
    });
    sock.on("disconnect", () => leave(false));
  });
  setInterval(() => {
    for (const r of all.values()) {
      const now = Date.now();
      const n = r.members.length;
      r.members = r.members.filter((a) => a.sock || now - a.left < 15000);
      if (!r.members.length) {
        all.delete(r.code);
        continue;
      }
      if (n !== r.members.length) push(r);
      if (r.phase === "results" && now - r.ended > 45000) {
        reset(r);
        push(r);
      }
      if (r.phase !== "race") continue;
      const limit = Math.min(3600, Math.floor((now - r.start) * 0.06));
      while (r.frame < limit) {
        const t = ++r.frame / 60;
        for (const a of r.members) {
          const k = now - a.last < 400 ? a.input : { ...empty };
          step(a.p, k, 1 / 60, env, t, r.taken, r.stream);
          if (k.r)
            for (const b of r.members)
              if (b.sock && rescue(a.p, b.p, t, r.used)) {
                io.to(r.code).emit(
                  "notice",
                  a.p.name + " rescued " + b.p.name + "!",
                );
                break;
              }
          k.j = k.r = k.f = false;
        }
      }
      if (limit === 3600 || r.members.every((a) => a.p.finish || a.p.out)) {
        r.phase = "results";
        r.ended = now;
        r.members.forEach((a) => save(a.p, "team"));
      }
      push(r);
    }
  }, 50);
  return io;
}
