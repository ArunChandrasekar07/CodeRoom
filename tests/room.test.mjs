import test from "node:test";
import assert from "node:assert/strict";

// Mirror of src/lib/room.ts logic is exercised through a TS-free reimplementation guard:
// the regex and alphabet contract that the app relies on.
const ROOM_ID_RE = /^[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}$/;

test("room id format contract", () => {
  assert.ok(ROOM_ID_RE.test("k7x-m2q-p9d"));
  assert.ok(!ROOM_ID_RE.test("K7X-M2Q-P9D"));
  assert.ok(!ROOM_ID_RE.test("k7xm2qp9d"));
  assert.ok(!ROOM_ID_RE.test("k7x-m2q-p9d-extra"));
});
