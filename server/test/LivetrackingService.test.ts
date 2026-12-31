import live from "../service/LivetrackingService";
import { scoreLiveFlight } from "../igc/liveScore";
import { readClient } from "../helper/readClient";
import logger from "../config/logger";
import db from "../db";

let mockScoring = true;
jest.mock("../config/env-config", () => ({
  get: (name: string) => {
    if (name === "liveScoringEnabled") return mockScoring;
    if (name === "flarmUrl") return "https://example.test/flarm";
    if (name === "flarmApiKey") return "secret";
  },
}));
jest.mock("../config/logger", () => ({ warn: jest.fn() }));
jest.mock("../db", () => ({ User: { findAll: jest.fn() } }));
jest.mock("../igc/liveScore");
jest.mock("../helper/readClient", () => ({ readClient: { get: jest.fn() } }));

const pilot = {
  id: "pilot",
  flarmId: "abc123",
  firstName: "Live",
  lastName: "Pilot",
};
const findAll = db.User.findAll as jest.Mock;
const get = jest.mocked(readClient.get);
const score = jest.mocked(scoreLiveFlight);

function fixes(address = "ABC123", count = 8) {
  return Array.from({ length: count }, (_, i) => ({
    address,
    timestamp: String(Math.floor(Date.now() / 1000) - 100 + i * 10),
    lat: 50 + i / 1000,
    lon: 7,
    altitude: 450,
  }));
}

beforeEach(() => {
  jest.resetAllMocks();
  live.removePilot("pilot");
  live.removePilot("next");
  mockScoring = true;
  findAll.mockResolvedValue([pilot]);
  get.mockResolvedValue({
    data: { tracks: { ABC123: fixes() }, distances: { ABC123: 999 } },
  });
});
afterEach(() => jest.useRealTimers());

test("publishes positions before scoring and never uses OGN path length as XC distance", async () => {
  let finish!: (distance: number) => void;
  score.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  const pending = live.refresh();
  await new Promise((resolve) => setImmediate(resolve));
  expect(live.getActive()).toMatchObject([{ id: "pilot", name: "Live Pilot" }]);
  expect(live.getActive()[0].distance).toBeUndefined();
  expect(live.getActive()[0].fixes[0]).not.toHaveProperty("address");
  expect(live.getActiveDistances()[0].track.slice(-1)[0].timestamp).toBe(
    live.getActive()[0].fixes.slice(-1)[0].timestamp * 1000
  );
  finish(42.5);
  await pending;
  expect(live.getActiveDistances()[0].flightDistance).toBe(42.5);
});

test("a failed worker leaves the pilot visible and later pilots still score", async () => {
  findAll.mockResolvedValue([
    pilot,
    { ...pilot, id: "next", flarmId: "000001" },
  ]);
  get.mockResolvedValue({
    data: { tracks: { ABC123: fixes(), "000001": fixes("000001") } },
  });
  score.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(45);
  await live.refresh();
  expect(live.getActive().map((f) => f.distance)).toEqual([undefined, 45]);
});

test("scoring can be disabled independently", async () => {
  mockScoring = false;
  await live.refresh();
  expect(score).not.toHaveBeenCalled();
  expect(live.getActive()).toHaveLength(1);
});

test("shows a single valid fix, drops stale, invalid and unrequested positions", async () => {
  const fix = fixes()[0];
  findAll.mockResolvedValue([
    pilot,
    { ...pilot, flarmId: "" },
    { ...pilot, flarmId: "zzzzzz" },
    { ...pilot, flarmId: "AAA111" },
    { ...pilot, flarmId: "AAA111" },
  ]);
  get.mockResolvedValue({
    data: {
      tracks: {
        ABC123: [
          fix,
          { ...fix, lat: 120 },
          null,
          { ...fix, address: "AAA111" },
        ],
        AAA111: fixes("AAA111"),
        BBB111: fixes("BBB111"),
      },
    },
  });
  await live.refresh();
  expect(get).toHaveBeenCalledWith(
    "https://example.test/flarm/ABC123",
    expect.objectContaining({
      params: { sampleSeconds: 10, includeDistances: false },
      headers: { "API-Key": "secret" },
      maxRedirects: 0,
    })
  );
  expect(live.getActive()).toHaveLength(1);
  expect(live.getActive()[0].fixes).toHaveLength(1);
  expect(score).not.toHaveBeenCalled();
  get.mockResolvedValue({
    data: {
      tracks: { ABC123: [{ ...fix, timestamp: Number(fix.timestamp) - 1800 }] },
    },
  });
  await live.refresh();
  expect(live.getActive()).toEqual([]);
});

test("an outage retains a bounded snapshot and does not log request details", async () => {
  jest.useFakeTimers();
  await live.refresh();
  get.mockRejectedValue({
    response: { status: 401 },
    header: "secret",
    url: "ABC123",
  });
  await live.refresh();
  expect(live.getActive()).toHaveLength(1);
  expect(logger.warn).toHaveBeenCalledWith(
    "LT: FLARM refresh failed (HTTP 401)"
  );
  jest.advanceTimersByTime(600_001);
  expect(live.getActive()).toEqual([]);
});

test("opt-out evicts immediately, including when a refresh is in flight", async () => {
  await live.refresh();
  const pending = live.refresh();
  live.removePilot("pilot");
  expect(live.getActive()).toEqual([]);
  await pending;
  expect(live.getActive()).toEqual([]);
});

test("no opted-in pilots means no upstream call", async () => {
  findAll.mockResolvedValue([]);
  await live.refresh();
  expect(get).not.toHaveBeenCalled();
  expect(live.getActive()).toEqual([]);
});

test("a busy minute defers scoring without losing positions or starving later pilots", async () => {
  jest.useFakeTimers();
  findAll.mockResolvedValue([
    pilot,
    { ...pilot, id: "next", flarmId: "000001" },
  ]);
  get.mockResolvedValue({
    data: { tracks: { ABC123: fixes(), "000001": fixes("000001") } },
  });
  score.mockImplementation(async () => {
    jest.advanceTimersByTime(30_000);
    return 32;
  });
  await live.refresh();
  expect(live.getActive().map((f) => f.distance)).toEqual([32, undefined]);
  await live.refresh();
  expect(live.getActive().map((f) => f.distance)).toEqual([32, 32]);
  expect(score).toHaveBeenCalledTimes(2);
});

test("keeps the upstream bucket samples, including close fixes at bucket boundaries", async () => {
  const track = fixes();
  track[0].timestamp = String(Number(track[1].timestamp) - 1);
  get.mockResolvedValue({
    data: { tracks: { ABC123: track }, sampleSeconds: 10, distances: {} },
  });
  await live.refresh();
  expect(live.getActive()[0].fixes).toHaveLength(8);
  expect(score).toHaveBeenCalledTimes(1);

  // An older API can send the unfiltered track for the same request.
  get.mockResolvedValue({ data: { tracks: { ABC123: track } } });
  await live.refresh();
  expect(live.getActive()[0].fixes).toHaveLength(7);
  expect(score).toHaveBeenCalledTimes(1);
});

test("reuses a successful score, refreshes altitude, and rescores corrected or extended tracks", async () => {
  const track = fixes();
  get.mockResolvedValue({
    data: { tracks: { ABC123: track }, sampleSeconds: 10 },
  });
  score
    .mockResolvedValueOnce(0)
    .mockResolvedValueOnce(17)
    .mockResolvedValueOnce(18);
  await live.refresh();
  track[0].altitude = 987;
  await live.refresh();
  expect(live.getActive()[0].fixes[0].altitude).toBe(987);
  expect(live.getActive()[0].distance).toBe(0);
  expect(score).toHaveBeenCalledTimes(1);
  track[2].lon += 0.1;
  await live.refresh();
  expect(live.getActive()[0].distance).toBe(17);
  track.push({
    ...track[7],
    timestamp: String(Number(track[7].timestamp) + 10),
  });
  await live.refresh();
  expect(live.getActive()[0].distance).toBe(18);
  expect(score).toHaveBeenCalledTimes(3);
});

test("retries missing scores and never reuses scores across opt-out", async () => {
  score
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce(22)
    .mockResolvedValueOnce(23);
  await live.refresh();
  await live.refresh();
  expect(live.getActive()[0].distance).toBe(22);
  live.removePilot("pilot");
  await live.refresh();
  expect(live.getActive()[0].distance).toBe(23);
  expect(score).toHaveBeenCalledTimes(3);
});
