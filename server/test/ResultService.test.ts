import db from "../db";
import seasonService from "../service/SeasonService";
import service from "../service/ResultService";

jest.mock("../db", () => ({
  Flight: { findAll: jest.fn(), count: jest.fn() },
  Result: { findOne: jest.fn() },
}));
jest.mock("../service/SeasonService", () => ({
  getByYear: jest.fn(),
  getCurrentActive: jest.fn(),
}));
jest.mock("../service/TeamService", () => ({}));

const season = (year: number) => ({
  year,
  rankingClasses: { gsSport: { gliderClasses: [], description: "" } },
});

const flight = {
  flightPoints: 100,
  flightDistance: 50,
  glider: { gliderClass: { key: "AB_low" } },
  user: { id: "pilot" },
};

describe("getNewcomer", () => {
  // The pilot's first flight was in 2026
  beforeAll(() => {
    jest.useFakeTimers({ now: new Date("2027-01-02") });
    (db.Flight.findAll as jest.Mock).mockResolvedValue([flight]);
    (db.Flight.count as jest.Mock).mockImplementation(({ where }) => {
      const [before] = Object.getOwnPropertySymbols(where.andOp.logic);
      return where.andOp.logic[before] > 2026 ? 1 : 0;
    });
    (seasonService.getByYear as jest.Mock).mockImplementation(season);
    (seasonService.getCurrentActive as jest.Mock).mockResolvedValue(
      season(2026)
    );
  });
  afterAll(() => jest.useRealTimers());

  test("keeps newcomers of the active season after the turn of the year", async () => {
    const result = await service.getNewcomer({});

    expect(result.values).toHaveLength(1);
  });

  test("does not carry the exclusion of a later season over to an earlier one", async () => {
    const later = await service.getNewcomer({ year: 2028 });
    const earlier = await service.getNewcomer({ year: 2026 });

    expect(later.values).toHaveLength(0);
    expect(earlier.values).toHaveLength(1);
  });
});
