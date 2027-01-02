import test from "node:test";
import assert from "node:assert/strict";
import { isLinked, openLink } from "../src/link.ts";

const env = { ADMIN_URL: "https://admin.test", ADMIN_SESSION_KEY: "a-long-test-key" };
const ask = (token) => new Request("https://worker.test/workers", { headers: { Authorization: `Bearer ${token}` } });

test("a token is only given for a code confirmed by the admin", async (t) => {
  let asked;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    asked = JSON.parse(init.body);
    return Response.json({ confirmed: asked.code === "0123456789" });
  });
  assert.equal(await openLink(env, "w", "yoan", "12"), null);
  assert.equal(asked, undefined);
  assert.equal(await openLink(env, "w", "yoan", "9999999999"), null);
  const token = await openLink(env, "w", "yoan", "0123456789");
  assert.deepEqual(asked, { account: "yoan", worker: "w", code: "0123456789" });
  assert.equal(await isLinked(ask(token), env, "w", "yoan"), true);
});

test("a token expires and works for one worker and one account", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ confirmed: true }));
  const token = await openLink(env, "w", "yoan", "0123456789");
  assert.equal(await isLinked(ask(token), env, "other", "yoan"), false);
  assert.equal(await isLinked(ask(token), env, "w", "someone"), false);
  assert.equal(await isLinked(ask(token), { ...env, ADMIN_SESSION_KEY: "another-key" }, "w", "yoan"), false);
  assert.equal(await isLinked(ask(token), env, "w", "yoan", Date.now() + 11 * 60_000), false);
});
