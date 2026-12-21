import React, { useState, useMemo, useEffect } from "react";
import { inspect, assessment } from "../shared/intelligence.ts";
async function send(path: string, method = "GET", body?: unknown) {
  const r = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (r.status === 204) return;
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Request failed");
  return data;
}
export function Account({ name }: { name?: string }) {
  const [show, toggle] = useState(false),
    [msg, err] = useState("");
  return (
    <>
      <button className="account" onClick={() => toggle(!show)}>
        {name || "Sign in"}
      </button>
      {show && (
        <section className="popover">
          {name ? (
            <>
              <p>Signed in as {name}</p>
              <button
                onClick={async () => {
                  await send("auth/logout", "POST");
                  location.replace("/");
                  location.reload();
                }}
              >
                Sign out
              </button>
            </>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                try {
                  await send(
                    "auth/" +
                      (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                        "value",
                      ),
                    "POST",
                    Object.fromEntries(form),
                  );
                  location.href = "/";
                  location.reload();
                } catch (e) {
                  err((e as Error).message);
                }
              }}
            >
              <strong>Personal incident library</strong>
              <p>
                Sign in before importing logs. Guest history stays separate.
              </p>
              <label>
                Username
                <input required name="name" minLength={3} />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  minLength={10}
                  required
                  placeholder="10+ characters"
                />
              </label>
              <div className="row">
                <button value="login">Log in</button>
                <button className="primary" value="register">
                  Register
                </button>
              </div>
              {msg && <p role="alert">{msg}</p>}
            </form>
          )}
        </section>
      )}
    </>
  );
}
export function Regression({
  before,
  after,
}: {
  before: string[];
  after: string[];
}) {
  const [a, b] = useMemo(
    () => [inspect(before).metrics, inspect(after).metrics],
    [before, after],
  );
  const fmt = (n: number | null, unit: string) =>
    n === null ? "—" : Number(n.toFixed(2)) + unit;
  return (
    <article>
      <strong>{assessment(a, b)}</strong>HTTP observations {a.n} → {b.n}
      <br />
      5xx share {fmt(a.rate, "%")} → {fmt(b.rate, "%")}
      <br />
      P95 latency {fmt(a.p95, " ms")} → {fmt(b.p95, " ms")}
    </article>
  );
}
const empty = {
  state: "Investigating",
  assignee: "",
  severity: "P2",
  notes: "",
  cause: "",
  solution: "",
};
type CaseNotes = typeof empty & {
  title: string;
  incident: string;
  opened: string;
  resolved?: string;
};
export function Library() {
  const [items, set] = useState<CaseNotes[]>([]),
    [error, fail] = useState("");
  useEffect(() => {
    send("memory")
      .then(set)
      .catch((e) => fail(e.message));
  }, []);
  const closed = items.filter((i) => i.resolved);
  const mttr =
    closed.reduce(
      (s, r) => s + (Date.parse(r.resolved!) - Date.parse(r.opened)),
      0,
    ) /
    closed.length /
    60000;
  return (
    <details className="insights">
      <summary>
        Incident library · {closed.length} resolved ·{" "}
        {items.length - closed.length} open{" "}
        {closed.length > 0 && " · Mean resolution " + mttr.toFixed(1) + " min"}
      </summary>
      {error}
      {items.map((i) => (
        <article key={i.incident}>
          <strong>
            {i.title} · {i.state} · {i.severity}
          </strong>
          <p>
            {i.assignee} {i.notes}
          </p>
          {i.cause} {i.solution}
          <button
            onClick={async () => {
              if (confirm("Delete this incident memory?")) {
                await send("memory/" + i.incident, "DELETE");
                set(items.filter((x) => x !== i));
              }
            }}
          >
            Forget incident
          </button>
        </article>
      ))}
    </details>
  );
}
export function Operations({
  id,
  lines,
  jump,
}: {
  id: string;
  lines: string[];
  jump: (n: number) => void;
}) {
  const [baselines, learn] = useState<
    {
      service: string;
      windows: number;
      median: number;
      current: number;
      review: boolean;
    }[]
  >([]);
  useEffect(() => {
    send("investigations/" + id + "/baseline")
      .then(learn)
      .catch(() => say("Historical baseline unavailable"));
  }, [id]);
  const data = useMemo(() => inspect(lines), [lines]);
  const [index, seek] = useState(0),
    [playing, play] = useState(false),
    [speed, rate] = useState(1),
    [form, edit] = useState(empty),
    [message, say] = useState(""),
    [matches, match] = useState<
      { title: string; cause: string; solution: string; score: number }[]
    >([]);
  const url = "investigations/" + id + "/memory";
  useEffect(() => {
    send(url)
      .then(({ matches, current }) => {
        match(matches);
        if (current)
          edit(
            Object.fromEntries(
              Object.keys(empty).map((k) => [k, current[k] || ""]),
            ) as typeof empty,
          );
      })
      .catch((e) => say(e.message));
  }, [id]);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(
      () => seek((n) => Math.min(data.events.length - 1, n + 1)),
      900 / speed,
    );
    return () => clearInterval(timer);
  }, [playing, speed, data]);
  useEffect(() => {
    if (index >= data.events.length - 1) play(false);
  }, [index, data]);
  const e = data.events[index];
  if (!e) return null;
  const link = (n: number) => (
    <button className="cite" onClick={() => jump(n)}>
      L{n}
    </button>
  );
  return (
    <>
      <details className="insights">
        <summary>
          Incident replay · {data.paths.length} cross-service trails ·{" "}
          {data.templates.length} templates · {data.spikes.length} spikes
        </summary>
        <div className="row">
          <button
            onClick={() => {
              if (index === data.events.length - 1) seek(0);
              play(!playing);
            }}
          >
            {playing ? "Pause" : "Play"}
          </button>
          <select
            aria-label="Replay speed"
            value={speed}
            onChange={(e) => rate(+e.target.value)}
          >
            {[1, 2, 5].map((n) => (
              <option key={n} value={n}>
                {n}×
              </option>
            ))}
          </select>
          <small>
            Event {index + 1} / {data.events.length}
          </small>
        </div>
        <input
          type="range"
          aria-label="Event position"
          min={0}
          max={data.events.length - 1}
          value={index}
          onChange={(e) => seek(+e.target.value)}
        />
        <article className={e.failed ? "error" : ""}>
          {link(e.line)} <b>{e.service}</b> {e.body.slice(0, 280)}
        </article>
        <div className="split">
          <div>
            <h3>Observed paths</h3>Shared IDs show order, not causality.
            {data.paths.slice(0, 20).map(([id, path]) => (
              <article key={id}>
                <b>{id}</b>
                <br />
                {path.slice(0, 20).map((x, i) => (
                  <span key={x.line}>
                    {i > 0 ? " → " : ""}
                    {x.service}
                    {link(x.line)}
                  </span>
                ))}
              </article>
            ))}
            <h3>Historical 5xx baseline</h3>
            {!baselines.length &&
              "Requires three earlier windows with 20 HTTP responses each for the same named service."}
            {baselines.map((b) => (
              <article key={b.service}>
                {b.service} · {b.windows} windows · median {b.median.toFixed(1)}
                % → {b.current.toFixed(1)}% · {b.review ? "Review" : "Stable"}
              </article>
            ))}
            <h3>Unusual error volume</h3>
            {!data.spikes.length &&
              "No spike detected. Requires five prior active minutes per service."}
            {data.spikes.slice(0, 20).map((s) => (
              <article key={s.service + s.minute}>
                {s.service} ·{" "}
                {new Date(s.minute * 60000).toISOString().slice(11, 16)} UTC ·{" "}
                {s.n} errors vs median {s.typical}
              </article>
            ))}
          </div>
          <div>
            <h3>Recurring templates</h3>
            {data.templates.slice(0, 30).map((t) => (
              <article key={t.line}>
                {link(t.line)} <b>{t.count}×</b> {t.pattern}
              </article>
            ))}
          </div>
        </div>
      </details>
      <details className="insights resolution">
        <summary>
          Incident resolution · {form.state} · {matches.length} similar fixes
        </summary>
        <div className="split">
          <div>
            {matches.map((m, i) => (
              <article key={i}>
                <strong>
                  {m.title} · {m.score}% signature overlap
                </strong>
                <p>{m.cause}</p>
                {m.solution}
              </article>
            ))}
            {!matches.length && (
              <p>No previous confirmed fixes match these error signatures.</p>
            )}
            <p>
              Resolve only after checking the fix. Reopen by saving as
              Investigating. Signed-in records persist separately from logs.
              Omit sensitive details.
            </p>
          </div>
          <div>
            <div className="row">
              {(["state", "severity"] as const).map((k) => (
                <select
                  aria-label={k}
                  key={k}
                  value={form[k]}
                  onChange={(e) => edit({ ...form, [k]: e.target.value })}
                >
                  {(k === "state"
                    ? ["Investigating", "Mitigated", "Resolved"]
                    : ["P0", "P1", "P2", "P3"]
                  ).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ))}
            </div>
            {(["assignee", "notes", "cause", "solution"] as const).map((k) => (
              <label key={k}>
                {k}
                <input
                  maxLength={2000}
                  value={form[k]}
                  onChange={(e) => edit({ ...form, [k]: e.target.value })}
                />
              </label>
            ))}
            <button
              className="primary"
              onClick={async () => {
                try {
                  await send(url, "PUT", form);
                  say("Incident saved");
                } catch (e) {
                  say((e as Error).message);
                }
              }}
            >
              Save incident
            </button>
            <p role="status">{message}</p>
          </div>
        </div>
      </details>
    </>
  );
}
