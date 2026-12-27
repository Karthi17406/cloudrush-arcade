// Reference runs: 2,000 Skybound points or 1,500 Cloudfall points earn 1,000 arcade points.
export function arcadePoints(mode: string, score: number) {
  return Math.round(
    (1000 * score) / (mode.startsWith("cloudfall") ? 1500 : 2000),
  );
}
