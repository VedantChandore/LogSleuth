export function analyze(lines: string[]) {
  const traces = new Map<string, number[]>(),
    errors = new Map<string, number[]>();
  function add(map: Map<string, number[]>, key: string, n: number) {
    const items = map.get(key) || [];
    items.push(n);
    map.set(key, items);
  }
  lines.forEach((line, i) => {
    for (const m of line.matchAll(
      /\b(?:x[-_])?(?:trace|request|correlation)[_-]?id["']?\s*[:=]\s*["']?([\w.-]{1,128})/gi,
    ))
      add(traces, m[1], i + 1);
    if (
      !/\b(?:error|fatal|panic|critical|oomkilled|exception|5\d\d)\b/i.test(
        line,
      )
    )
      return;
    const signature =
      line
        .replace(/^.*?\b(?:error|fatal|panic|critical)\b\s*/i, "")
        .replace(/^\d{2,4}[-T:\d .Z]+/, "")
        .replace(
          /\b(?:request|trace|correlation)[_-]?id["']?\s*[:=]\s*["']?[\w.-]+/gi,
          "id=*",
        )
        .replace(/\b[a-f0-9-]{16,}\b|\b\d{4,}\b/gi, "#")
        .trim()
        .slice(0, 180) || "Unclassified error";
    add(errors, signature, i + 1);
  });
  return { errors, traces };
}
export function compare(
  before: Map<string, number[]>,
  after: Map<string, number[]>,
) {
  return [...new Set([...before.keys(), ...after.keys()])]
    .map((key) => {
      const a = before.get(key)?.length || 0,
        b = after.get(key)?.length || 0;
      return { key, a, b, delta: b - a, line: after.get(key)?.[0] };
    })
    .filter((x) => x.delta)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}
