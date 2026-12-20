export function timestamp(s: string) {
  const m = s.match(
    /\b(?:(\d{4}-\d\d-\d\d)[T ])?(\d\d:\d\d:\d\d(?:\.\d+)?)(Z|[+-]\d\d:?\d\d)?/,
  );
  if (!m) return Infinity;
  const ms = Date.parse((m[1] || "1970-01-01") + "T" + m[2] + (m[3] || "Z"));
  return Number.isFinite(ms) ? ms : Infinity;
}
export function merge(files: { name: string; text: string }[]) {
  return files
    .flatMap((f, i) =>
      f.text
        .replace(
          /-----BEGIN [^\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^\n]*PRIVATE KEY-----|$)/g,
          (block) =>
            block
              .split("\n")
              .map(() => "[PRIVATE KEY]")
              .join("\n"),
        )
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map((text, n) => ({
          time: timestamp(text),
          text:
            "[" +
            (i + 1) +
            "-" +
            f.name.replace(/[^\w.-]/g, "_").slice(0, 48) +
            ":" +
            (n + 1) +
            "] " +
            text,
        })),
    )
    .sort((a, b) => a.time - b.time)
    .map((x) => x.text)
    .join("\n");
}
export function parse(s: string, i: number) {
  const source = s.match(/^\[\d+-([\w.-]+):\d+\] /);
  const body = s.slice(source?.[0].length || 0);
  const service =
    body.match(/\bservice(?:_name)?["']?\s*[:=]\s*["']?([\w.-]+)/i)?.[1] ||
    source?.[1] ||
    "app";
  const id = body.match(
    /\b(?:trace|request|correlation)[_-]?id["']?\s*[:=]\s*["']?([\w.-]+)/i,
  )?.[1];
  const status =
    body.match(/\bstatus(?:_code)?["']?\s*[:=]\s*"?([1-5]\d\d)\b/i)?.[1] ||
    body.match(/\b(?:GET|POST|PATCH|PUT|DELETE) \S+ ([1-5]\d\d)\b/)?.[1];
  const failed =
    /\b(?:ERROR|PANIC|FATAL|OOMKilled|CRITICAL|Exception)\b/i.test(body) ||
    Number(status) >= 500;
  const latency =
    body.match(
      /\b(?:latency|duration|elapsed)(?:_?ms)?["']?\s*[:=]\s*"?(\d+(?:\.\d+)?)\s*ms\b/i,
    ) ||
    body.match(
      /\b(?:latency|duration|elapsed)_?ms["']?\s*[:=]\s*"?(\d+(?:\.\d+)?)/i,
    );
  return {
    line: i + 1,
    time: timestamp(body),
    service,
    id,
    status,
    failed,
    ms: latency ? Number(latency[1]) : undefined,
    body,
  };
}
export type Event = ReturnType<typeof parse>;
function median(a: number[]) {
  const s = [...a].sort((x, y) => x - y);
  return (s[Math.floor(s.length / 2)] + s[Math.floor((s.length - 1) / 2)]) / 2;
}
export function metrics(events: Event[]) {
  const requests = events.filter((e) => e.status),
    times = events
      .flatMap((e) => (e.ms === undefined ? [] : [e.ms]))
      .sort((a, b) => a - b);
  return {
    n: requests.length,
    rate: requests.length
      ? (100 * requests.filter((e) => Number(e.status) >= 500).length) /
        requests.length
      : null,
    p95: times[Math.ceil(0.95 * times.length) - 1] ?? null,
    samples: times.length,
  };
}
export function assessment(
  a: ReturnType<typeof metrics>,
  b: ReturnType<typeof metrics>,
) {
  if (a.n < 20 || b.n < 20)
    return "Insufficient data · 20 HTTP responses required per window";
  return b.rate! - a.rate! >= 2 ||
    (a.samples >= 20 && b.samples >= 20 && b.p95! > a.p95! * 1.5)
    ? "Review rollout · regression threshold exceeded"
    : "Within rollout thresholds";
}
export function inspect(lines: string[]) {
  const events = lines
    .map(parse)
    .filter((e) => e.body.trim())
    .sort((a, b) => a.time - b.time);
  const groups = new Map<
    string,
    { pattern: string; count: number; line: number; failed: boolean }
  >();
  const routes = new Map<string, Event[]>(),
    buckets = new Map<string, Map<number, number>>();
  for (const e of events) {
    const pattern = e.body
      .replace(/(?:\d{4}-\d\d-\d\d[T ])?\d\d:\d\d:\d\d(?:\.\d+)?Z?/g, "")
      .replace(
        /\b((?:trace|request|correlation)[_-]?id["']?\s*[:=]\s*["']?)[\w.-]+/gi,
        "$1<*>",
      )
      .replace(/\b[a-f\d-]{16,}\b|\b\d+(?:\.\d+)?(?:ms)?\b/gi, (x) =>
        /^[1-5]\d\d$/.test(x) ? x : "<*>",
      )
      .trim()
      .slice(0, 180);
    const key = e.service + " · " + pattern;
    const group = groups.get(key) || {
      pattern: key,
      count: 0,
      line: e.line,
      failed: e.failed,
    };
    group.count++;
    groups.set(key, group);
    if (e.id) {
      const route = routes.get(e.id) || [];
      route.push(e);
      routes.set(e.id, route);
    }
    if (Number.isFinite(e.time)) {
      const per = buckets.get(e.service) || new Map<number, number>(),
        min = Math.floor(e.time / 60000);
      per.set(min, (per.get(min) || 0) + Number(e.failed));
      buckets.set(e.service, per);
    }
  }
  const spikes = [];
  for (const [service, per] of buckets) {
    const prev: number[] = [];
    for (const [minute, n] of per) {
      if (prev.length >= 5) {
        const typical = median(prev),
          mad = median(prev.map((x) => Math.abs(x - typical)));
        if (n >= typical + Math.max(3, 4.45 * mad))
          spikes.push({ service, minute, n, typical });
      }
      prev.push(n);
      if (prev.length > 30) prev.shift();
    }
  }
  const paths = [...routes].filter(
    ([, r]) => new Set(r.map((e) => e.service)).size > 1,
  );
  const templates = [...groups.values()].sort((a, b) => b.count - a.count);
  return {
    events,
    templates,
    paths,
    spikes,
    metrics: metrics(events),
    signatures: templates
      .filter((t) => t.failed)
      .slice(0, 50)
      .map((t) => t.pattern),
  };
}
export function similarity(a: string[], b: string[]) {
  const union = new Set([...a, ...b]),
    other = new Set(b);
  return union.size
    ? Math.round(
        (100 * [...new Set(a)].filter((k) => other.has(k)).length) / union.size,
      )
    : 0;
}
