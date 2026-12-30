import { backend, apiFetch } from "./backend";
import { endlessBest, beginCasual, type Casual } from "./platform/casual";
import { adapters } from "./platform/adapters";
import { stormLine } from "./platform/arcadeRules";
import { records, activate, changes, type Guest } from "./platform/guest";
import { rockfall } from "./rockfall";
import { create } from "zustand";
import { io } from "socket.io-client";
import {
  player,
  rocks,
  physics,
  step,
  clamp,
  empty,
  score,
  awards,
  type P,
} from "./game";
const query = new URLSearchParams(location.search).get("room") || "";
export const useUI = create(() => ({
  page: query ? "Join Room" : "",
  mode: "menu",
  code: query,
  id: "solo",
  host: "",
  msg: "",
  name: records().getItem("name") || "Scout",
  color: 0,
  t: -3,
  tick: 0,
  quality: localStorage.quality || "Medium",
  sense: 1,
  shake: true,
  paused: false,
}));
export const set = useUI.setState,
  get = useUI.getState;
// A profile created in either event flow must also update already-loaded games.
export function switchProfile(profile: Guest | null) {
  activate(profile);
  set({ name: profile?.name ?? localStorage.getItem("name") ?? "Scout" });
  changes.postMessage("changed");
}
export const sim = {
  players: [player()],
  taken: [] as number[],
  t: -3,
  focus: player(),
  camera: [0, 0.36, 9.4],
  watch: 0,
  stream: rockfall(0, rocks),
  shake: 0,
};
let run: Casual | undefined;
export const ascent = {
  best: 0,
  summits: 0,
  elapsed: 0,
  bank: 0,
  falls: 0,
  crystals: 0,
  storm: false,
};
function resetRun() {
  run?.dispose();
  run = undefined;
  Object.assign(ascent, {
    best: endlessBest("skybound"),
    summits: 0,
    elapsed: 0,
    bank: 0,
    falls: 0,
    crystals: 0,
    storm: false,
  });
}
const tape: { p: P; t: number; taken: number[] }[] = [];
let cursor = 0;
export function replay() {
  if (!tape.length) return;
  cursor = 0;
  sim.camera = [0, 0.36, 9.4];
  set({ mode: "replay" });
}
const env = physics(),
  keys = new Set<string>();
const sock = io(backend("/"), {
  withCredentials: true,
  forceNew: true,
  autoConnect: false,
});
let noticeTimer = 0,
  prev = 0,
  acc = 0,
  last = 0;
export function notice(msg: string) {
  set({ msg });
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => set({ msg: "" }), 2400);
}
const pad = new Map<number, string>();
export function steer(pointer: number, direction?: string) {
  if (direction) pad.set(pointer, direction);
  else pad.delete(pointer);
}
let drag: { id: number; x: number; y: number } | undefined;
export function clearControls() {
  drag = undefined;
  keys.clear();
  pad.clear();
}
export function page(page: string) {
  clearControls();
  const paused = !!page && ["solo", "practice", "endless"].includes(get().mode);
  if (paused && run?.phase === "running") run.pause();
  if (!paused && run?.phase === "paused") run.resume();
  set({ page, paused });
}
export function home() {
  resetRun();
  sock.emit("leave");
  sock.disconnect();
  page("");
  set({ mode: "menu", id: "solo", host: "", code: "" });
  history.replaceState(null, "", "/");
}
export function solo(practice = false, endless = false) {
  resetRun();
  tape.length = 0;
  sim.watch = 0;
  sim.stream = rockfall(crypto.getRandomValues(new Uint32Array(1))[0], rocks);
  run = beginCasual(
    "skybound",
    endless ? "endless-arcade" : practice ? "practice" : "challenge",
    sim.stream.seed,
  );
  const { name, color } = get();
  sim.players = [player("solo", name || "Scout", color)];
  sim.focus = sim.players[0];
  sim.t = practice ? 0 : -3;
  sim.taken = [];
  sim.camera = [0, 0.36, 9.4];
  acc = 0;
  prev = performance.now();
  page("");
  set({ mode: endless ? "endless" : practice ? "practice" : "solo", t: sim.t });
}
export function enter(join: boolean) {
  if (join && !get().code.trim()) return notice("Enter the six-digit code");
  records().setItem("name", get().name);
  sock.connect();
  sock.emit("enter", { code: join ? get().code : "", name: get().name });
}
let ticket: any;
sock.on("identity", (v) => {
  ticket = v;
  set({ id: v.id, code: v.code });
});
sock.on("connect", () => {
  if (get().host) sock.emit("enter", ticket);
});
sock.on("disconnect", () => {
  if (get().host) notice("Connection lost");
});
sock.on("connect_error", () => {
  if (!get().host) sock.disconnect();
  notice("Server unavailable");
});
sock.on("notice", notice);
function record() {
  const p = sim.players.find((p) => p.id === get().id);
  if (!p) return;
  const key = "best:" + p.name;
  records().setItem(
    key,
    String(Math.max(score(p), Number(records().getItem(key) || 0))),
  );
  records().setItem(
    "badges:" + p.name,
    JSON.stringify([
      ...new Set([
        ...JSON.parse(records().getItem("badges:" + p.name) || "[]"),
        ...awards(p),
      ]),
    ]),
  );
}
sock.on("room", (r) => {
  const changed = get().mode !== r.phase;
  if (r.seed && sim.stream.seed !== r.seed)
    sim.stream = rockfall(r.seed, rocks);
  sim.players = r.players;
  sim.t = r.t;
  sim.taken = r.taken;
  if (changed && r.phase === "lobby") resetRun();
  if (changed && r.phase === "race") {
    resetRun();
    run = beginCasual("skybound", "team", r.seed ?? 0);
  }
  const racer = sim.players.find((p) => p.id === get().id);
  if (racer && run?.config.mode === "team" && r.t >= 0) {
    if (run.phase === "ready") run.start();
    const shot = adapters.skybound(
      racer,
      Math.min(60, racer.finish || racer.out || r.t),
      score(racer),
    );
    run.advance(shot);
    if (r.phase === "results")
      run.finish(
        shot,
        racer.finish ? "completed" : racer.out ? "eliminated" : "deadline",
      );
  }
  if (changed) {
    sim.focus = sim.players.find((p) => p.id === get().id) || sim.players[0];
    page("");
    sim.camera = [0, 0.36, 9.4];
    sim.watch = 0;
    if (r.phase === "results") record();
  }
  set({ mode: r.phase, host: r.host, t: r.t, tick: get().tick + 1 });
});
export function send(action: string) {
  sock.emit(action, get().color);
}
window.onkeydown = (e) => {
  if (get().mode === "official" && ["Escape", "Tab"].includes(e.code)) return;
  if (
    document.querySelector(
      ".cloudrush-landing, .cf, .cp, .cs, .cup, .arena, .heat-play:not([data-game=skybound]), dialog[open]",
    )
  )
    return;
  if (e.code === "Escape") {
    page(get().page ? "" : "Settings");
    return;
  }
  if (get().page || e.target instanceof HTMLInputElement) return;
  if (e.code.startsWith("Arrow")) {
    e.preventDefault();
    keys.add(e.code);
  } else if (!e.repeat) keys.add(e.code);
  if (e.code === "Tab") {
    e.preventDefault();
    sim.watch++;
  }
};
window.onkeyup = (e) => {
  if (!["KeyR", "Space", "KeyF"].includes(e.code)) keys.delete(e.code);
};
window.onblur = clearControls;
export const orbitControls: React.HTMLAttributes<HTMLDivElement> = {
  onPointerDown(e) {
    if (e.button !== 0 || drag || get().page) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  },
  onPointerMove(e) {
    if (!drag || drag.id !== e.pointerId) return;
    if (!(e.buttons & 1)) {
      drag = undefined;
      return;
    }
    const scale = get().sense * 0.004;
    sim.camera[0] -= (e.clientX - drag.x) * scale;
    sim.camera[1] = clamp(
      sim.camera[1] + (e.clientY - drag.y) * scale,
      -0.6,
      1.5,
    );
    drag.x = e.clientX;
    drag.y = e.clientY;
  },
  onPointerUp: finishDrag,
  onPointerCancel: finishDrag,
  onLostPointerCapture: finishDrag,
  onDoubleClick() {
    sim.camera.splice(0, 3, 0, 0.36, 9.4);
  },
  onWheel(e) {
    sim.camera[2] = clamp(sim.camera[2] + e.deltaY * 0.005, 4, 13);
  },
};
function finishDrag(e: React.PointerEvent<HTMLDivElement>) {
  if (drag?.id === e.pointerId) drag = undefined;
}
export function input() {
  const buttons = [...pad.values()];
  const pressed = (letter: string, direction: string) =>
    Number(
      keys.has("Key" + letter) ||
        keys.has("Arrow" + direction) ||
        buttons.includes(direction),
    );
  const a = sim.camera[0],
    h = pressed("D", "Right") - pressed("A", "Left"),
    v = pressed("S", "Down") - pressed("W", "Up");
  return {
    ...empty,
    x: h * Math.cos(a) + v * Math.sin(a),
    z: v * Math.cos(a) - h * Math.sin(a),
    j: keys.delete("Space"),
    s: keys.has("ShiftLeft") || keys.has("ShiftRight"),
    e: keys.has("KeyE") || buttons.includes("Up") || keys.has("ArrowUp"),
    r: keys.delete("KeyR"),
    f: keys.delete("KeyF"),
  };
}
export function frame() {
  const now = performance.now(),
    dt = (now - prev) * 0.001;
  prev = now;
  const { mode, paused, id } = get();
  const me = sim.players.find((p) => p.id === id) || sim.players[0];
  if (!me) return;
  const rest = sim.players.filter((p) => !p.finish && !p.out);
  sim.focus =
    (me.out || (me.finish && sim.watch)) && rest.length
      ? rest[(me.out ? sim.watch : sim.watch - 1) % rest.length]
      : me;
  if (mode === "replay") {
    cursor += dt * 20;
    const shot = tape[Math.floor(cursor)];
    if (!shot) {
      sim.players = [tape.at(-1)!.p];
      set({ mode: "results" });
      return;
    }
    sim.players = [shot.p];
    sim.focus = shot.p;
    sim.taken = shot.taken;
    set({ t: shot.t });
    return;
  }
  if (mode === "race") {
    if (!me.out && now - last >= 49 && sock.connected) {
      last = now;
      sock.volatile.emit("input", input());
    }
    return;
  }
  if (paused || !["solo", "practice", "endless"].includes(mode)) return;
  acc += dt;
  while (acc >= 1 / 60) {
    acc -= 1 / 60;
    sim.t += 1 / 60;
    if (sim.t >= 0 && run?.phase === "ready") run.start();
    const k = input();
    step(
      me,
      k,
      1 / 60,
      env,
      mode === "practice" ? sim.t % 60 : sim.t,
      sim.taken,
      sim.stream,
      mode === "endless",
    );
    if (mode === "endless" && me.finish) {
      ascent.bank += score(me);
      ascent.elapsed += sim.t;
      ascent.summits++;
      ascent.crystals += me.crystals;
      ascent.falls += me.falls;
      sim.t = 0;
      sim.taken = [];
      sim.stream = rockfall((sim.stream.seed + 0x9e3779b9) >>> 0, rocks);
      Object.assign(me, player("solo", me.name, me.color));
      notice("Summit " + ascent.summits + " cleared · Faster storm!");
    }
    if (
      mode === "endless" &&
      !me.out &&
      me.y <= stormLine(ascent.summits, sim.t) &&
      sim.t >= 6
    ) {
      ascent.storm = true;
      me.out = sim.t;
    }
    const shot = adapters.skybound(
      me,
      ascent.elapsed + (mode === "solo" ? Math.min(60, sim.t) : sim.t),
      ascent.bank + score(me),
      ascent.summits,
      ascent.crystals,
    );
    shot.metrics.falls += ascent.falls;
    run?.advance(shot);
    if (
      mode === "solo" &&
      ((sim.t >= 0 && sim.t >= tape.length * 0.1) || me.finish || me.out)
    )
      tape.push({ p: { ...me }, t: sim.t, taken: [...sim.taken] });
    if (me.out || me.finish || (sim.t >= 60 && mode === "solo")) {
      run?.finish(
        shot,
        me.out ? "eliminated" : me.finish ? "completed" : "deadline",
        mode === "solo" ? tape.length : undefined,
      );
      if (mode === "endless") {
        page("");
        set({ mode: "endlessOver", t: sim.t });
        return;
      }
      if (mode === "practice") {
        page("");
        set({ mode: "practiceOver", t: sim.t });
        return;
      }
      record();
      apiFetch("/solo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(me),
      }).catch(() => notice("Offline • best saved on this device"));
      page("");
      set({ mode: "results", t: sim.t });
      return;
    }
  }
  if (now - last > 45) {
    last = now;
    set({ t: sim.t, tick: get().tick + 1 });
  }
}
