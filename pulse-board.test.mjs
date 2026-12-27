import { test, expect } from "vitest";
import { board } from "./board.mjs";
import { newWave, advance, guide, LENGTH, RATE } from "./src/pulse/wave.ts";
test("incremental verification handles long runs, rejects stale or repeated submissions, ranks by score", () => {
  const handlers = {},
    app = {
      get(path, cb) {
        handlers[path] = cb;
      },
      post(path, cb) {
        handlers[path] = cb;
      },
    };
  board(app, ":memory:");
  const res = {
    status(code) {
      this.code = code;
      return this;
    },
    sendStatus(code) {
      this.code = code;
    },
    json(data) {
      this.value = data;
    },
  };
  const post = (route, body) => handlers["/pulse/" + route]({ body }, res);
  post("start", { name: "Wave" });
  const id = res.value.id,
    s = newWave();
  let bits = "";
  for (let i = 0; i < 1201 * RATE; i++) {
    const held = s.y > guide(s.part, s.x % LENGTH) !== s.part.reversed;
    bits += held ? "1" : "0";
    advance(s, held);
    if (bits.length === 600) {
      post("input", { id, at: i + 1 - bits.length, bits, finish: false });
      bits = "";
    }
  }
  post("input", { id, at: 0, bits: "1", finish: true });
  expect(res.code).toBe(400);
  const payload = {
    id,
    at: s.ticks - bits.length,
    bits,
    finish: true,
    score: 9999999,
  };
  post("input", payload);
  expect(res.code).toBe(201);
  expect(res.value.score).toBe(s.score);
  expect(res.value.rank).toBe(1);
  post("input", payload);
  expect(res.code).toBe(400);
  handlers["/pulse/board"]({}, res);
  expect(res.value[0].ticks).toBe(1201 * RATE);
  handlers["/arcade/points"]({}, res);
  expect(res.value[0].mode).toBe("cloudpulse");
});
