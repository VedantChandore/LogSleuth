import { z } from "zod";
const evidence = z.strictObject({
  line: z.int().positive(),
  quote: z.string().trim().min(1).max(320),
});
const claim = z.strictObject({
  text: z.string().trim().min(1).max(500),
  evidence: z.array(evidence).min(1).max(5),
});
export const report = z.strictObject({
  cause: claim.nullable(),
  confidence: z.enum(["low", "medium", "high"]),
  timeline: z.array(claim).max(10),
  fix: z.string().min(1).max(700),
});
export type Report = z.infer<typeof report>;
export function verify(raw: unknown, lines: string[], seen: Set<number>) {
  const parsed = report.parse(raw);
  function check(item: Report["timeline"][number]) {
    return {
      ...item,
      evidence: item.evidence.map((e) => ({
        ...e,
        valid:
          seen.has(e.line) &&
          !!lines[e.line - 1]?.slice(0, 320).includes(e.quote),
      })),
    };
  }
  const cause = parsed.cause ? check(parsed.cause) : null;
  const timeline = parsed.timeline
    .map(check)
    .sort((a, b) => a.evidence[0].line - b.evidence[0].line);
  const refs = [
    ...(cause?.evidence || []),
    ...timeline.flatMap((t) => t.evidence),
  ];
  const verified = refs.filter((e) => e.valid).length;
  return {
    ...parsed,
    cause,
    timeline,
    verified,
    total: refs.length,
    confidence: !cause || verified !== refs.length ? "low" : parsed.confidence,
  };
}
