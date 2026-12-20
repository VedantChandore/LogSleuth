import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  inspect,
  similarity,
  merge,
  assessment,
  metrics,
  parse,
} from "../shared/intelligence.ts";
test("chronological merge preserves source identity and original line numbers", () => {
  const lines = merge([
    { name: "proxy.log", text: "12:01:02 ERROR trace_id=x upstream" },
    {
      name: "db.log",
      text: "12:01:00 INFO\n12:01:01 ERROR trace_id=x timeout",
    },
  ]).split("\n");
  assert.match(lines[1], /db.log:2/);
  assert.deepEqual(
    inspect(lines).paths[0][1].map((e) => e.service),
    ["db.log", "proxy.log"],
  );
});
test("spikes use prior windows only and templates retain evidence", () => {
  const result = inspect(
    readFileSync("public/checkout.txt", "utf8").split("\n"),
  );
  assert.deepEqual(
    result.spikes.map((x) => [x.service, x.n, x.typical]),
    [["db", 3, 0]],
  );
  assert.equal(result.paths.length, 1);
  assert.equal(
    result.templates.find((t) => t.pattern.includes("exhausted"))?.count,
    3,
  );
  assert.equal(result.metrics.p95, 5000);
  assert.equal(inspect(["12:01:01 ERROR failed"]).spikes.length, 0);
});
test("Jaccard similarity ignores duplicates and empty signatures", () => {
  assert.equal(similarity([], []), 0);
  assert.equal(similarity(["x", "x"], ["x", "y"]), 50);
});
test("request-normalized regression and minimum samples", () => {
  const a = metrics(Array(20).fill("GET / 200 latency_ms=50").map(parse));
  const b = metrics(Array(40).fill("GET / 200 latency_ms=100").map(parse));
  assert.match(assessment(a, b), /Review/);
  assert.match(assessment(a, a), /Within/);
  assert.match(assessment(metrics([]), b), /Insufficient/);
});
