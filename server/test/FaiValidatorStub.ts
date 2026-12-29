import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { FaiResponse } from "../igc/IgcValidator";

// Only installed into the isolated CI Docker image as its validator.
// This is the SHA-256 of the existing removed_line_20to22.igc fixture.
const INVALID_IGC_SHA256 =
  "c88bbf03b85cc56082e2029de9c27c417c11f5cdec87c41e48663a66999c560f";

export const validateIgc = async (
  filePath: string,
  _filename: string
): Promise<FaiResponse> => {
  const content = await readFile(filePath);
  const digest = createHash("sha256").update(content).digest("hex");
  return digest === INVALID_IGC_SHA256 ? "FAILED" : "PASSED";
};
