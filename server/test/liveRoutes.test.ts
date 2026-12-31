import express from "express";
import { createServer } from "node:http";
import jwt from "jsonwebtoken";
import { authToken } from "../controller/Auth";
import home from "../controller/HomeController";
import live from "../controller/LivetrackingController";
import homeService from "../service/HomeService";

jest.mock("../db", () => ({}));
jest.mock("../config/env-config", () => ({ get: () => "test-only" }));
jest.mock("../config/logger", () => ({ debug: jest.fn(), warn: jest.fn() }));
jest.mock("../service/HomeService", () => ({
  get: jest.fn(async () => ({ public: true })),
}));
jest.mock("../service/LivetrackingService", () => ({
  getActive: () => [{ name: "Test Pilot" }],
  getActiveDistances: () => [{ id: "test" }],
}));

const app = express();
app.use(authToken);
app.use("/api/home", home);
app.use("/api/live", live);
const server = createServer(app);
const headers = {
  authorization: "Bearer " + jwt.sign({ id: "tester" }, "test-only"),
};
let base: string;

beforeAll((done) => {
  server.listen(0, "127.0.0.1", () => {
    const address = server.address();
    if (!address || typeof address === "string")
      return done(new Error("Missing address"));
    base = "http://127.0.0.1:" + address.port + "/api/";
    done();
  });
});
afterAll((done) => {
  server.close(done);
});

test("only authenticated callers get the live feed", async () => {
  expect((await fetch(base + "live")).status).toBe(403);
  const response = await fetch(base + "live", { headers });
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual([{ name: "Test Pilot" }]);
});

test("signed-in live data never enters the public home cache", async () => {
  const signedIn = await fetch(base + "home", { headers });
  expect(signedIn.headers.get("cache-control")).toContain("no-store");
  expect(await signedIn.json()).toEqual({
    public: true,
    liveFlights: [{ id: "test" }],
  });
  expect(await (await fetch(base + "home")).json()).toEqual({ public: true });
  expect(await (await fetch(base + "home", { headers })).json()).toHaveProperty(
    "liveFlights"
  );
  expect(homeService.get).toHaveBeenCalledTimes(1);
});
