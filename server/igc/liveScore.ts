import { Worker } from "node:worker_threads";
import path from "node:path";

type ScoreFix = { timestamp: number; lat: number; lon: number };

// Only the scheduled refresh calls this, sequentially. Wait for exit even
// after a timeout so two solvers can never consume memory at the same time.
export function scoreLiveFlight(fixes: ScoreFix[], timeoutMs = 3000) {
  return new Promise<number | undefined>((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, "liveScoreWorker.js"), {
      workerData: fixes,
      resourceLimits: { maxOldGenerationSizeMb: 128 },
      execArgv: [],
    });
    let distance: number | undefined;
    let failure: Error | undefined;
    const timeout = setTimeout(() => {
      failure = new Error("Live scoring timed out");
      void worker.terminate();
    }, timeoutMs);
    worker.once("message", (value) => {
      if (Number.isFinite(value) && value >= 0 && value < 900) distance = value;
    });
    worker.once("error", (error) => {
      failure =
        error instanceof Error ? error : new Error("Live scorer failed");
    });
    worker.once("exit", (code) => {
      clearTimeout(timeout);
      if (failure || code !== 0)
        reject(failure ?? new Error("Live scorer exited"));
      else resolve(distance);
    });
  });
}
