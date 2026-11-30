import assert from "node:assert/strict";
import test from "node:test";
import { canPair } from "../src/online/rooms.ts";
import { starter } from "../src/ai/coaching.ts";

test("matchmaking checks game and both players’ tier ranges", () => {
  const first = { game: "tictactoe" as const, points: 0, weights: starter, joinedAt: 0, widened: false };
  const other = { ...first, points: 100 };
  assert.equal(canPair(first, other), true);
  assert.equal(canPair(first, { ...other, game: "draft" }), false);
  assert.equal(canPair({ ...first, widened: true }, { ...other, points: 300 }), false);
  assert.equal(canPair({ ...first, widened: true }, { ...other, points: 300, widened: true }), true);
  assert.equal(canPair({ ...first, widened: true }, { ...other, points: 400, widened: true }), false);
});

test("usernames accept simple handles and reject invalid or reserved names", async () => {
  const { parseUsername } = await import("../src/online/accounts.ts");
  assert.equal(parseUsername("  BlueBot_1  "), "BlueBot_1");
  for (const invalid of ["Guest", "Player2", "ADMIN", "ab", "two names", "<script>", "https://example.com"]) {
    assert.equal(parseUsername(invalid), undefined);
  }
});
