// Relative paths keep local tests and combined hosting on the page origin.
export function backend(path: string) {
  const configured = import.meta.env?.VITE_BACKEND_URL;
  if (!configured) return path;
  const url = new URL(configured);
  const local =
    url.protocol === "http:" &&
    location.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((!local && url.protocol !== "https:") || url.href !== url.origin + "/")
    throw Error("VITE_BACKEND_URL must be an HTTPS origin");
  return url.origin + path;
}
export function apiFetch(path: string, init: RequestInit = {}) {
  return fetch(backend(path), { ...init, credentials: "include" });
}
