import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { groq, ProviderError } from "./groq.ts";
import { demo, gemini, investigate, type Provider } from "./agent.ts";
export const Investigation = mongoose.model(
  "Investigation",
  new mongoose.Schema({
    owner: { type: String, required: true },
    lease: Date,
    worker: String,
    attempts: { type: Number, default: 0 },
    title: String,
    mode: String,
    status: String,
    error: String,
    lines: [String],
    steps: [Object],
    report: Object,
    feedback: Number,
    createdAt: { type: Date, default: Date.now, expires: 86400 },
  })
    .index({ owner: 1, createdAt: -1 })
    .index({ status: 1, lease: 1 }),
);

export async function claim(mock: Provider = demo, id?: string) {
  const worker = randomUUID();
  const doc = await Investigation.findOneAndUpdate(
    {
      status: "running",
      ...(id ? { _id: id } : {}),
      $or: [{ lease: null }, { lease: { $lte: new Date() } }],
    },
    {
      $set: { worker, lease: new Date(Date.now() + 90000), steps: [] },
      $inc: { attempts: 1 },
    },
    { sort: { createdAt: 1 }, returnDocument: "after" },
  );
  if (!doc) return false;
  const filter = { _id: doc._id, worker };
  const beat = setInterval(
    () =>
      void Investigation.updateOne(filter, {
        lease: new Date(Date.now() + 90000),
      })
        .exec()
        .catch(() => {}),
    25000,
  );
  try {
    if (doc.attempts > 3) throw Error("Retry limit");
    const report = await investigate(
      doc.lines,
      doc.mode === "gemini" ? gemini() : doc.mode === "groq" ? groq() : mock,
      async (step) => {
        const r = await Investigation.updateOne(filter, {
          $push: { steps: step },
        });
        if (!r.matchedCount) throw Error("Lease lost");
      },
    );
    await Investigation.updateOne(filter, {
      $set: { status: "complete", report },
      $unset: { worker: 1, lease: 1 },
    });
  } catch (err) {
    await Investigation.updateOne(filter, {
      $set: {
        status: "failed",
        error:
          err instanceof ProviderError
            ? err.message
            : "Investigation stopped. Check model access or try a shorter log.",
      },
      $unset: { worker: 1, lease: 1 },
    });
  } finally {
    clearInterval(beat);
  }
  return true;
}
let active = 0;
export function wake(mock: Provider = demo) {
  if (active >= 2) return;
  active++;
  void claim(mock)
    .then((more) => {
      if (more) setImmediate(() => wake(mock));
    })
    .catch(() => console.error("Worker unavailable"))
    .finally(() => active--);
}
