import axios from "axios";
import { attach, type RetryConfig } from "retry-axios";

const raxConfig = {
  retry: 2,
  httpMethodsToRetry: ["GET"],
  statusCodesToRetry: [
    [429, 429],
    [500, 599],
  ],
  backoffType: "exponential",
  jitter: "full",
  maxRetryAfter: 5_000,
} satisfies RetryConfig;

// Keep retries local to reads so the scoring POST and other clients are unaffected.
export const readClient = axios.create({ raxConfig });
attach(readClient);
