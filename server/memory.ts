import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { redact } from "./tools.ts";
import { inspect, similarity } from "../shared/intelligence.ts";
import { Investigation } from "./jobs.ts";
const schema = new mongoose.Schema(
  {
    owner: String,
    incident: String,
    title: String,
    state: String,
    severity: String,
    assignee: String,
    notes: String,
    cause: String,
    solution: String,
    signatures: [String],
    opened: Date,
    resolved: Date,
    expires: { type: Date, expires: 0 },
  },
  { timestamps: true },
);
schema.index({ owner: 1, incident: 1 }, { unique: true });
schema.index({ owner: 1, state: 1, updatedAt: -1 });
const Memory = mongoose.model("Memory", schema);
const text = z.string().trim().max(2000).transform(redact);
const form = z.strictObject({
  severity: z.enum(["P0", "P1", "P2", "P3"]),
  assignee: text,
  notes: text,
  cause: text,
  solution: text,
  state: z.enum(["Investigating", "Mitigated", "Resolved"]),
});
export const memory = Router();
memory.get("/memory", async (_, res) => {
  res.json(
    await Memory.find({ owner: res.locals.owner }, "-owner -signatures")
      .sort({ updatedAt: -1 })
      .limit(100),
  );
});
memory.delete("/memory/:id", async (req, res) => {
  await Memory.deleteOne({ owner: res.locals.owner, incident: req.params.id });
  res.sendStatus(204);
});
memory.all("/investigations/:id/memory", async (req, res) => {
  const owner = res.locals.owner,
    incident = req.params.id;
  const doc =
    mongoose.isObjectIdOrHexString(incident) &&
    (await Investigation.findOne({ _id: incident, owner }));
  if (!doc) {
    res.sendStatus(404);
    return;
  }
  const signatures = inspect(doc.lines).signatures;
  if (req.method === "PUT") {
    const parsed = form.safeParse(req.body);
    if (
      !parsed.success ||
      (parsed.data.state === "Resolved" &&
        (!parsed.data.cause || !parsed.data.solution))
    ) {
      res.status(400).json({
        error: "Provide a confirmed cause and resolution before resolving.",
      });
      return;
    }
    const resolved = parsed.data.state === "Resolved";
    const prior = await Memory.findOne({ owner, incident });
    await Memory.updateOne(
      { owner, incident },
      {
        ...parsed.data,
        signatures,
        opened: doc.createdAt,
        title: doc.title,
        resolved: resolved ? prior?.resolved || new Date() : null,
        expires: res.locals.name
          ? null
          : new Date(doc.createdAt.getTime() + 86400000),
      },
      { upsert: true },
    );
  } else if (req.method !== "GET") {
    res.sendStatus(405);
    return;
  }
  const records = await Memory.find(
    { owner, state: "Resolved", incident: { $ne: incident } },
    "-owner",
  )
    .sort({ updatedAt: -1 })
    .limit(100);
  const matches = records
    .map((r) => ({
      title: r.title,
      cause: r.cause,
      solution: r.solution,
      score: similarity(signatures, r.signatures),
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  res.json({
    current: await Memory.findOne({ owner, incident }, "-owner -signatures"),
    matches,
  });
});
