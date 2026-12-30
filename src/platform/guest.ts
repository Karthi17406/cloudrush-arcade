import { apiFetch } from "../backend";
export const changes = new BroadcastChannel("cr-handoff");
export type Guest = { id: string; name: string; avatar: number; color: number };
export let guest: Guest | null = null;
export async function request<T>(path: string, body?: object): Promise<T> {
  const response = await apiFetch("/arena/" + path, {
    cache: "no-store",
    keepalive: path === "runs",
    headers: {
      "X-Arena": "1",
      "Content-Type": "application/json",
      ...(guest ? { "X-Player": guest.id } : {}),
    },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (response.status === 401 && guest) {
    activate(null);
    location.reload();
  }
  if (!response.ok)
    throw Object.assign(Error(data.error || "Arena unavailable"), {
      active: data.active,
    });
  return data;
}
export function clearGuest() {
  for (const key of Object.keys(sessionStorage))
    if (key.startsWith("arena:") || key === "road-nine")
      sessionStorage.removeItem(key);
}
export function activate(player: Guest | null) {
  if (
    sessionStorage.getItem("arena:id") !== player?.id &&
    (guest || player || sessionStorage.getItem("arena:id"))
  )
    clearGuest();
  guest = player;
  if (player) {
    sessionStorage.setItem("arena:id", player.id);
    sessionStorage.setItem("arena:name", player.name);
    sessionStorage.setItem("arena:sliceName", player.name);
  }
}
// Arcade-only records stay in the original browser store. Guest records
// live for the kiosk session only. Verified history lives on the server.
export function records() {
  if (!guest) return localStorage;
  return {
    getItem: (key: string) => sessionStorage.getItem("arena:" + key),
    setItem: (key: string, value: string) =>
      sessionStorage.setItem("arena:" + key, value),
  };
}
