const mockSchedule = jest.fn();
const mockRefresh = jest.fn();
const mockConfig = {
  liveTrackingEnabled: false,
  flarmApiKey: "",
  timezone: "Europe/Berlin",
};

jest.mock("node-cron", () => ({ schedule: mockSchedule }));
jest.mock("../service/LivetrackingService", () => ({ refresh: mockRefresh }));
jest.mock("../config/env-config", () => ({
  get: (key: keyof typeof mockConfig) => mockConfig[key],
}));
jest.mock("../config/logger", () => ({ error: jest.fn() }));

test.each([
  [false, "key", false],
  [true, "", false],
  [true, "key", true],
] as const)(
  "collection enabled=%s key=%s schedules=%s",
  (enabled, key, scheduled) => {
    mockConfig.liveTrackingEnabled = enabled;
    mockConfig.flarmApiKey = key;
    mockSchedule.mockClear();
    jest.isolateModules(() => {
      require("../cron/Livetracking");
    });
    if (scheduled)
      expect(mockSchedule).toHaveBeenCalledWith("* 8-21 * * *", mockRefresh, {
        noOverlap: true,
        timezone: "Europe/Berlin",
      });
    else expect(mockSchedule).not.toHaveBeenCalled();
  }
);
