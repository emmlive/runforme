// Run only under existing authorized operator access with a read-only DB credential.
// This utility does not authorize or execute closure.
const { listPendingClosureReviews } = require("../src/services/closureReview");

async function main() {
  if (process.env.RUNFORME_CLOSURE_REVIEW_AUTHORIZED !== "true") {
    throw new Error("Operator review acknowledgment required");
  }
  if (process.argv.length !== 2) throw new Error("No command-line options supported");
  const prisma = require("../src/config/db");
  try {
    const result = await prisma.$transaction(async tx => {
      await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
      return listPendingClosureReviews(tx);
    });
    console.log(JSON.stringify(result));
    console.log("ACCOUNT_RETIREMENT_APPLIED=NO");
  } finally {
    await prisma.$disconnect();
  }
}
main().catch(() => {
  console.error("Closure review unavailable; no retirement performed.");
  process.exitCode = 1;
});
