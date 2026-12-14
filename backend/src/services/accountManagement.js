const ACCOUNT_SELECT = Object.freeze({ id: true, email: true, role: true, createdAt: true, accountStatus: true, displayName: true });
function createAccountManagement({ prisma }) {
  async function getAccount(userId) {
    return prisma.user.findFirst({ where: { id: userId, accountStatus: "active" }, select: ACCOUNT_SELECT });
  }
  async function revokeSessions(userId) {
    const result = await prisma.user.updateMany({
      where: { id: userId, accountStatus: "active" },
      data: { sessionVersion: { increment: 1 } },
    });
    return result.count === 1;
  }
  async function updateDisplayName(userId, input) {
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        Object.keys(input).length !== 1 || typeof input.displayName !== "string") {
      return { error: "invalid_profile" };
    }
    const name = input.displayName.trim();
    if (name.length > 80 || /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(name)) {
      return { error: "invalid_profile" };
    }
    const result = await prisma.user.updateMany({
      where: { id: userId, accountStatus: "active" },
      data: { displayName: name || null },
    });
    if (result.count !== 1) return { error: "account_unavailable" };
    const account = await getAccount(userId);
    return account ? { account } : { error: "account_unavailable" };
  }
  async function getClosureRequest(userId) {
    const user = await prisma.user.findFirst({
      where: { id: userId, accountStatus: "active" },
      select: { closureRequestedAt: true },
    });
    return user ? { requestedAt: user.closureRequestedAt } : null;
  }
  async function setClosureRequest(userId, requested) {
    // Only record or cancel a request. Never retire an account here.
    await prisma.user.updateMany({
      where: { id: userId, accountStatus: "active", closureRequestedAt: requested ? null : { not: null } },
      data: { closureRequestedAt: requested ? new Date() : null },
    });
    return getClosureRequest(userId);
  }
  return { getAccount, revokeSessions, updateDisplayName, getClosureRequest, setClosureRequest };
}
module.exports = { createAccountManagement };
