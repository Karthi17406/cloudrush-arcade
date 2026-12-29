import { fork } from "node:child_process";
import { once } from "node:events";

export async function startServer(database = ":memory:") {
  const server = fork("server.mjs", ["--prod", "--check"], {
    env: {
      ...process.env,
      PORT: process.env.CHECK_PORT || "0",
      DB_PATH: database,
    },
  });
  const kill = () => server.kill();
  process.once("exit", kill);
  const exited = once(server, "exit").then(() => process.off("exit", kill));
  async function close() {
    kill();
    await exited;
  }
  try {
    const [port] = await Promise.race([
      once(server, "message", { signal: AbortSignal.timeout(15000) }),
      exited.then(() => {
        throw Error("Server exited before listening");
      }),
    ]);
    return { url: "http://127.0.0.1:" + port, close };
  } catch (error) {
    await close();
    throw error;
  }
}
