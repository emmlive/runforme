const ACCOUNT_SELECT = Object.freeze({ id: true, email: true, role: true, createdAt: true, accountStatus: true });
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
  return { getAccount, revokeSessions };
}
module.exports = { createAccountManagement };
