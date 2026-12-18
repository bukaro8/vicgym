import { expect, it, vi } from "vitest";
import { requestTrainingCoaching } from "./openai-training";
import type { PrismaClient } from "@/generated/prisma/client";

const response = {
  status: "completed",
  output: [
    { type: "reasoning" },
    {
      content: [
        {
          type: "output_text",
          text: JSON.stringify({
            summary: "Recorded performance held steady.",
            observations: [],
            followUp: "",
          }),
        },
      ],
    },
  ],
  usage: { input_tokens: 340, output_tokens: 120 },
};
function fixture(consent = true, spent = 0) {
  const tx = {
    $executeRaw: vi.fn(),
    appSettings: {
      findUnique: vi
        .fn()
        .mockResolvedValue({ trainingSettings: { aiConsent: consent } }),
    },
    coachingUsage: {
      aggregate: vi.fn().mockResolvedValue({ _sum: { microUsd: spent } }),
      create: vi.fn().mockResolvedValue({ id: "reservation" }),
      update: vi.fn(),
    },
    workoutSession: { findMany: vi.fn().mockResolvedValue([]) },
  };
  const db = {
    ...tx,
    $transaction: (fn: (value: typeof tx) => unknown) => fn(tx),
  } as unknown as PrismaClient;
  return { db, tx };
}
const request = { mode: "PATTERNS" } as const;
const options = { apiKey: "test-only", now: new Date("2026-12-18T12:00:00Z") };
it("uses structured Responses output and reserves and accounts for authenticated usage", async () => {
  const { db, tx } = fixture();
  const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json(response));
  await expect(
    requestTrainingCoaching(db, "member", request, { ...options, send }),
  ).resolves.toMatchObject({ summary: "Recorded performance held steady." });
  expect(tx.coachingUsage.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        month: "2026-12",
        userId: "member",
        model: "gpt-6-luna",
      }),
    }),
  );
  expect(tx.coachingUsage.update).toHaveBeenCalledWith({
    where: { id: "reservation" },
    data: { microUsd: 158, inputTokens: 340, outputTokens: 120 },
  });
  expect(tx.workoutSession.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ userId: "member", status: "COMPLETED" }),
    }),
  );
  const body = JSON.parse(String(send.mock.calls[0][1]?.body));
  expect(body).toMatchObject({
    model: "gpt-6-luna",
    store: false,
    text: { format: { strict: true } },
  });
  expect(body).not.toHaveProperty("tools");
});
it("blocks requests without consent, above budget, and for other members' workouts", async () => {
  const send = vi.fn<typeof fetch>();
  await expect(
    requestTrainingCoaching(fixture(false).db, "member", request, {
      ...options,
      send,
    }),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    requestTrainingCoaching(fixture(true, 4_999_999).db, "member", request, {
      ...options,
      send,
    }),
  ).rejects.toMatchObject({ status: 429 });
  await expect(
    requestTrainingCoaching(
      fixture().db,
      "member",
      { mode: "POST_WORKOUT", sessionId: "someone-elses-workout" },
      { ...options, send },
    ),
  ).rejects.toMatchObject({ status: 404 });
  expect(send).not.toHaveBeenCalled();
});
it("rejects extra prescription data and keeps reservations on failed requests", async () => {
  const { db, tx } = fixture();
  const first = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      Response.json({
        ...response,
        output: [
          {
            content: [
              {
                type: "output_text",
                text: '{"summary":"Text","observations":[],"followUp":"","load":100}',
              },
            ],
          },
        ],
      }),
    );
  await expect(
    requestTrainingCoaching(db, "member", request, { ...options, send: first }),
  ).rejects.toMatchObject({ status: 502 });
  expect(tx.coachingUsage.update).toHaveBeenCalledTimes(1);
  const broken = vi.fn<typeof fetch>().mockRejectedValue(new Error("timeout"));
  await expect(
    requestTrainingCoaching(db, "member", request, {
      ...options,
      send: broken,
    }),
  ).rejects.toMatchObject({ status: 502 });
  expect(tx.coachingUsage.create).toHaveBeenCalledTimes(2);
  expect(tx.coachingUsage.update).toHaveBeenCalledTimes(1);
});
