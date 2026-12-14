const test = require("node:test");
const assert = require("node:assert/strict");
const { createAccountManagement } = require("../src/services/accountManagement");
function fixture() {
  const users = new Map([[1, { accountStatus: "active", closureRequestedAt: null }], [2, { accountStatus: "active", closureRequestedAt: null }], [3, { accountStatus: "retired", closureRequestedAt: null }]]);
  const prisma = { user: {
    async findFirst({where, select}) {
      assert.deepEqual(select, { closureRequestedAt: true });
      const u = users.get(where.id);
      return u?.accountStatus === where.accountStatus ? { closureRequestedAt: u.closureRequestedAt } : null;
    },
    async updateMany({where, data}) {
      assert.deepEqual(Object.keys(data), ["closureRequestedAt"]);
      const u = users.get(where.id);
      if (!u || u.accountStatus !== where.accountStatus) return { count: 0 };
      if ((where.closureRequestedAt === null) !== (u.closureRequestedAt === null)) return { count: 0 };
      Object.assign(u, data);
      return { count: 1 };
    },
  }};
  return {users, service: createAccountManagement({prisma})};
}
test("request is durable, idempotent and account scoped", async () => {
  const {users, service} = fixture();
  const first = await service.setClosureRequest(1, true);
  assert.ok(first.requestedAt instanceof Date);
  assert.deepEqual(await service.setClosureRequest(1, true), first);
  assert.deepEqual(await service.getClosureRequest(2), {requestedAt: null});
  assert.equal(users.get(1).accountStatus, "active");
});
test("cancellation is idempotent without retirement", async () => {
  const {users, service} = fixture();
  await service.setClosureRequest(1, true);
  assert.deepEqual(await service.setClosureRequest(1, false), {requestedAt: null});
  assert.deepEqual(await service.setClosureRequest(1, false), {requestedAt: null});
  assert.equal(users.get(1).accountStatus, "active");
});
test("unavailable accounts cannot record closure requests", async () => {
  const {service} = fixture();
  for (const id of [3, 999]) {
    assert.equal(await service.setClosureRequest(id, true), null);
    assert.equal(await service.getClosureRequest(id), null);
  }
});
