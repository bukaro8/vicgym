"use client";

import { useState } from "react";

const button =
  "min-h-11 rounded-xl border bg-background px-3 py-2 text-sm font-semibold disabled:opacity-50";
export function TrainingCoach({
  sessionId,
  enabled,
  configured,
}: {
  sessionId?: string;
  enabled: boolean;
  configured: boolean;
}) {
  const [answer, setAnswer] = useState<{
    summary: string;
    observations: string[];
    followUp: string;
  }>();
  const [question, setQuestion] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(mode: "POST_WORKOUT" | "WEEKLY" | "PATTERNS" | "CHAT") {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/training/coaching", {
        method: "POST",
        redirect: "manual",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          sessionId,
          question: mode === "CHAT" ? question : undefined,
          followUp: mode === "CHAT" ? answer?.summary.slice(0, 800) : undefined,
        }),
      });
      if (response.status === 401 || response.type === "opaqueredirect")
        throw new Error("Sign in again to use AI coaching.");
      const data = response.headers
        .get("content-type")
        ?.includes("application/json")
        ? await response.json().catch(() => null)
        : null;
      if (!response.ok && typeof data?.error === "string")
        throw new Error(data.error);
      if (response.status === 429)
        throw new Error("Too many coaching requests. Try again in a moment.");
      if (
        !response.ok ||
        typeof data?.summary !== "string" ||
        !Array.isArray(data.observations) ||
        !data.observations.every(
          (observation: unknown) => typeof observation === "string",
        ) ||
        typeof data.followUp !== "string"
      )
        throw new Error(
          "VicGym could not reach the coaching service. Try again shortly.",
        );
      setAnswer(data);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Coach unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mt-4 space-y-3 rounded-2xl border bg-card p-4">
      <h2 className="text-lg font-semibold">AI training coach</h2>
      {!configured ? (
        <p className="text-sm text-muted-foreground">
          The training coach is currently unavailable.
        </p>
      ) : !enabled ? (
        <a
          href="/training#coaching-consent"
          className="text-sm font-medium text-primary underline"
        >
          Manage AI consent in Training
        </a>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {sessionId ? (
              <button
                className={button}
                disabled={busy}
                onClick={() => run("POST_WORKOUT")}
              >
                Analyse this workout
              </button>
            ) : (
              <>
                <button
                  className={button}
                  disabled={busy}
                  onClick={() => run("WEEKLY")}
                >
                  Explain this week
                </button>
                <button
                  className={button}
                  disabled={busy}
                  onClick={() => run("PATTERNS")}
                >
                  Review training patterns
                </button>
              </>
            )}
          </div>
          {answer && (
            <div
              className="space-y-2 rounded-xl bg-accent p-3 text-sm"
              aria-live="polite"
            >
              <p className="font-semibold">AI explanation</p>
              <p className="whitespace-pre-wrap break-words">
                {answer.summary}
              </p>
              <ul className="list-disc space-y-1 pl-4">
                {answer.observations.map((text, i) => (
                  <li key={i}>{text}</li>
                ))}
              </ul>
              <p>{answer.followUp}</p>
            </div>
          )}
          {!sessionId && (
            <form
              className="grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run("CHAT");
              }}
            >
              <label className="grid gap-1 text-sm">
                Ask about your training
                <textarea
                  className="rounded-xl border bg-background p-2"
                  value={question}
                  maxLength={1000}
                  onChange={(e) => setQuestion(e.target.value)}
                />
              </label>
              <button className={button} disabled={busy || !question.trim()}>
                Ask coach
              </button>
            </form>
          )}
          {busy && <p role="status">Preparing an explanation…</p>}
          {message && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}
        </>
      )}
    </section>
  );
}
