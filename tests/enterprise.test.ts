import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, compare } from "../client/analysis.ts";
import { redact } from "../server/tools.ts";
import { groq } from "../server/groq.ts";
import { investigate } from "../server/agent.ts";
test("correlate only matching IDs across interleaved traffic", () => {
  const a = analyze([
    "INFO request_id=abc",
    "ERROR request_id=xyz",
    '{"traceId":"abc"}',
  ]);
  assert.deepEqual(a.traces.get("abc"), [1, 3]);
});
test("compare normalized failures across windows", () => {
  const changes = compare(
    analyze(["ERROR timeout request_id=old", "ERROR gone"]).errors,
    analyze([
      "ERROR timeout request_id=new",
      "ERROR timeout request_id=other",
      "ERROR fresh",
    ]).errors,
  );
  assert.deepEqual(
    changes.map((c) => c.delta),
    [1, -1, 1],
  );
});
test("Groq can request follow-up context and cite it", async (t) => {
  let n = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: unknown, init: RequestInit) => {
      assert.ok(!String(init.body).includes("privateMarker"));
      const action =
        ++n === 1
          ? { name: "get_lines", start: 14, end: 14 }
          : {
              name: "finish",
              report: {
                cause: {
                  text: "Connection refused",
                  evidence: [{ line: 14, quote: "refused" }],
                },
                confidence: "medium",
                timeline: [],
                fix: "Check upstream",
              },
            };
      return Response.json({
        usage: { total_tokens: 500 },
        choices: [{ message: { content: JSON.stringify(action) } }],
      });
    },
  );
  const lines = Array(14).fill("INFO");
  lines[0] = redact("ERROR gsk_" + "privateMarker".repeat(3));
  lines[13] = "refused";
  const r = await investigate(lines, groq(), async () => {});
  assert.equal(r.verified, 1);
  assert.equal(n, 2);
});
