import logger from "../config/logger";

export type FaiResponse = "PASSED" | "FAILED" | "ERROR";

// The FAI validation service is unavailable. Keep the same interface as the
// CI validator until a replacement is available. See github.com/arieck/vali3/issues/5.
export const validateIgc = async (
  _filePath: string,
  _filename: string
): Promise<FaiResponse> => {
  logger.info("FAI API validation is currently disabled");
  return "PASSED";
};
