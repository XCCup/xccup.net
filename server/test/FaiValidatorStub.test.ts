import path from "node:path";
import { validateIgc } from "./FaiValidatorStub";

const fixtures = path.resolve(__dirname, "../igc/demo_igcs");

test("CI validator rejects the known invalid fixture", async () => {
  await expect(
    validateIgc(
      path.join(fixtures, "kai_fai_invalid/removed_line_20to22.igc"),
      "uploaded-fixture.igc"
    )
  ).resolves.toBe("FAILED");
});

test("CI validator allows other fixtures", async () => {
  await expect(
    validateIgc(
      path.join(fixtures, "kai_fai/fai_60km42_3h53m.igc"),
      "uploaded-fixture.igc"
    )
  ).resolves.toBe("PASSED");
});
