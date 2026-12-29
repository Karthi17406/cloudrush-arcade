import { board } from "./board.mjs";
import { rooms } from "./rooms.mjs";
import express from "express";
import { createServer } from "node:http";
const app = express(),
  http = createServer(app);
app.use(express.json({ limit: "4kb" }));
rooms(http, board(app));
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
