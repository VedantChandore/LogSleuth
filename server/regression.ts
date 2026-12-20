import { Router } from "express";
import { z } from "zod";
import { metrics, parse, assessment } from "../shared/intelligence.ts";
import { Investigation } from "./jobs.ts";
export const regression = Router();
const window = z
  .string()
  .min(1)
  .max(5242880)
  .refine((s) => s.split("\n", 50001).length <= 50000);
regression.post("/deployment-check", (req, res) => {
  const input = z
    .strictObject({ before: window, after: window })
    .safeParse(req.body);
  if (!input.success) {
    res.status(400).json({
      error: "Provide before and after logs, up to 50,000 lines each.",
    });
    return;
  }
  const summarize = (s: string) => metrics(s.split("\n").map(parse));
  const before = summarize(input.data.before),
    after = summarize(input.data.after);
  const explanation = assessment(before, after);
  res.json({
    before,
    after,
    verdict:
      before.n < 20 || after.n < 20
        ? "insufficient"
        : explanation.startsWith("Review")
          ? "review"
          : "pass",
    explanation,
  });
});
regression.get("/investigations/:id/baseline", async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) {
    res.status(404).json({ error: "Unknown investigation" });
    return;
  }
  const owner = res.locals.owner;
  const current = await Investigation.findOne(
    { _id: req.params.id, owner },
    "createdAt lines",
  ).lean();
  if (!current) {
    res.status(404).json({ error: "Unknown investigation" });
    return;
  }
  const services = (lines: string[]) => {
    const groups = new Map<string, ReturnType<typeof parse>[]>();
    lines.forEach((line, i) => {
      const e = parse(line, i);
      if (!e.status || e.service === "app") return;
      const group = groups.get(e.service) || [];
      group.push(e);
      groups.set(e.service, group);
    });
    return new Map(
      [...groups].map(([service, events]) => [service, metrics(events)]),
    );
  };
  const now = services(current.lines),
    history = new Map<string, number[]>();
  for await (const doc of Investigation.find(
    { owner, createdAt: { $lt: current.createdAt }, status: "complete" },
    "lines",
  )
    .sort({ createdAt: -1 })
    .limit(10)
    .lean()
    .cursor()) {
    for (const [name, m] of services(doc.lines)) {
      if (!now.has(name) || m.n < 20) continue;
      const rates = history.get(name) || [];
      rates.push(m.rate!);
      history.set(name, rates);
    }
  }
  res.json(
    [...now].flatMap(([service, m]) => {
      const rates = history.get(service) || [];
      if (rates.length < 3 || m.n < 20) return [];
      rates.sort((a, b) => a - b);
      const median =
        (rates[Math.floor(rates.length / 2)] +
          rates[Math.floor((rates.length - 1) / 2)]) /
        2;
      return [
        {
          service,
          windows: rates.length,
          median,
          current: m.rate,
          review: m.rate! - median >= 2,
        },
      ];
    }),
  );
});
