import { apiFetch } from "../backend";
// Upload bounded input batches while playing. No replay grows with run length.
export function submission(name: string, report: (text: string) => void) {
  const abort = new AbortController();
  let detached = false,
    finishing = false;
  let pending = 0,
    bits = "",
    at = 0,
    offline = false;
  async function post(path: string, data: object) {
    const response = await apiFetch("/pulse/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
      signal: abort.signal,
    });
    if (!response.ok) throw Error();
    return response.json();
  }
  function fail() {
    offline = true;
    if (!detached && !abort.signal.aborted) report("Local only");
  }
  let queue: Promise<string> = post("start", { name })
    .then((d) => d.id)
    .catch(() => {
      fail();
      return "";
    });
  function send(finish: boolean) {
    if (offline) return;
    if (pending >= 4) {
      fail();
      abort.abort();
      return;
    }
    const batch = { at, bits, finish };
    bits = "";
    at += batch.bits.length;
    pending++;
    queue = queue
      .then(async (id) => {
        if (!id) return "";
        const d = await post("input", { ...batch, id });
        if (finish && !detached) report("Rank #" + d.rank);
        return id;
      })
      .catch(() => {
        fail();
        return "";
      })
      .finally(() => {
        pending--;
      });
  }
  return {
    input(held: boolean) {
      if (!offline) {
        bits += held ? "1" : "0";
        if (bits.length === 600) send(false);
      }
    },
    finish() {
      finishing = true;
      send(true);
    },
    stop() {
      detached = true;
      if (!finishing) abort.abort();
    },
  };
}
