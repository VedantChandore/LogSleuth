import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { investigate, demo } from "../server/agent.ts";
import { redact } from "../server/tools.ts";
const keys = JSON.parse(readFileSync("public/practice/expected.json", "utf8"));
for (const [i, key] of keys.entries())
  test("Practice investigation " + key.file, async () => {
    const lines = redact(
      readFileSync(
        "public/practice/" + key.file.replace(".log", ".txt"),
        "utf8",
      ).trimEnd(),
    ).split("\n");
    assert.equal(lines.length, key.lineCount);
    const result = await investigate(lines, demo, async () => {});
    assert.equal(result.verified, result.total);
    assert.match(
      result.cause!.text,
      [/environment variable/i, /cache/i, /cursors/i][i],
    );
    assert.equal(result.cause!.evidence.length, 2);
    for (const e of result.cause!.evidence)
      assert.ok(
        key.evidenceLines.some((k: { line: number }) => k.line === e.line),
      );
  });
