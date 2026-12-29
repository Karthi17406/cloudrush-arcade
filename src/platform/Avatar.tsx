import type { Guest } from "./guest";
export const colors = [
  "#48caff",
  "#77f6ca",
  "#f9ca58",
  "#ff7995",
  "#b397ff",
  "#f4faff",
];
export const names = ["Lynx", "Comet", "Manta", "Rook"];
const masks = [
  "M8 7L23 16H41L56 7L52 43L32 57L12 43Z",
  "M3 28L18 26L7 12L34 18L26 4Q60 16 57 37Q52 60 25 54Z",
  "M2 10L32 23L62 10L52 37L39 43L32 59L25 43L12 37Z",
  "M9 10H19V19H27V10H37V19H45V10H55L51 46L32 56L13 46Z",
];
export function Avatar({ avatar, color }: Pick<Guest, "avatar" | "color">) {
  return (
    <svg width="54" height="54" viewBox="0 0 64 64" aria-hidden>
      <path fill={colors[color]} d={masks[avatar]} />
      <path fill="#061630" d="M14 27L32 32L50 27L45 40L32 44L19 40Z" />
      <path fill="white" d="M20 32L29 35V38H23ZM44 32L35 35V38H41Z" />
    </svg>
  );
}
