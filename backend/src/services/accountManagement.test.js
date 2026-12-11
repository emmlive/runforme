const test = require("node:test");
const assert = require("node:assert/strict");
const { createAccountManagement } = require("./accountManagement");

test("account read is scoped to active authenticated identity and safe fields", async () => {
  let query;
  const account = { id: 7, email: "fixture@example.invalid", role: "requester", accountStatus: "active", createdAt: new Date(0) };
  const service = createAccountManagement({ prisma: { user: { findFirst: async (args) => { query = args; return account; } } } });
  assert.deepEqual(await service.getAccount(7), account);
  assert.deepEqual(query.where, { id: 7, accountStatus: "active" });
  assert.deepEqual(Object.keys(query.select).sort(), ["accountStatus","createdAt","email","id","role"]);
});
test("missing or retired account is not returned", async () => {
  const service = createAccountManagement({ prisma: { user: { findFirst: async () => null } } });
  assert.equal(await service.getAccount(7), null);
});
test("session revocation increments only the active authenticated account version", async () => {
  let query;
  const service = createAccountManagement({ prisma: { user: { updateMany: async (args) => { query = args; return { count: 1 }; } } } });
  assert.equal(await service.revokeSessions(7), true);
  assert.deepEqual(query, { where: { id: 7, accountStatus: "active" }, data: { sessionVersion: { increment: 1 } } });
});
test("session revocation fails closed when account is unavailable", async () => {
  const service = createAccountManagement({ prisma: { user: { updateMany: async () => ({ count: 0 }) } } });
  assert.equal(await service.revokeSessions(7), false);
});
test("persistence errors propagate instead of reporting successful account operations", async () => {
  const failure = async () => { throw new Error("fixture database unavailable"); };
  const service = createAccountManagement({ prisma: { user: { findFirst: failure, updateMany: failure } } });
  await assert.rejects(service.getAccount(7), /fixture database unavailable/);
  await assert.rejects(service.revokeSessions(7), /fixture database unavailable/);
});
