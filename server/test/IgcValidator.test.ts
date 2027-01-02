import path from "path";
import { validateIgc } from "../igc/IgcValidator";

test("Bypass FAI validation for a valid IGC file", (done) => {
  const igc = {
    name: "AValidFile.igc",
    path: createFilePath("kai_fai", "fai_60km42_3h53m.igc"),
  };

  validateIgc(igc.path, igc.name)
    .then((result) => {
      expect(result).toBe("PASSED");
      done();
    })
    .catch((error) => done(error));
});

test("Bypass FAI validation for a Win1252-encoded IGC file", (done) => {
  const igc = {
    name: "AValidFile.igc",
    path: createFilePath("non-utf8", "Win1252.igc"),
  };

  validateIgc(igc.path, igc.name)
    .then((result) => {
      expect(result).toBe("PASSED");
      done();
    })
    .catch((error) => done(error));
});

test("Bypass FAI validation for an invalid IGC file while the API is disabled", (done) => {
  const igc = {
    name: "AInvalidFile.igc",
    path: createFilePath("kai_fai_invalid", "removed_line_20to22.igc"),
  };

  validateIgc(igc.path, igc.name)
    .then((result) => {
      // The FAI API is unavailable; PASSED is a bypass, not a valid G-record check.
      expect(result).toBe("PASSED");
      done();
    })
    .catch((error) => done(error));
});

function createFilePath(folder: string, file: string) {
  const parentDir = path.resolve(__dirname, "..");
  return path.join(parentDir, "/igc/demo_igcs", folder, file);
}
