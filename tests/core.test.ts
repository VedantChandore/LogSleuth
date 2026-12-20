import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { demo, investigate, gemini } from "../server/agent.ts";
import { runTool, redact } from "../server/tools.ts";
import { verify } from "../server/verify.ts";
const log = [
  "11:01:02 INFO start",
  "11:01:03 ERROR closed",
  "11:01:04 ERROR closed",
  "11:02:01 ERROR late",
];
test("redaction keeps line numbers and strips credentials", () => {
  const masked = redact(
    'api_key=hidden\nBearer abc_123\n{"password":"s e c r e t"}\nuser@domain.org 10.1.2.3\neyJab.cdef.ghij\nmongodb://user:pass@host/db',
  );
  assert.equal(masked.split("\n").length, 6);
  assert.doesNotMatch(
    masked,
    /hidden|abc_123|s e c|domain|10\.1|eyJ|user:pass/,
  );
});
test("ranges and search are one based, bounded and validated", () => {
  assert.deepEqual(runTool(log, { name: "get_lines", start: 2, end: 2 }).rows, [
    { line: 2, quote: log[1] },
  ]);
  assert.equal(
    runTool(log, { name: "first_occurrence", pattern: "CLOSED" }).rows[0].line,
    2,
  );
  assert.equal(
    runTool(log, { name: "search_logs", pattern: "closed|late" }).rows.length,
    3,
  );
  for (const bad of [
    { name: "get_lines", start: 0, end: 14 },
    { name: "search_logs", pattern: "(" },
    { name: "exec" },
  ])
    assert.throws(() => runTool(log, bad));
});
test("grouping removes timestamps, histograms count failures", () => {
  assert.deepEqual(runTool(log, { name: "group_errors" }).counts, [
    ["closed", 2],
    ["late", 1],
  ]);
  assert.deepEqual(
    runTool(log, { name: "error_histogram", bucket: "minute" }).counts,
    [
      ["11:01", 2],
      ["11:02", 1],
    ],
  );
});
test("unseen, fabricated and out-of-bounds citations are flagged", () => {
  const cause = {
    text: "Connection closed",
    evidence: [
      { line: 2, quote: "closed" },
      { line: 2, quote: "false" },
      { line: 3, quote: "closed" },
      { line: 99, quote: "closed" },
    ],
  };
  const r = verify(
    { cause, timeline: [], fix: "Check", confidence: "high" },
    log,
    new Set([2]),
  );
  assert.equal(r.verified, 1);
  assert.equal(r.total, 4);
  assert.equal(r.confidence, "low");
  assert.throws(() => verify({}, log, new Set()));
});
for (const [file, re] of [
  ["nginx", /proxy/],
  ["pool", /pool/],
  ["oom", /memory/],
] as const)
  test("sample: " + file, async () => {
    const r = await investigate(
      readFileSync("public/" + file + ".txt", "utf8").split("\n"),
      demo,
      async () => {},
    );
    assert.match(r.cause!.text, re);
    assert.equal(r.total, r.verified);
  });
test("unknown incident stays unresolved", async () =>
  assert.equal((await investigate(log, demo, async () => {})).cause, null));
test("a looping provider stops after eight actions", async () => {
  let n = 0;
  await assert.rejects(
    investigate(
      log,
      async () => ({ name: "group_errors" }),
      async () => {
        n++;
      },
    ),
    /limit/,
  );
  assert.equal(n, 8);
});
test("Gemini SDK handles tool and finish responses without a network request", async (t) => {
  process.env.GEMINI_API_KEY = "fake-test-only";
  process.env.GEMINI_MODEL = "test";
  let calls = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (url: unknown, init: RequestInit) => {
      assert.doesNotMatch(String(init.body), /INFO start/);
      if (String(url).includes("countTokens"))
        return Response.json({ totalTokens: 200 });
      const functionCall =
        ++calls === 1
          ? { name: "error_histogram", args: { bucket: "minute" } }
          : {
              name: "finish",
              args: {
                cause: null,
                confidence: "low",
                timeline: [],
                fix: "Check logs",
              },
            };
      return Response.json({
        candidates: [{ content: { role: "model", parts: [{ functionCall }] } }],
        usageMetadata: { totalTokenCount: 300 },
      });
    },
  );
  const r = await investigate(log, gemini(), async () => {});
  assert.equal(calls, 2);
  assert.equal(r.cause, null);
});
test("masking keeps empty fields on the original line and removes entire cookies", () => {
  const safe = redact("token=\nINFO next line\nCookie: one=abc; two=secret2");
  assert.equal(safe.split("\n")[1], "INFO next line");
  assert.doesNotMatch(safe, /secret2|abc/);
});
