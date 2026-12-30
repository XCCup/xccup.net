import { createServer } from "node:http";
import axios from "axios";
import { readClient } from "../helper/readClient";

let attempts = 0;
let url: string;
const server = createServer((req, res) => {
  attempts++;
  if (req.url === "/transient") {
    if (attempts === 1) return req.socket.destroy();
    res.statusCode = attempts === 2 ? 503 : 200;
  } else if (req.url === "/throttled" || req.url === "/busy") {
    if (attempts > 1) return res.end();
    res.statusCode = 429;
    res.setHeader("Retry-After", req.url === "/throttled" ? "60" : "0");
  } else {
    res.statusCode = req.url === "/unauthorized" ? 401 : 503;
  }
  res.end();
});

beforeAll((done) => {
  server.listen(0, "127.0.0.1", () => {
    const address = server.address();
    if (!address || typeof address === "string")
      return done(new Error("No port"));
    url = `http://127.0.0.1:${address.port}`;
    done();
  });
});

afterAll((done) => {
  server.close(done);
});

beforeEach(() => {
  attempts = 0;
});

test("a GET recovers from a connection reset and a temporary server error", async () => {
  const response = await readClient.get(url + "/transient");
  expect(response.status).toBe(200);
  expect(attempts).toBe(3);
});

test("a persistent server error stops after two retries", async () => {
  await expect(readClient.get(url)).rejects.toMatchObject({
    response: { status: 503 },
  });
  expect(attempts).toBe(3);
});

test("retries a rate-limited GET when the server allows it immediately", async () => {
  const response = await readClient.get(url + "/busy");
  expect(response.status).toBe(200);
  expect(attempts).toBe(2);
});

test("does not retry before a long Retry-After delay has elapsed", async () => {
  await expect(readClient.get(url + "/throttled")).rejects.toMatchObject({
    response: { status: 429 },
  });
  expect(attempts).toBe(1);
});

test("does not retry authentication failures", async () => {
  await expect(readClient.get(url + "/unauthorized")).rejects.toMatchObject({
    response: { status: 401 },
  });
  expect(attempts).toBe(1);
});

test("POST requests and default Axios requests are unaffected", async () => {
  await expect(readClient.post(url)).rejects.toMatchObject({
    response: { status: 503 },
  });
  await expect(axios.get(url)).rejects.toMatchObject({
    response: { status: 503 },
  });
  expect(attempts).toBe(2);
});
