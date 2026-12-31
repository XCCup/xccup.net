// Plain JS runs unchanged under ts-node-dev and in the compiled server.
const { parentPort, workerData } = require("node:worker_threads");
const { solver, scoringRules } = require("igc-xc-score");

const fixes = workerData.map(({ timestamp, lat, lon }) => ({
  timestamp,
  latitude: lat,
  longitude: lon,
  valid: true,
}));

const result = solver({ fixes }, scoringRules.XContest, {
  maxcycle: 2000,
  noflight: true,
  invalid: true,
}).next().value;

parentPort.postMessage(result.optimal ? result.scoreInfo?.distance : undefined);
