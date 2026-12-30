import { arena } from "./arena.mjs";
import { DatabaseSync } from "node:sqlite";
import { board } from "./board.mjs";
import { rooms } from "./rooms.mjs";
import express from "express";
import { createServer } from "node:http";
const app = express(),
  http = createServer(app);
const hosted =
  (process.env.RENDER || process.env.NODE_ENV === "production") &&
  !process.argv.includes("--check");
const origins = new Set(
  [process.env.PUBLIC_ORIGIN, process.env.RENDER_EXTERNAL_URL]
    .filter(Boolean)
    .map((value) => {
      const url = new URL(value);
      if (
        url.href !== url.origin + "/" ||
        (url.protocol !== "https:" &&
          (hosted ||
            url.protocol !== "http:" ||
            !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
      )
        throw Error("Expected an HTTPS frontend origin");
      return url.origin;
    }),
);
if (hosted && (!origins.size || !process.env.DB_PATH))
  throw Error("Set PUBLIC_ORIGIN and DB_PATH for production");
function allowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (origins.size) return origins.has(origin);
  return ["http://", "https://"].some((s) => origin === s + req.headers.host);
}
function cors(req, res, next) {
  if (!allowed(req)) {
    res.writeHead(403);
    res.end();
    return;
  }
  res.setHeader("Vary", "Origin");
  if (req.headers.origin) {
    res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, X-Arena, X-Player",
    );
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  }
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  next();
}
app.use(cors);
app.get("/healthz", (_, res) => res.send("ok"));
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
const io = rooms(http, board(app, db), {
  allowRequest: (req, done) => done(null, allowed(req)),
});
io.engine.use(cors);
const live = io.of("/arena");
live.on("connection", (socket) => {
  socket.on("watch", (code) => {
    if (
      typeof code === "string" &&
      /^(?:[A-F0-9]{8}(?:[A-F0-9]{2})?|[A-F0-9]{32})$/.test(code)
    )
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
