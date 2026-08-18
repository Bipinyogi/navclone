/**
 * Schema smoke test — asserts Neon/Postgres enforces Section 3 constraints
 * (uniques, FKs, enums, defaults, quote/driverCost as separate columns).
 *
 * "8/8 passed" means the schema is structurally sound only. It does NOT mean
 * Phase 1 safety is done. Section 1/2 rules below are NOT enforced anywhere yet
 * (no auth, no API guards). See docs/phase1-enforcement-checklist.md for the
 * full checklist before treating Phase 1 as verified:
 *   - mandatory note on post-Delivered edit (Ops and Admin — Admin does not bypass audit)
 *   - role-based route access (OPS / ACCOUNTS / ADMIN)
 *   - Quote lock at Invoiced (Admin may edit; still needs note + JobEditLog)
 *   - InvoiceLine creation → job immutability for non-Admin
 *   - Accounts cannot create/edit jobs
 *   - Master DB writes still populate JobEditLog (no anonymous Admin back door)
 *
 * Run: npm run test:schema
 */
import {
  Prisma,
  PrismaClient,
  PricingTier,
  Role,
  StopType,
} from "@prisma/client";

const prisma = new PrismaClient();

type Result = { name: string; ok: boolean; detail?: string };

const results: Result[] = [];
const runId = `${Date.now()}`;
const prefix = `smoke-${runId}`;

const ids = {
  userId: undefined as string | undefined,
  accountId: undefined as string | undefined,
  jobId: undefined as string | undefined,
  stopIds: [] as string[],
  invoiceRunId: undefined as string | undefined,
  invoiceId: undefined as string | undefined,
  invoiceLineId: undefined as string | undefined,
  dupUserAttempted: false,
};

function pass(name: string, detail?: string) {
  results.push({ name, ok: true, detail });
  console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ""}`);
}

function fail(name: string, detail: string) {
  results.push({ name, ok: false, detail });
  console.log(`  FAIL  ${name} — ${detail}`);
}

async function expectReject(
  name: string,
  fn: () => Promise<unknown>,
  code: string,
) {
  try {
    await fn();
    fail(name, `expected Prisma error ${code}, but call succeeded`);
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === code
    ) {
      pass(name, code);
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    const got =
      err instanceof Prisma.PrismaClientKnownRequestError
        ? err.code
        : "non-Prisma";
    fail(name, `expected ${code}, got ${got}: ${message}`);
  }
}

async function cleanup() {
  if (ids.invoiceLineId) {
    await prisma.invoiceLine
      .deleteMany({ where: { id: ids.invoiceLineId } })
      .catch(() => undefined);
  }
  // Any lines tied to smoke jobs
  if (ids.jobId) {
    await prisma.invoiceLine
      .deleteMany({ where: { jobId: ids.jobId } })
      .catch(() => undefined);
  }
  if (ids.invoiceId) {
    await prisma.invoice
      .deleteMany({ where: { id: ids.invoiceId } })
      .catch(() => undefined);
  }
  if (ids.invoiceRunId) {
    await prisma.invoice
      .deleteMany({ where: { invoiceRunId: ids.invoiceRunId } })
      .catch(() => undefined);
    await prisma.invoiceRun
      .deleteMany({ where: { id: ids.invoiceRunId } })
      .catch(() => undefined);
  }
  if (ids.stopIds.length || ids.jobId) {
    await prisma.jobStop
      .deleteMany({
        where: {
          OR: [
            ...(ids.jobId ? [{ jobId: ids.jobId }] : []),
            ...(ids.stopIds.length ? [{ id: { in: ids.stopIds } }] : []),
          ],
        },
      })
      .catch(() => undefined);
  }
  await prisma.jobEditLog
    .deleteMany({
      where: {
        OR: [
          ...(ids.jobId ? [{ jobId: ids.jobId }] : []),
          { editedBy: { email: { startsWith: prefix } } },
        ],
      },
    })
    .catch(() => undefined);
  await prisma.job
    .deleteMany({
      where: {
        OR: [
          ...(ids.jobId ? [{ id: ids.jobId }] : []),
          { docketRef: { startsWith: prefix } },
          { createdBy: { email: { startsWith: prefix } } },
        ],
      },
    })
    .catch(() => undefined);
  if (ids.accountId) {
    await prisma.invoice
      .deleteMany({ where: { accountId: ids.accountId } })
      .catch(() => undefined);
    await prisma.account
      .deleteMany({ where: { id: ids.accountId } })
      .catch(() => undefined);
  }
  await prisma.user
    .deleteMany({ where: { email: { startsWith: prefix } } })
    .catch(() => undefined);
}

async function main() {
  console.log(`\nSchema smoke (${prefix})\n`);

  try {
    // 1. Happy create + defaults
    const user = await prisma.user.create({
      data: {
        name: "Smoke Ops",
        email: `${prefix}@example.com`,
        role: Role.OPS,
      },
    });
    ids.userId = user.id;

    const account = await prisma.account.create({
      data: {
        name: `${prefix}-account`,
        billingEmail: `${prefix}-billing@example.com`,
        address: "1 Smoke Street",
        pricingTier: PricingTier.NEW,
      },
    });
    ids.accountId = account.id;

    const quote = new Prisma.Decimal("150.00");
    const driverCost = new Prisma.Decimal("90.00");
    const docketRef = `${prefix}-SDC-0001`;

    const job = await prisma.job.create({
      data: {
        docketRef,
        accountId: account.id,
        vehicleType: "SWB",
        quote,
        driverCost,
        createdById: user.id,
        stops: {
          create: [
            {
              sequenceOrder: 1,
              type: StopType.COLLECTION,
              address: "Collection A",
            },
            {
              sequenceOrder: 2,
              type: StopType.DELIVERY,
              address: "Delivery B",
            },
          ],
        },
      },
      include: { stops: { orderBy: { sequenceOrder: "asc" } } },
    });
    ids.jobId = job.id;
    ids.stopIds = job.stops.map((s) => s.id);

    const defaultsOk =
      job.status === "BOOKED" &&
      job.stops.every((s) => s.status === "PENDING") &&
      account.vatTreatment.equals(20);

    if (defaultsOk) {
      pass(
        "happy create + defaults",
        "BOOKED / PENDING / vatTreatment=20",
      );
    } else {
      fail(
        "happy create + defaults",
        `status=${job.status}, stops=${job.stops.map((s) => s.status).join(",")}, vat=${account.vatTreatment}`,
      );
    }

    // 2. Money separation
    const reloaded = await prisma.job.findUniqueOrThrow({
      where: { id: job.id },
    });
    if (
      reloaded.quote &&
      reloaded.driverCost &&
      reloaded.quote.equals(quote) &&
      reloaded.driverCost.equals(driverCost) &&
      !reloaded.quote.equals(reloaded.driverCost)
    ) {
      pass("money separation", `quote=${reloaded.quote} driverCost=${reloaded.driverCost}`);
    } else {
      fail(
        "money separation",
        `quote=${reloaded.quote} driverCost=${reloaded.driverCost}`,
      );
    }

    // 3. Unique User.email
    await expectReject(
      "unique User.email",
      () =>
        prisma.user.create({
          data: {
            name: "Dup",
            email: user.email,
            role: Role.ACCOUNTS,
          },
        }),
      "P2002",
    );

    // 4. Unique Job.docketRef
    await expectReject(
      "unique Job.docketRef",
      () =>
        prisma.job.create({
          data: {
            docketRef,
            accountId: account.id,
            vehicleType: "SWB",
            createdById: user.id,
          },
        }),
      "P2002",
    );

    // 5. FK Job.accountId
    await expectReject(
      "FK Job.accountId",
      () =>
        prisma.job.create({
          data: {
            docketRef: `${prefix}-bogus-account`,
            accountId: "smoke-nonexistent-account",
            vehicleType: "SWB",
            createdById: user.id,
          },
        }),
      "P2003",
    );

    // 6. FK Job.createdById
    await expectReject(
      "FK Job.createdById",
      () =>
        prisma.job.create({
          data: {
            docketRef: `${prefix}-bogus-user`,
            accountId: account.id,
            vehicleType: "SWB",
            createdById: "smoke-nonexistent-user",
          },
        }),
      "P2003",
    );

    // 7. Invalid enum rejected by Postgres
    try {
      await prisma.$executeRaw`
        INSERT INTO "User" (id, name, email, role, "createdAt")
        VALUES (
          ${`${prefix}-bad-enum`},
          'Bad Enum',
          ${`${prefix}-bad-enum@example.com`},
          'NOT_A_ROLE'::"Role",
          NOW()
        )
      `;
      fail("invalid enum Role", "insert with NOT_A_ROLE succeeded");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/invalid input value for enum/i.test(message) || /NOT_A_ROLE/i.test(message)) {
        pass("invalid enum Role", "Postgres rejected NOT_A_ROLE");
      } else {
        fail("invalid enum Role", message);
      }
    }

    // 8. InvoiceLine.jobId unique
    const invoiceRun = await prisma.invoiceRun.create({
      data: { runDate: new Date() },
    });
    ids.invoiceRunId = invoiceRun.id;

    const invoice = await prisma.invoice.create({
      data: {
        invoiceRunId: invoiceRun.id,
        accountId: account.id,
        vatAmount: new Prisma.Decimal("30.00"),
        totalAmount: new Prisma.Decimal("180.00"),
      },
    });
    ids.invoiceId = invoice.id;

    const line = await prisma.invoiceLine.create({
      data: {
        invoiceId: invoice.id,
        jobId: job.id,
        amount: quote,
      },
    });
    ids.invoiceLineId = line.id;

    await expectReject(
      "unique InvoiceLine.jobId",
      () =>
        prisma.invoiceLine.create({
          data: {
            invoiceId: invoice.id,
            jobId: job.id,
            amount: quote,
          },
        }),
      "P2002",
    );
  } finally {
    console.log("\nCleaning up smoke rows…");
    await cleanup();
    await prisma.$disconnect();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(
    `\n${results.length - failed.length}/${results.length} passed` +
      (failed.length ? `, ${failed.length} failed` : "") +
      "\n",
  );

  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main().catch(async (err) => {
  console.error("Smoke test crashed:", err);
  try {
    await cleanup();
  } catch {
    // ignore cleanup errors after crash
  }
  await prisma.$disconnect();
  process.exit(1);
});
