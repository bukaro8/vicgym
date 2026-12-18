import assert from "node:assert/strict";
import type { PrismaClient } from "../src/generated/prisma/client";
import {
  CoachingUnavailable,
  requestTrainingCoaching,
} from "../src/server/openai-training";

export async function checkCoachingBudget(db: PrismaClient) {
  const users = await Promise.all(
    ["budget-first", "budget-second"].map((name) =>
      db.user.create({
        data: {
          email: `${name}@example.invalid`,
          settings: { create: { trainingSettings: { aiConsent: true } } },
        },
      }),
    ),
  );
  const now = new Date("2026-12-18T12:00:00.000Z");
  const month = "2026-12";
  await db.coachingUsage.create({
    data: {
      userId: users[0].id,
      model: "gpt-6-luna",
      month,
      microUsd: 4_996_147,
    },
  });
  let providerCalls = 0;
  const send: typeof fetch = async () => {
    providerCalls++;
    throw new Error("Mock provider timeout");
  };
  const options = { apiKey: "fixture", model: "gpt-6-luna", send, now };
  const request = { mode: "PATTERNS" } as const;
  await assert.rejects(
    requestTrainingCoaching(db, users[0].id, request, {
      ...options,
      apiKey: "",
    }),
    (error) => error instanceof CoachingUnavailable && error.status === 503,
  );
  const concurrent = await Promise.allSettled(
    Array.from({ length: 12 }, (_, i) =>
      requestTrainingCoaching(db, users[i % users.length].id, request, options),
    ),
  );
  const statuses = concurrent.map((result) =>
    result.status === "rejected" && result.reason instanceof CoachingUnavailable
      ? result.reason.status
      : null,
  );
  assert.equal(providerCalls, 1);
  assert.equal(statuses.filter((status) => status === 429).length, 11);
  assert.equal(statuses.filter((status) => status === 502).length, 1);
  assert.equal(
    (
      await db.coachingUsage.aggregate({
        where: { month },
        _sum: { microUsd: true },
      })
    )._sum.microUsd,
    5_000_000,
  );
  const nextMonth = new Date("2027-01-01T00:00:00.000Z");
  await assert.rejects(
    requestTrainingCoaching(db, users[0].id, request, {
      ...options,
      now: nextMonth,
    }),
    (error) => error instanceof CoachingUnavailable && error.status === 502,
  );
  assert.equal(providerCalls, 2);
  console.log(
    "Verified missing-key fallback, 12 parallel calls across two members, exact $5 cap, timeout reservation and UTC month rollover.",
  );
}
