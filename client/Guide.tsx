import React, { useState, useEffect, useRef, useLayoutEffect } from "react";
import {
  ArrowRight,
  BookOpen,
  Compass,
  Download,
  X,
  Layers,
  ShieldCheck,
  ChartNoAxesCombined,
  Route,
  History,
  SearchCheck,
} from "lucide-react";
import "./guide.css";
type Key = {
  file: string;
  lineCount: number;
  rootCause: string;
  suggestedFix: string;
  evidenceLines: { line: number; note: string }[];
  decoyLines: { line: number; note: string }[];
};
const cases = [
  [
    "Deployment failure",
    "Why did the gateway start returning 502s after a release?",
    "NGINX",
  ],
  [
    "Worker restarts",
    "Why does the report worker restart roughly every 30 minutes?",
    "CONTAINER",
  ],
  [
    "Database timeouts",
    "Why did requests start queuing just after 09:15?",
    "MONGODB",
  ],
];
const features = [
  [
    Layers,
    "Merge service logs",
    "Upload up to 10 files together. Sort timestamped events and keep the source file and original line number.",
  ],
  [
    Route,
    "Trace a request",
    "Follow a shared request or trace ID across services. Replay events at 1×, 2× or 5× to inspect their order.",
  ],
  [
    ChartNoAxesCombined,
    "Spot regressions",
    "Group recurring messages, detect unusual error volume and compare 5xx rates and P95 latency with a baseline.",
  ],
  [
    SearchCheck,
    "Verify a diagnosis",
    "Click a citation to read its masked source. Check the tool trace for the searches behind the report. Matching text alone cannot prove causality.",
  ],
  [
    History,
    "Reuse verified fixes",
    "Record severity, owner, cause and resolution. Similar incidents surface saved fixes by error signature overlap. Export a Markdown report.",
  ],
  [
    ShieldCheck,
    "Control data sharing",
    "Local mode uses rules without an AI provider. Groq or Gemini can investigate masked excerpts when configured. Remove confidential details before uploading.",
  ],
] as const;
export function Guide({
  run,
  disabled,
}: {
  run: (log: string, title: string) => Promise<void>;
  disabled: boolean;
}) {
  const [keys, set] = useState<Key[]>([]),
    [busy, select] = useState(-1),
    [error, fail] = useState("");
  const load = () => {
    fail("");
    fetch("/practice/expected.json")
      .then((r) => r.json())
      .then(set)
      .catch(() => fail("The practice logs could not be loaded."));
  };
  useEffect(() => {
    load();
  }, []);
  return (
    <>
      <section id="practice" className="practice">
        <div className="eyebrow">PRACTICE LAB</div>
        <h2>Try out sample logs for testing</h2>
        <p>
          Pick a synthetic incident. Run it in the mode selected above, then
          open the answer key in your report to check your findings.
        </p>
        {error && (
          <p role="alert">
            {error} <button onClick={load}>Retry</button>
          </p>
        )}
        {keys.map((k, i) => {
          const [title, question, tag] = cases[i],
            url = "/practice/" + k.file.replace(".log", ".txt");
          return (
            <div className="scenario" key={k.file}>
              <div>
                <small>
                  {tag} · {k.lineCount.toLocaleString("en-US")} lines
                </small>
                <strong>{title}</strong>
                <p>{question}</p>
              </div>
              <div className="actions">
                <a
                  aria-label={"Download " + title}
                  href={url}
                  download={k.file}
                >
                  <Download />
                  Log
                </a>
                <button
                  disabled={disabled || busy !== -1}
                  aria-label={"Run " + title}
                  onClick={async () => {
                    select(i);
                    fail("");
                    try {
                      const r = await fetch(url);
                      if (!r.ok) throw Error();
                      await run((await r.text()).trimEnd(), k.file);
                    } catch {
                      fail("Sample unavailable.");
                    } finally {
                      select(-1);
                    }
                  }}
                >
                  {busy === i ? "Opening…" : "Run"}
                  <ArrowRight />
                </button>
              </div>
            </div>
          );
        })}
      </section>
      <section id="guide" className="guide">
        <div className="eyebrow">
          <BookOpen /> VISITOR GUIDE
        </div>
        <h2>How LogSleuth works</h2>
        <p>
          LogSleuth helps you investigate an outage from application and server
          logs. Start with a symptom, follow the evidence, and record what fixed
          it.
        </p>
        <div className="capabilities">
          {features.map(([Icon, title, body]) => (
            <div key={title}>
              <strong>
                <Icon />
                {title}
              </strong>
              <p>{body}</p>
            </div>
          ))}
        </div>
        <p>
          Guest logs expire after 24 hours. Sign in before uploading to keep
          your saved resolutions across sessions. Guest history stays separate.
        </p>
        <a href="/walkthrough.webm" target="_blank" rel="noreferrer">
          Watch the 16-second walkthrough <ArrowRight />
        </a>
      </section>
    </>
  );
}
export function Answer({
  title,
  lines,
  jump,
}: {
  title: string;
  lines: string[];
  jump: (n: number) => void;
}) {
  const [key, set] = useState<Key>();
  useEffect(() => {
    if (!/^0[123]-[a-z0-9-]+\.log$/.test(title)) return;
    fetch("/practice/expected.json")
      .then((r) => r.json())
      .then((keys: Key[]) =>
        set(keys.find((k) => k.file === title && k.lineCount === lines.length)),
      )
      .catch(() => {});
  }, [title, lines]);
  if (!key) return null;
  return (
    <details className="insights answer">
      <summary>
        Practice answer key · {key.evidenceLines.length} evidence lines ·{" "}
        {key.decoyLines.length} distractions
      </summary>
      <p>
        These are the sample creator’s expected findings, separate from the
        investigation report.
      </p>
      <strong>Expected cause</strong>
      <p>{key.rootCause}</p>
      <strong>Suggested fix</strong>
      <p>{key.suggestedFix}</p>
      {[key.evidenceLines, key.decoyLines].map((list, i) => (
        <div key={i}>
          <h3>{i ? "Unrelated events" : "Evidence to inspect"}</h3>
          {list.map((x) => (
            <div className="event" key={x.line}>
              <button className="cite" onClick={() => jump(x.line)}>
                L{x.line}
              </button>{" "}
              {x.note}
            </div>
          ))}
        </div>
      ))}
    </details>
  );
}
const tour = [
  [
    ".editor .row",
    "Start with a log",
    "Paste text or drop files into the workspace. LogSleuth combines service logs so you can follow one failure across different systems.",
  ],
  [
    ".foot",
    "Choose who analyzes it",
    "Local mode uses rules and sends nothing to an AI provider. With Groq or Gemini, masked excerpts leave this server. This tour uses local mode.",
  ],
  [
    "#practice h2",
    "Try a sample incident",
    "These three synthetic cases include answer keys. For this tour, open a shorter checkout outage. This adds a sample to History.",
  ],
  [
    ".report .tabs",
    "Check the diagnosis",
    "Read the likely cause and confidence. Select a green line number after the tour to highlight the underlying log. The tool trace shows how the report was built.",
  ],
  [
    ".insights summary",
    "Follow the failure",
    "Expand Incident replay to follow request r42 from the gateway to the database and payments service. Look for three database errors in one minute.",
  ],
  [
    ".resolution summary",
    "Save what worked",
    "Record a confirmed cause and solution under Incident resolution. Run the same sample again to retrieve your fix. History lets you reopen reports and manage saved incidents.",
  ],
];
export function Tour({
  step,
  next,
  close,
}: {
  step: number;
  next: (i: number) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [selector, title, body] = tour[step];
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    function place() {
      const target = document.querySelector(selector) as HTMLElement | null;
      if (!target) return;
      target.scrollIntoView({ block: "center", behavior: "instant" });
      const rect = target.getBoundingClientRect();
      const height = dialog.offsetHeight;
      if (innerHeight - rect.bottom < height + 24 && rect.top < height + 24)
        window.scrollBy(0, rect.top - 45);
      const r = target.getBoundingClientRect();
      dialog.style.top =
        Math.max(
          8,
          Math.min(
            innerHeight - height - 10,
            r.bottom + height + 20 < innerHeight
              ? r.bottom + 14
              : r.top - height - 14,
          ),
        ) + "px";
      dialog.style.left =
        Math.max(10, Math.min(innerWidth - dialog.offsetWidth - 10, r.left)) +
        "px";
      const spot = dialog.querySelector("aside")!;
      Object.assign(spot.style, {
        top: r.top - 5 + "px",
        left: r.left - 5 + "px",
        width: r.width + 10 + "px",
        height: r.height + 10 + "px",
      });
    }
    place();
    const ob = new MutationObserver(place);
    ob.observe(document.querySelector("main")!, {
      childList: true,
      subtree: true,
    });
    addEventListener("resize", place);
    return () => {
      ob.disconnect();
      removeEventListener("resize", place);
      dialog.close();
    };
  }, [step]);
  return (
    <dialog
      className="tour"
      ref={ref}
      aria-labelledby="tour-title"
      onCancel={close}
    >
      <aside aria-hidden="true" />
      <div className="eyebrow">
        <Compass /> TOUR · {step + 1} OF 6
        <button aria-label="End tour" onClick={close}>
          <X />
        </button>
      </div>
      <h2 id="tour-title">{title}</h2>
      <p>{body}</p>
      <div className="actions">
        {step > 0 && step !== 3 ? (
          <button onClick={() => next(step - 1)}>Back</button>
        ) : (
          <button onClick={close}>Skip tour</button>
        )}
        <button
          className="primary"
          onClick={() => (step === 5 ? close() : next(step + 1))}
        >
          {step === 2 ? "Open sample" : step === 5 ? "Finish" : "Next"}
          <ArrowRight />
        </button>
      </div>
    </dialog>
  );
}
