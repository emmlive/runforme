const test = require("node:test");
const assert = require("node:assert/strict");
const { listPendingClosureReviews } = require("../src/services/closureReview");

test("review queue scopes pending active accounts and allowlists fields", async () => {
  const requestedAt = new Date("2026-12-14T00:00:00Z");
  const prisma = { user: { findMany: async query => {
    assert.deepEqual(query.where, { id: { gt: 0 }, accountStatus: "active", closureRequestedAt: { not: null } });
    assert.equal(query.take, 51);
    assert.equal(query.select.email, undefined);
    assert.equal(query.select.password, undefined);
    return [{ id: 1, role: "runner", closureRequestedAt: requestedAt, _count: { runs: 1 }, email: "private@example.test" }];
  } } };
  assert.deepEqual(await listPendingClosureReviews(prisma), {
    items: [{ accountId: 1, role: "runner", requestedAt, linkedHistory: true, disposition: "manual_review_required" }],
    nextAfterId: null
  });
});

test("review pagination stays bounded and never approves retirement", async () => {
  const prisma = { user: { findMany: async query => {
    assert.equal(query.where.id.gt, 4);
    assert.equal(query.take, 2);
    return [5, 6].map(id => ({ id, role: "requester", closureRequestedAt: new Date(0), _count: { runs: 0 } }));
  } } };
  const result = await listPendingClosureReviews(prisma, { afterId: 4, limit: 1 });
  assert.equal(result.nextAfterId, 5);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].linkedHistory, false);
  assert.equal(result.items[0].disposition, "manual_review_required");
});

test("invalid pagination fails before database access", async () => {
  for (const options of [{ limit: 0 }, { limit: 101 }, { afterId: -1 }, { afterId: 1.5 }]) {
    await assert.rejects(listPendingClosureReviews({}, options), /Invalid review pagination/);
  }
});
