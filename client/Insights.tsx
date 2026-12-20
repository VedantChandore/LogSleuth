import { Regression } from "./Operations.tsx";
import React, { useState, useMemo, useEffect } from "react";
import { analyze, compare } from "./analysis.ts";
type Doc = { _id: string; title: string; createdAt: string; lines: string[] };
export function Insights({
  doc,
  jump,
}: {
  doc: Doc;
  jump: (n: number) => void;
}) {
  const [history, list] = useState<Doc[]>([]),
    [baseline, set] = useState<Doc>(),
    [error, fail] = useState(""),
    [query, search] = useState("");
  const current = useMemo(() => analyze(doc.lines), [doc.lines]);
  const changes = useMemo(
    () =>
      baseline ? compare(analyze(baseline.lines).errors, current.errors) : [],
    [baseline, current],
  );
  const traces = [...current.traces].filter(([id]) =>
    id.toLowerCase().includes(query.toLowerCase()),
  );
  useEffect(() => {
    fetch("/api/investigations")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(list)
      .catch(() => fail("History unavailable."));
  }, []);
  const [selection, choose] = useState("");
  useEffect(() => {
    set(undefined);
    if (!selection) return;
    const controller = new AbortController();
    fetch("/api/investigations/" + selection, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(set)
      .catch(() => {
        if (!controller.signal.aborted) fail("Baseline unavailable.");
      });
    return () => controller.abort();
  }, [selection]);
  return (
    <details className="insights">
      <summary>
        Compare incidents &amp; trace requests · {current.errors.size} error
        patterns · {current.traces.size} IDs
      </summary>
      <div className="split">
        <div>
          <h3>Changes from baseline</h3>
          <select
            aria-label="Baseline investigation"
            value={selection}
            onChange={(e) => {
              choose(e.target.value);
              fail("");
            }}
          >
            <option value="">Choose another investigation</option>
            {history
              .filter((x) => x._id !== doc._id)
              .map((x) => (
                <option key={x._id} value={x._id}>
                  {x.title} · {new Date(x.createdAt).toLocaleString()}
                </option>
              ))}
          </select>
          {error && <p>{error}</p>}
          {baseline && (
            <>
              <Regression before={baseline.lines} after={doc.lines} />
              <p>
                Raw counts · {baseline.lines.length} baseline lines →{" "}
                {doc.lines.length} current lines. {changes.length} changed
                patterns.
              </p>
              {changes.slice(0, 40).map((x) => (
                <div className="event" key={x.key}>
                  <b>
                    {!x.a
                      ? "New"
                      : !x.b
                        ? "Absent"
                        : x.delta > 0
                          ? "Increased"
                          : "Decreased"}{" "}
                    · {x.a} → {x.b}
                  </b>{" "}
                  {x.key}{" "}
                  {x.line && (
                    <button className="cite" onClick={() => jump(x.line!)}>
                      L{x.line}
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
        <div>
          <h3>Request trails</h3>
          <label>
            <input
              aria-label="Find ID"
              value={query}
              placeholder="Filter trace, correlation or request ID"
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {!traces.length && <p>No matching IDs in this log.</p>}
          {traces.slice(0, 25).map(([id, lines]) => (
            <div key={id} className="event">
              <b>
                {id} · {lines.length} matches
              </b>{" "}
              {lines.slice(0, 30).map((n, i) => (
                <button className="cite" key={i} onClick={() => jump(n)}>
                  L{n}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}
