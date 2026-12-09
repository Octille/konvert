import assert from "node:assert/strict";
import { test } from "node:test";
import { refusal } from "./access.ts";

const site = "https://konvert.vercel.app";
const hosted = { KONVERT_KEY: "secret", KONVERT_ORIGIN: site };
const status = (headers: Record<string, string>, env = {}, options = {}) =>
  refusal(new Headers({ host: "mac.ts.net", ...headers }), env, options)?.status ?? 200;

test("works locally with no setup, but not for other websites", () => {
  assert.equal(status({}), 200);
  assert.equal(status({ origin: "https://mac.ts.net" }), 200);
  assert.equal(status({ origin: "https://evil.com" }), 403);
  assert.equal(status({ origin: "null" }), 403);
});

test("a hosted server needs the right site and the right key", () => {
  const key = { authorization: "Bearer secret" };
  assert.equal(status({ origin: site, ...key }, hosted), 200);
  assert.equal(status({ origin: site }, hosted), 401);
  assert.equal(status({ origin: site, authorization: "Bearer wrong" }, hosted), 401);
  assert.equal(status({}, hosted), 401);
  assert.equal(status({ origin: "https://evil.com", ...key }, hosted), 403);
  assert.equal(status({}, hosted, { needsKey: false }), 200);
});

test("refuses to run without a key when open to another site or on Vercel", () => {
  assert.equal(status({ origin: site }, { KONVERT_ORIGIN: site }), 503);
  assert.equal(status({}, { VERCEL: "1" }), 404);
  const vercel = { VERCEL: "1", KONVERT_KEY: "secret" };
  assert.equal(status({}, vercel), 401);
  assert.equal(status({ authorization: "Bearer secret" }, vercel), 200);
});
