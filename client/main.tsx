import { Guide, Tour, Answer } from "./Guide.tsx";
import { Compass, BookOpen } from "lucide-react";
import { Account, Library, Operations } from "./Operations.tsx";
import { merge, inspect } from "../shared/intelligence.ts";
import { Insights } from "./Insights.tsx";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  History,
  FileText,
  Upload,
  ShieldCheck,
  Server,
  Database,
  Box,
  Plus,
  Trash2,
  Download,
  ThumbsUp,
  ThumbsDown,
  Search,
  Terminal,
  CheckCircle2,
} from "lucide-react";
import type { Step } from "../server/agent.ts";
import type { verify } from "../server/verify.ts";
import "./style.css";
type Report = ReturnType<typeof verify>;
type RecordMeta = {
  _id: string;
  title: string;
  createdAt: string;
  mode: string;
  status: string;
};
type Investigation = RecordMeta & {
  lines: string[];
  steps: Step[];
  report?: Report;
  feedback?: number;
  error?: string;
};
const base = "/api/investigations";
async function api(path: string, method = "GET", body?: unknown) {
  const r = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => null))?.error ||
        (r.status === 429
          ? "Too many requests. Wait a minute."
          : "Request failed. Check the server or refresh your history."),
    );
  return r.status === 204 ? null : r.json();
}
const samples = [
  ["nginx", "Nginx 502 spike", "Reverse proxy", Server],
  ["oom", "Container OOM kill", "Kubernetes", Box],
  ["pool", "Connection pool exhaustion", "MongoDB", Database],
] as const;
function App() {
  const [step, start] = useState(-1);
  const opening = useRef(false);
  async function advance(i: number) {
    if (i !== 3 || step !== 2) {
      start(i);
      return;
    }
    if (opening.current) return;
    opening.current = true;
    try {
      const sample = await fetch("/checkout.txt");
      if (!sample.ok) throw Error("Sample unavailable.");
      const { id } = await api(base, "POST", {
        title: "Checkout outage",
        mode: "demo",
        log: await sample.text(),
      });
      location.hash = "case/" + id;
      start(3);
    } catch (e) {
      start(-1);
      setError((e as Error).message);
    } finally {
      opening.current = false;
    }
  }

  const [page, setPage] = useState(location.hash),
    [error, setError] = useState(""),
    [live, setLive] = useState<{ live: boolean; groq: boolean; name?: string }>(
      { live: false, groq: false },
    );
  useEffect(() => {
    const navigate = () => {
      if (!location.hash.startsWith("#case/")) start(-1);

      setPage(location.hash);
      setError("");
      window.scrollTo(0, 0);
      if (["#guide", "#practice"].includes(location.hash))
        requestAnimationFrame(() =>
          document.getElementById(location.hash.slice(1))?.scrollIntoView(),
        );
    };
    if (["#guide", "#practice"].includes(location.hash)) navigate();
    addEventListener("hashchange", navigate);
    api("/api/config")
      .then((d) => setLive(d))
      .catch((e) => setError(e.message));
    return () => removeEventListener("hashchange", navigate);
  }, []);
  return (
    <>
      <header>
        <nav>
          <a className="brand" href="#">
            <Activity />
            LogSleuth
          </a>
          <a className={page === "#history" ? "active" : ""} href="#history">
            <History />
            History
          </a>
          <a className="new" href="#">
            <Plus />
            New investigation
          </a>
          <Account name={live.name} />
        </nav>
      </header>
      <main>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {page === "#history" ? (
          <Archive fail={setError} />
        ) : page.startsWith("#case/") ? (
          <Case key={page} id={page.slice(6)} fail={setError} />
        ) : (
          <Home tour={() => start(0)} live={live} fail={setError} />
        )}
      </main>
      {step >= 0 && <Tour step={step} next={advance} close={() => start(-1)} />}
    </>
  );
}
type Fail = { fail: (s: string) => void };
function Home({
  tour,
  live,
  fail,
}: Fail & { tour: () => void; live: { live: boolean; groq: boolean } }) {
  const [log, setLog] = useState(""),
    [title, setTitle] = useState("Pasted log"),
    [mode, setMode] = useState("demo"),
    [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function submit(text: string, name: string) {
    setBusy(true);
    fail("");
    try {
      const { id } = await api(base, "POST", {
        log: text,
        title: name.slice(0, 100),
        mode,
      });
      location.hash = "case/" + id;
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function read(list?: FileList | null) {
    const files = Array.from(list || []),
      file = files[0];
    if (files.length > 1) {
      try {
        if (
          files.length > 10 ||
          files.some((f) => !/\.(log|txt|jsonl|json)$/i.test(f.name)) ||
          files.reduce((s, f) => s + f.size, 0) > 5242880
        )
          throw Error("Select up to 10 text logs under 5 MiB combined.");
        setLog(
          merge(
            await Promise.all(
              files.map(async (f) => ({ name: f.name, text: await f.text() })),
            ),
          ),
        );
        setTitle(files.length + " service logs");
        fail("");
      } catch (e) {
        fail((e as Error).message);
      }
      return;
    }
    if (!file) return;
    try {
      if (file.size > 5242880 || !/\.(log|txt|jsonl|json)$/i.test(file.name))
        throw Error("Use a .log, .txt, .json or .jsonl file up to 5 MiB.");
      const text = await file.text();
      if (/[\0\uFFFD]/.test(text)) throw Error("Use a UTF-8 text file.");
      setLog(text);
      setTitle(file.name);
      fail("");
    } catch (e) {
      fail((e as Error).message);
    }
  }
  return (
    <div className="home">
      <div className="welcome">
        <div className="eyebrow">
          <i /> INVESTIGATION WORKSPACE
        </div>
        <button onClick={tour}>
          <Compass />
          Take the tour
        </button>
      </div>
      <h1>What went wrong?</h1>
      <p className="sub">
        LogSleuth traces application failures across your logs and links each
        finding to the lines behind it.
      </p>
      <div className="shortcuts">
        <button
          onClick={() => document.getElementById("practice")?.scrollIntoView()}
        >
          <Server />
          Try sample logs
        </button>
        <button
          onClick={() => document.getElementById("guide")?.scrollIntoView()}
        >
          <BookOpen />
          How it works
        </button>
      </div>
      <section
        className="editor"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          read(e.dataTransfer.files);
        }}
      >
        <div className="row">
          <strong>
            <Terminal />
            {title}
          </strong>
          <button onClick={() => input.current?.click()}>
            <Upload />
            Upload files
          </button>
          <input
            ref={input}
            hidden
            multiple
            type="file"
            accept=".log,.txt,.json,.jsonl"
            onChange={(e) => {
              read(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
        <textarea
          aria-label="Application log"
          placeholder="Paste your logs here or drop a file…"
          spellCheck={false}
          value={log}
          onChange={(e) => {
            setLog(e.target.value);
            setTitle("Pasted log");
          }}
        />
        <div className="row foot">
          <span>
            {log ? log.split("\n").length + " lines" : "Plain text · 5 MiB max"}
          </span>
          <select
            aria-label="Investigation mode"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="demo">Local · no AI</option>
            <option disabled={!live.groq} value="groq">
              {live.groq ? "Groq · live" : "Groq · setup required"}
            </option>
            <option disabled={!live.live} value="gemini">
              {live.live ? "Gemini" : "Gemini · setup required"}
            </option>
          </select>
          <button
            className="primary"
            disabled={busy || !log.trim()}
            onClick={() => submit(log, title)}
          >
            {busy ? "Starting…" : "Investigate"}
            <ArrowRight />
          </button>
        </div>
      </section>
      <div className="privacy">
        <ShieldCheck />
        {mode === "demo"
          ? "No external AI calls."
          : mode === "groq"
            ? "Masked excerpts will be sent to Groq."
            : "Masked excerpts will be sent to Google Gemini."}{" "}
        Remove sensitive data first. Masked logs expire after 24 hours.
      </div>
      <button
        disabled={busy}
        onClick={async () => {
          try {
            const r = await fetch("/checkout.txt");
            if (!r.ok) throw Error();
            await submit(await r.text(), "Checkout outage");
          } catch {
            fail("Sample unavailable.");
          }
        }}
      >
        Replay a multi-service checkout outage →
      </button>
      <h3>Quick examples</h3>
      <div className="samples">
        {samples.map(([key, name, category, Icon]) => (
          <button
            key={key}
            disabled={busy}
            onClick={async () => {
              try {
                const r = await fetch("/" + key + ".txt");
                if (!r.ok) throw Error();
                await submit(await r.text(), name);
              } catch {
                fail("Sample unavailable.");
              }
            }}
          >
            <span>
              <Icon />
              {category}
              <ArrowUpRight />
            </span>
            {name}
          </button>
        ))}
      </div>
      <Guide run={submit} disabled={busy} />
    </div>
  );
}
function Archive({ fail }: Fail) {
  const [items, set] = useState<RecordMeta[]>();
  useEffect(() => {
    api(base)
      .then(set)
      .catch((e) => fail(e.message));
  }, []);
  return (
    <div className="home">
      <h1>History</h1>
      <p>
        Masked logs expire after 24 hours. Saved account resolutions remain in
        the library.
      </p>
      <Library />
      {!items ? (
        "Loading…"
      ) : !items.length ? (
        <a href="#">Start your first investigation →</a>
      ) : (
        items.map((d) => (
          <section className="row entry" key={d._id}>
            <a href={"#case/" + d._id}>
              <FileText />
              {d.title}
            </a>
            <small>
              {new Date(d.createdAt).toLocaleString()} · {d.mode} · {d.status}
            </small>
            <button
              aria-label="Delete investigation"
              onClick={async () => {
                if (confirm("Delete this investigation and its log?"))
                  try {
                    await api(base + "/" + d._id, "DELETE");
                    set(items.filter((x) => x !== d));
                  } catch (e) {
                    fail((e as Error).message);
                  }
              }}
            >
              <Trash2 />
            </button>
          </section>
        ))
      )}
    </div>
  );
}
async function exportReport(d: Investigation) {
  const saved = await api(base + "/" + d._id + "/memory").catch(() => null);
  const incident = saved?.current;
  const context = inspect(d.lines);

  const r = d.report!;
  const claim = (c: Report["timeline"][number]) =>
    c.text +
    "\n" +
    c.evidence
      .map(
        (e) =>
          "    L" +
          e.line +
          " (" +
          (e.valid ? "matched" : "unverified") +
          ") " +
          e.quote,
      )
      .join("\n");
  const text = [
    "# " + d.title,
    d.mode + " · " + r.confidence + " confidence",
    r.verified +
      "/" +
      r.total +
      " excerpts matched. Matching does not establish causality.",
    "## Likely cause",
    r.cause ? claim(r.cause) : "Insufficient evidence",
    "## Timeline",
    ...r.timeline.map(claim),
    "## Suggested checks",
    r.fix,
    "## Operational evidence",
    context.templates.length +
      " templates · " +
      context.paths.length +
      " cross-service trails · " +
      context.spikes.length +
      " error spikes",
    ...context.paths.slice(0, 10).map(
      ([id, events]) =>
        id +
        " · " +
        events
          .slice(0, 20)
          .map((e) => e.service + " L" + e.line)
          .join(" → "),
    ),
    ...(incident
      ? [
          "## Human review",
          incident.severity +
            " · " +
            incident.state +
            " · " +
            incident.assignee,
          incident.notes,
          incident.cause,
          incident.solution,
        ]
      : []),
  ].join("\n\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  a.download = "investigation-" + d._id + ".md";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function Case({ id, fail }: Fail & { id: string }) {
  const [d, set] = useState<Investigation>(),
    [line, select] = useState(0),
    [offset, move] = useState(0),
    [query, search] = useState(""),
    [trace, toggle] = useState(false);
  const path = base + "/" + id;
  useEffect(() => {
    let active = true,
      stream: EventSource | undefined;
    api(path)
      .then((x) => {
        if (!active) return;
        set(x);
        if (x.status !== "running") return;
        set({ ...x, steps: [] });
        stream = new EventSource(path + "/events");
        stream.onmessage = (e) => {
          const data = JSON.parse(e.data);
          if (data.reset) {
            set((prev) => (prev ? { ...prev, steps: [] } : prev));
            return;
          }
          if (data.status) stream?.close();
          set(
            (prev) =>
              prev &&
              (data.step
                ? { ...prev, steps: [...prev.steps, data.step] }
                : { ...prev, ...data }),
          );
        };
        stream.onerror = () => {
          stream?.close();
          fail("Live connection interrupted. Reload to check progress.");
        };
      })
      .catch((e) => fail(e.message));
    return () => {
      active = false;
      stream?.close();
    };
  }, [id]);
  useEffect(() => {
    document.getElementById("selected")?.scrollIntoView({ block: "nearest" });
  }, [line, offset, query]);
  if (!d) return <a href="#history">← Back to history</a>;
  const r = d.report;
  const jump = (n: number) => {
    search("");
    move(Math.floor((n - 1) / 100) * 100);
    select(n);
  };
  const refs = (c: Report["timeline"][number]) =>
    c.evidence.map((e, i) => (
      <button
        key={i}
        className={e.valid ? "cite" : "invalid"}
        disabled={!e.valid}
        title={e.quote}
        onClick={() => jump(e.line)}
      >
        {e.valid ? "L" : "Unverified L"}
        {e.line}
      </button>
    ));
  const hits = d.lines
    .map((l, i) => i)
    .filter(
      (i) => !query || d.lines[i].toLowerCase().includes(query.toLowerCase()),
    );
  const buckets =
    d.steps.find((s) => s.call.name === "error_histogram")?.result.counts || [];
  return (
    <>
      <div className="row title">
        <div>
          <a href="#history">← History</a>
          <h2>{d.title}</h2>
        </div>
        <small>
          {d.mode.toUpperCase()} · {d.status}
        </small>
        {r && (
          <button onClick={() => exportReport(d)}>
            <Download />
            Export report
          </button>
        )}
      </div>
      <Operations id={id} lines={d.lines} jump={jump} />
      <Answer title={d.title} lines={d.lines} jump={jump} />
      <Insights doc={d} jump={jump} />
      <div className="grid">
        <section className="viewer">
          <div className="row">
            <strong>
              <Terminal />
              Log explorer
            </strong>
            <small>{d.lines.length} lines</small>
          </div>
          <label>
            <Search />
            <input
              aria-label="Filter lines"
              placeholder="Filter lines…"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                move(0);
              }}
            />
          </label>
          <div className="lines">
            {hits.slice(offset, offset + 100).map((i) => (
              <div
                id={i + 1 === line ? "selected" : undefined}
                key={i}
                className={
                  /error|fatal|panic/i.test(d.lines[i])
                    ? "red"
                    : /warn/i.test(d.lines[i])
                      ? "amber"
                      : ""
                }
              >
                <b>{i + 1}</b>
                {d.lines[i] || " "}
              </div>
            ))}
          </div>
          <div className="row">
            <small>
              {hits.length ? offset + 1 : 0}–
              {Math.min(offset + 100, hits.length)} of {hits.length}
            </small>
            <button
              aria-label="Previous lines"
              disabled={!offset}
              onClick={() => move(offset - 100)}
            >
              <ChevronLeft />
            </button>
            <button
              aria-label="Next lines"
              disabled={offset + 100 >= hits.length}
              onClick={() => move(offset + 100)}
            >
              <ChevronRight />
            </button>
          </div>
          {buckets.length > 0 && (
            <div className="chart">
              <small>Error lines per bucket</small>
              {buckets.map(([time, n]) => (
                <div key={time}>
                  <code>{time}</code>
                  <span
                    style={{
                      width:
                        (n / Math.max(...buckets.map((x) => x[1]))) * 65 + "%",
                    }}
                  />
                  {n}
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="report">
          <div className="tabs">
            <button
              className={!trace ? "chosen" : ""}
              onClick={() => toggle(false)}
            >
              Report
            </button>
            <button
              className={trace ? "chosen" : ""}
              onClick={() => toggle(true)}
            >
              Tool trace · {d.steps.length}
            </button>
          </div>
          {d.status === "failed" && (
            <p className="error">
              {d.error || "Investigation stopped."}
              Try demo mode.
            </p>
          )}
          {!r || trace ? (
            <div aria-live="polite">
              {d.status === "running" && <p>Investigating…</p>}
              {d.steps.map((s, i) => (
                <details key={i}>
                  <summary>
                    <CheckCircle2 />
                    {i + 1}. {s.call.name}
                  </summary>
                  <pre>{JSON.stringify(s, null, 2)}</pre>
                </details>
              ))}
            </div>
          ) : (
            <>
              <div className="eyebrow">
                LIKELY CAUSE · {r.confidence.toUpperCase()} CONFIDENCE
              </div>
              <h2>{r.cause?.text || "Insufficient evidence"}</h2>
              {r.cause && refs(r.cause)}
              <p className={r.total !== r.verified ? "error" : "verified"}>
                <ShieldCheck />
                {r.verified}/{r.total} excerpts matched · Causality unverified
              </p>
              <h3>Suggested checks</h3>
              <p>{r.fix}</p>
              <h3>Event timeline</h3>
              {r.timeline.map((c, i) => (
                <div key={i} className="event">
                  {refs(c)} {c.text}
                </div>
              ))}
              <div className="row">
                <small>Was this useful?</small>
                {[1, -1].map((v, i) => (
                  <button
                    key={v}
                    aria-label={i ? "Unhelpful" : "Helpful"}
                    className={d.feedback === v ? "chosen" : ""}
                    onClick={async () => {
                      try {
                        await api(path, "PATCH", { feedback: v });
                        set({ ...d, feedback: v });
                      } catch (e) {
                        fail((e as Error).message);
                      }
                    }}
                  >
                    {i ? <ThumbsDown /> : <ThumbsUp />}
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
