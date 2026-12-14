import test from "node:test";
import assert from "node:assert/strict";
import { createGate } from "../server/gate.mjs";

const mk = (userStatus, userId = "u1") =>
  createGate({
    url: "https://x.supabase.co",
    key: "sb_secret_k",
    ttlMs: 0,
    fetchImpl: async (u) => {
      if (String(u).includes("/rest/v1/interviews")) return new Response(JSON.stringify([{ owner_id: "u1" }]), { status: 200 });
      if (userStatus !== 200) return new Response("{}", { status: userStatus });
      return new Response(JSON.stringify({ id: userId }), { status: 200 });
    },
  });

test("gate: owner, someone else, and an expired login are told apart", async () => {
  assert.equal(await mk(200, "u1").ownerState("t", "abc-def-ghi"), "owner");
  assert.equal(await mk(200, "u2").ownerState("t", "abc-def-ghi"), "other");
  assert.equal(await mk(401).ownerState("t", "abc-def-ghi"), "invalid");
  assert.equal(await mk(401).isOwner("t", "abc-def-ghi"), false);
});

test("gate: an auth service outage is an error, not 'not the owner'", async () => {
  await assert.rejects(() => mk(500).ownerState("t", "abc-def-ghi"));
  assert.equal(await mk(500).isOwner("t", "abc-def-ghi"), false);
});
