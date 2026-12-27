// Reference runs: 2,000 Skybound points 1,500 Cloudfall or 3,000 CloudPulse points earn 1,000 arcade points.
export function arcadePoints(mode: string, score: number) {
  return Math.round(
    (1000 * score) /
      (mode === "cloudpulse"
        ? 3000
        : mode.startsWith("cloudfall")
          ? 1500
          : 2000),
  );
}
