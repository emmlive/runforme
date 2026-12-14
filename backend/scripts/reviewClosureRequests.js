// Run only under existing authorized operator access with a read-only DB credential.
// This utility does not authorize or execute closure.
const { listPendingClosureReviews } = require("../src/services/closureReview");

async function main() {
  if (process.env.RUNFORME_CLOSURE_REVIEW_AUTHORIZED !== "true") {
    throw new Error("Operator review acknowledgment required");
  }
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && !/^--after-id=(0|[1-9][0-9]*)$/.test(args[0]))) {
    throw new Error("Invalid review cursor");
  }
  const afterId = args.length ? Number(args[0].slice("--after-id=".length)) : 0;
  if (!Number.isSafeInteger(afterId)) throw new Error("Invalid review cursor");
  const prisma = require("../src/config/db");
  try {
    const result = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      return listPendingClosureReviews(tx, { afterId });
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
