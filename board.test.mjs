import { test, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { board } from "./board.mjs";
import { player } from "./src/game.ts";
test("SQLite reopens and separates team from solo scores and daily fastest", () => {
  const file = mkdtempSync(tmpdir() + "/skybound-") + "/test.db";
  let read;
  const app = {
    get(_, cb) {
      read = cb;
    },
    post() {},
  };
  const save = board(app, file);
  save({ ...player(), peak: 84, finish: 46 }, "team");
  save({ ...player(), name: "Second", peak: 84, finish: 44 }, "team");
  save(player(), "solo");
  board(app, file);
  let rows;
  read(
    { query: { mode: "team", fast: "true", daily: "true" } },
    { json: (r) => (rows = r) },
  );
  expect(rows.map((r) => r.name)).toEqual(["Second", "Scout"]);
});
