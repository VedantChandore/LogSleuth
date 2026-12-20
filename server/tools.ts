import { z } from "zod";
import { RE2JS } from "re2js";

export function redact(input: string) {
  return input
    .replace(
      /-----BEGIN [^\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^\n]*PRIVATE KEY-----|$)/g,
      (s) =>
        s
          .split("\n")
          .map(() => "[PRIVATE KEY]")
          .join("\n"),
    )
    .replace(/(\/\/)[^/\s@]+@/g, "$1[LOGIN]@")
    .replace(/((?:set-)?cookie[ \t]*:[ \t]*)[^\n]*/gi, "$1[COOKIE]")
    .replace(/(bearer|basic)[ \t]+[\w.+=/-]+/gi, "$1 [TOKEN]")
    .replace(
      /(["']?(?:api[_-]?key|password|passwd|secret|access[_-]?token|token|authorization|cookie|x-api-key)["']?[ \t]*[:=][ \t]*)(?:"[^"\n]*"|'[^'\n]*'|[^\s,;]+)/gi,
      "$1[SECRET]",
    )
    .replace(
      /\b(?:gsk_[A-Za-z0-9_-]{16,}|sk-[\w-]{10,}|AIza[\w-]{25,}|AKIA[A-Z0-9]{16}|gh[pousr]_[\w-]+|eyJ[\w-]+\.[\w-]+\.[\w-]+)\b/g,
      "[TOKEN]",
    )
    .replace(/[\w.+-]{1,128}@[\w.-]+\.\w+/g, "[EMAIL]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[IP]")
    .replace(
      /(?<![\w:])(?:[a-f\d]{0,4}:){3,7}[a-f\d]{0,4}(?![\w:])|::1\b/gi,
      "[IP]",
    );
}
const pattern = z.string().min(1).max(96);
export const call = z.discriminatedUnion("name", [
  z.strictObject({ name: z.literal("search_logs"), pattern }),
  z.strictObject({ name: z.literal("first_occurrence"), pattern }),
  z.strictObject({
    name: z.literal("get_lines"),
    start: z.int().positive(),
    end: z.int().positive(),
  }),
  z.strictObject({
    name: z.literal("error_histogram"),
    bucket: z.enum(["minute", "hour"]),
  }),
  z.strictObject({ name: z.literal("group_errors") }),
]);
export type Call = z.infer<typeof call>;
export type Row = { line: number; quote: string };
export type Result = { rows: Row[]; counts: [string, number][] };
export const failure =
  /\b(error|fatal|panic|critical|exception|oomkilled|5\d\d)\b/i;
export function runTool(lines: string[], raw: unknown): Result {
  const c = call.parse(raw),
    rows: Row[] = [],
    groups = new Map<string, number>();
  const add = (i: number) =>
    rows.push({ line: i + 1, quote: lines[i].slice(0, 320) });
  if (c.name === "get_lines") {
    if (c.end > lines.length || c.start > c.end || c.end - c.start >= 12)
      throw Error("Invalid line range");
    for (let i = c.start - 1; i < c.end; i++) add(i);
  } else if ("pattern" in c) {
    if (/[{}]/.test(c.pattern)) throw Error("Counted repetitions disabled");
    const re = RE2JS.compile(c.pattern, RE2JS.CASE_INSENSITIVE);
    for (let i = 0; i < lines.length; i++)
      if (re.test(lines[i])) {
        add(i);
        if (c.name === "first_occurrence" || rows.length === 8) break;
      }
  } else {
    for (const l of lines) {
      if (!failure.test(l)) continue;
      const stamp = l.match(/(?:\d{4}-\d\d-\d\d[T ])?\d\d:\d\d(?=:\d\d)/)?.[0];
      const key =
        c.name === "group_errors"
          ? l
              .replace(/^.*?\b(error|fatal|panic|critical)\b\s*/i, "")
              .replace(/\d{4,}/g, "#")
              .slice(0, 100)
          : stamp
            ? c.bucket === "hour"
              ? stamp.slice(0, -3) + ":00"
              : stamp
            : "Undated";
      groups.set(key, (groups.get(key) || 0) + 1);
    }
  }
  const counts = [...groups.entries()]
    .sort((a, b) =>
      c.name === "group_errors" ? b[1] - a[1] : a[0].localeCompare(b[0]),
    )
    .slice(0, 20);
  return { rows, counts };
}
