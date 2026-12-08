import test from "node:test";
import assert from "node:assert/strict";
import { queueSessionUpdate } from "./sessionUpdates.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("runs session updates one after another, in the order queued", async () => {
  const log = [];
  const slow = queueSessionUpdate(async () => { log.push("a start"); await wait(30); log.push("a end"); return "a"; });
  const fast = queueSessionUpdate(async () => { log.push("b start"); log.push("b end"); return "b"; });
  assert.deepEqual(await Promise.all([slow, fast]), ["a", "b"]);
  assert.deepEqual(log, ["a start", "a end", "b start", "b end"]);
});

test("a failed update does not block the next one", async () => {
  const failed = queueSessionUpdate(async () => { throw new Error("network"); });
  await assert.rejects(failed);
  assert.equal(await queueSessionUpdate(async () => "next"), "next");
});
