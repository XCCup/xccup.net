import { Op } from "sequelize";
import { ROLE } from "../constants/user-constants";
import { readClient } from "../helper/readClient";
import { scoreLiveFlight } from "../igc/liveScore";
import config from "../config/env-config";
import logger from "../config/logger";
import db from "../db";

type Fix = {
  timestamp: number; // Unix seconds
  lat: number;
  lon: number;
  altitude?: number;
};

type Flight = {
  id: string;
  name: string;
  distance?: number;
  fixes: Fix[];
};

const MAX_FIX_AGE = 30 * 60;
const SAMPLE_SECONDS = 10;
const CACHE_MS = 10 * 60_000;
const SCORE_BUDGET_MS = 30_000;

let flights: Flight[] = [];
let expiry: NodeJS.Timeout | undefined;
let revision = 0;
let nextPilot = 0;

function getActive() {
  const now = Date.now();
  return flights.filter(
    ({ fixes }) => fixes[fixes.length - 1].timestamp > now / 1000 - MAX_FIX_AGE
  );
}

function getActiveDistances() {
  return getActive().map(({ id, name, distance, fixes }) => ({
    id,
    user: { fullName: name },
    flightDistance: distance,
    isLive: true,
    track: sample(fixes, 60).map(({ lat, lon, timestamp }) => ({
      lat,
      long: lon,
      timestamp: timestamp * 1000,
    })),
  }));
}

// Never re-publish an old opt-in from a fetch that was already running.
function removePilot(id: string) {
  revision++;
  flights = flights.filter((flight) => flight.id !== id);
}

function sample(fixes: Fix[], seconds: number) {
  let last = -Infinity;
  return fixes.filter(({ timestamp }, index) => {
    if (timestamp - last < seconds && index !== fixes.length - 1) return false;
    last = timestamp;
    return true;
  });
}

function parseFixes(raw: unknown, address: string, sampled: boolean): Fix[] {
  if (!Array.isArray(raw)) return [];
  const now = Date.now() / 1000;
  const fixes: Fix[] = [];
  for (const point of raw) {
    if (!point || point.address !== address) continue;
    const { lat, lon, altitude } = point;
    // PostgreSQL may return EXTRACT(EPOCH ...) as a decimal string.
    const timestamp = Number(point.timestamp);
    if (
      !Number.isFinite(lat) ||
      Math.abs(lat) > 90 ||
      !Number.isFinite(lon) ||
      Math.abs(lon) > 180 ||
      !Number.isFinite(timestamp) ||
      timestamp < now - 86400 ||
      timestamp > now + 60
    )
      continue;
    fixes.push({
      lat,
      lon,
      timestamp,
      altitude: Number.isFinite(altitude) ? altitude : undefined,
    });
  }
  fixes.sort((a, b) => a.timestamp - b.timestamp);
  if (!fixes.length || fixes[fixes.length - 1].timestamp <= now - MAX_FIX_AGE)
    return [];
  // Older OGN instances ignore query parameters. Only resample their raw feed.
  return sampled ? fixes : sample(fixes, SAMPLE_SECONDS);
}

function sameScoreInput(previous: Fix[], current: Fix[]) {
  // The solver only consumes time and coordinates. Earlier fixes can be
  // corrected without changing the last timestamp or the number of fixes.
  return (
    previous.length === current.length &&
    current.every(
      (fix, i) =>
        fix.timestamp === previous[i].timestamp &&
        fix.lat === previous[i].lat &&
        fix.lon === previous[i].lon
    )
  );
}

async function fetchFlights(): Promise<Flight[]> {
  const users = await db.User.findAll({
    where: {
      flarmId: { [Op.not]: null },
      role: { [Op.notIn]: [ROLE.INACTIVE, ROLE.DELETED] },
    },
    attributes: ["id", "flarmId", "firstName", "lastName"],
  });

  // A shared device can't be safely attributed to either pilot.
  const pilots = new Map<string, { id: string; name: string } | null>();
  for (const user of users) {
    const address = user.flarmId?.trim().toUpperCase();
    if (!address || !/^[0-9A-F]{6}$/.test(address)) continue;
    pilots.set(
      address,
      pilots.has(address)
        ? null
        : {
            id: user.id,
            name: [user.firstName, user.lastName].filter(Boolean).join(" "),
          }
    );
  }
  const addresses = [...pilots.keys()].filter((address) => pilots.get(address));
  if (!addresses.length) return [];

  const { data } = await readClient.get<{
    tracks: Record<string, unknown>;
    sampleSeconds?: number;
  }>(`${config.get("flarmUrl")}/${addresses.join(",")}`, {
    params: { sampleSeconds: SAMPLE_SECONDS, includeDistances: false },
    headers: { "API-Key": config.get("flarmApiKey") },
    maxRedirects: 0,
    timeout: 10_000,
    signal: AbortSignal.timeout(20_000),
  });
  if (
    !data?.tracks ||
    typeof data.tracks !== "object" ||
    Array.isArray(data.tracks)
  ) {
    throw new Error("Invalid FLARM response");
  }
  const active: Flight[] = [];
  for (const [address, pilot] of pilots) {
    if (!pilot) continue;
    const fixes = parseFixes(
      data.tracks[address],
      address,
      data.sampleSeconds === SAMPLE_SECONDS
    );
    if (fixes.length) active.push({ ...pilot, fixes });
  }
  return active;
}

async function refresh() {
  const startRevision = revision;
  let active: Flight[];
  try {
    active = await fetchFlights();
  } catch (error) {
    // Axios errors can include the secret header and the full device list.
    const status = (error as { response?: { status?: number } })?.response
      ?.status;
    logger.warn(`LT: FLARM refresh failed (HTTP ${status ?? "unavailable"})`);
    return;
  }
  if (revision !== startRevision) return;

  const scoring = config.get("liveScoringEnabled");
  if (scoring) {
    const previous = new Map(flights.map((flight) => [flight.id, flight]));
    for (const flight of active) {
      const old = previous.get(flight.id);
      if (
        old?.distance !== undefined &&
        sameScoreInput(old.fixes, flight.fixes)
      ) {
        flight.distance = old.distance;
      }
    }
  }

  // Publish positions before doing any CPU work. Only enrich these objects,
  // never write a completed score back into a newer snapshot.
  flights = active;
  clearTimeout(expiry);
  expiry = setTimeout(() => {
    flights = [];
  }, CACHE_MS).unref();
  if (!scoring) return;

  // Resume where the last busy minute stopped, so pilots late in the list
  // also get a chance to score. Keep the published map order unchanged.
  const eligible = active.filter(
    (flight) => flight.distance === undefined && flight.fixes.length >= 8
  );
  const deadline = Date.now() + SCORE_BUDGET_MS;
  for (let i = 0; i < eligible.length; i++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const flight = eligible[nextPilot % eligible.length];
    nextPilot = (nextPilot + 1) % eligible.length;
    try {
      flight.distance = await scoreLiveFlight(
        flight.fixes,
        Math.min(3000, remaining)
      );
    } catch {
      logger.warn("LT: Live score unavailable, keeping positions");
    }
  }
}

const service = { getActive, getActiveDistances, removePilot, refresh };
module.exports = service;
export default service;
