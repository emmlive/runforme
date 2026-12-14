// Read-only operator review. Never grants retirement authority.
async function listPendingClosureReviews(prisma, { afterId = 0, limit = 50 } = {}) {
  if (!Number.isSafeInteger(afterId) || afterId < 0 ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new Error("Invalid review pagination");
  }
  const rows = await prisma.user.findMany({
    where: { id: { gt: afterId }, accountStatus: "active", closureRequestedAt: { not: null } },
    orderBy: { id: "asc" },
    take: limit + 1,
    select: {
      id: true, role: true, closureRequestedAt: true,
      _count: { select: { runs: true, assignedRuns: true, offers: true,
        runnerPayouts: true, runnerBankPayouts: true, ratingsGiven: true, ratingsReceived: true } }
    }
  });
  const items = rows.slice(0, limit).map(row => ({
    accountId: row.id,
    role: row.role,
    requestedAt: row.closureRequestedAt,
    linkedHistory: Object.values(row._count).some(count => count > 0),
    disposition: "manual_review_required"
  }));
  return { items, nextAfterId: rows.length > limit ? items[items.length - 1].accountId : null };
}
module.exports = { listPendingClosureReviews };
