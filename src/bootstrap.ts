import "./music";
import { changes, activate, request, type Guest } from "./platform/guest";

changes.onmessage = () => location.reload();
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
request<{ player: Guest | null }>("me")
  .then(({ player }) => activate(player))
  .catch(() => activate(null))
  .finally(() => import("./main"));
