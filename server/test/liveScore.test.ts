import { scoreLiveFlight } from "../igc/liveScore";

const fixes = Array.from({ length: 60 }, (_, i) => ({
  timestamp: 1700000000 + i * 10,
  lat: 50 + 0.12 * Math.sin(i / 130) + 0.01 * Math.sin(i / 14),
  lon: 7 + 0.001 * i,
}));

test("the Node worker matches the previous Bun solver on the same track", async () => {
  await expect(scoreLiveFlight(fixes)).resolves.toBeCloseTo(6.84);
});

test("a hung job is terminated and the next job can run", async () => {
  await expect(scoreLiveFlight(fixes, 1)).rejects.toThrow("timed out");
  await expect(scoreLiveFlight(fixes)).resolves.toBeCloseTo(6.84);
});
