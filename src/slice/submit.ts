import { apiFetch } from "../backend";
import type { Run } from "./engine";
export function upload(
  run: Run,
  name: string,
  report: (message: string) => void,
) {
  const controller = new AbortController(),
    signal = controller.signal;
  let at = 0,
    pending = 0,
    failed = false,
    done = false,
    detached = false;
  const buffer: number[] = [];
  function fail() {
    failed = true;
    if (!detached) report("Local only");
  }
  let queue = apiFetch("/cloudslice/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, seed: run.initialSeed }),
    signal,
  })
    .then(async (res) => {
      if (!res.ok) throw Error();
      return (await res.json()).id as string;
    })
    .catch(() => {
      fail();
      return "";
    });
  return {
    push(tap: number) {
      if (failed || done) return;
      buffer.push(tap);
      if (!run.dead && buffer.length < 600) return;
      if (pending >= 4) {
        fail();
        controller.abort();
        return;
      }
      const body = new Int8Array(buffer),
        offset = at,
        finish = !!run.dead;
      at += body.length;
      pending++;
      buffer.length = 0;
      done = finish;
      queue = queue
        .then(async (id) => {
          if (!id) return "";
          const res = await apiFetch(
            "/cloudslice/run?id=" +
              id +
              "&at=" +
              offset +
              "&finish=" +
              Number(finish),
            {
              method: "POST",
              headers: { "Content-Type": "application/octet-stream" },
              body,
              signal,
            },
          );
          if (!res.ok) throw Error();
          if (finish && !detached) report("Rank #" + (await res.json()).rank);
          return id;
        })
        .catch(() => {
          fail();
          return "";
        })
        .finally(() => pending--);
    },
    close() {
      detached = true;
      if (!done) {
        controller.abort();
        void queue
          .then((id) => {
            if (id)
              return apiFetch("/cloudslice/abandon?id=" + id, {
                method: "POST",
              });
          })
          .catch(() => {});
      }
    },
  };
}
