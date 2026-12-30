import { arena } from "./arena.mjs";
import { DatabaseSync } from "node:sqlite";
import { board } from "./board.mjs";
import { rooms } from "./rooms.mjs";
import express from "express";
import { createServer } from "node:http";
const app = express(),
  http = createServer(app);
const db = new DatabaseSync(process.env.DB_PATH || "skybound.sqlite");
const events = arena(db, (code) => live.to(code).emit("changed"));
app.use("/arena", events);
const ticker = setInterval(() => {
  try {
    events.tickChampionships();
  } catch (error) {
    console.error("Event clock", error);
  }
}, 200);
ticker.unref();
http.on("close", () => clearInterval(ticker));
app.use(express.json({ limit: "4kb" }));
const io = rooms(http, board(app, db));
const live = io.of("/arena");
live.on("connection", (socket) => {
  socket.on("watch", (code) => {
    if (typeof code === "string" && /^[A-F0-9]{8}(?:[A-F0-9]{2})?$/.test(code))
      socket.join(code);
  });
});

if (process.argv.includes("--prod")) app.use(express.static("dist"));
else
  app.use(
    (
      await (
        await import("vite")
      ).createServer({
        server: { middlewareMode: true, hmr: { server: http } },
        appType: "spa",
      })
    ).middlewares,
  );
const check = process.send && process.argv.includes("--check");
if (check) {
  http.once("listening", () => process.send(http.address().port));
  process.once("disconnect", () => process.exit());
}
http.listen(Number(process.env.PORT || 5175), check ? "127.0.0.1" : "0.0.0.0");
