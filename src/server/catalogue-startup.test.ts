import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync, chmodSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

describe("application restart", () => {
  it("runs migrations and the server repeatedly without invoking catalogue or bootstrap writers", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "vicgym-startup-"));
    try {
      const log = path.join(directory, "calls");
      const npm = path.join(directory, "npm");
      writeFileSync(npm, '#!/bin/sh\necho "$*" >> "$CALL_LOG"\n[ "$*" = "run db:migrate:deploy" ]\n');
      chmodSync(npm, 0o755);
      for (let restart = 0; restart < 3; restart++) {
        execFileSync("sh", ["docker-entrypoint.sh", "true"], {
          env: { ...process.env, PATH: directory + ":" + process.env.PATH, CALL_LOG: log },
        });
      }
      expect(readFileSync(log, "utf8").trim().split("\n")).toEqual(Array(3).fill("run db:migrate:deploy"));
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
