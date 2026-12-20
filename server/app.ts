import { groq, ProviderError } from "./groq.ts";
import express from "express";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { demo, gemini, investigate, type Provider } from "./agent.ts";
import { redact } from "./tools.ts";
const Investigation = mongoose.model(
  "Investigation",
  new mongoose.Schema({
    owner: String,
    title: String,
    mode: String,
    status: String,
    error: String,
    lines: [String],
    steps: [Object],
    report: Object,
    feedback: Number,
    createdAt: { type: Date, default: Date.now, expires: 86400 },
  }),
);
export function createApp(mock: Provider = demo) {
  const app = express();
  const live = !!(process.env.GEMINI_API_KEY && process.env.GEMINI_MODEL);
  app.disable("x-powered-by");
  app.use((_, res, next) => {
    res.set({
      "Content-Security-Policy":
        "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    next();
  });
  app.use(express.static("dist"));
  app.use(
    "/api",
    rateLimit({ limit: 180, windowMs: 60000 }),
    express.json({ limit: "12mb" }),
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      const session = req.headers.cookie?.match(
        /(?:^|; *)ls=([a-f0-9-]{36})(?:;|$)/,
      )?.[1];
      res.locals.owner = session || randomUUID();
      if (!session)
        res.cookie("ls", res.locals.owner, {
          httpOnly: true,
          sameSite: "strict",
          secure: req.secure,
          maxAge: 86400000,
        });
      next();
    },
  );
  app.get("/api/config", (_, res) => {
    res.json({ live, groq: !!process.env.GROQ_API_KEY });
  });
  app.post(
    "/api/investigations",
    rateLimit({ limit: 12, windowMs: 60000 }),
    async (req, res) => {
      const data = z
        .strictObject({
          log: z.string().min(1),
          title: z.string().trim().min(1).max(100),
          mode: z.enum(["demo", "groq", "gemini"]),
        })
        .safeParse(req.body);
      if (
        !data.success ||
        !data.data.log.trim() ||
        /[\0\uFFFD]/.test(data.data.log)
      ) {
        res.status(400).json({ error: "Provide a nonempty UTF-8 text log." });
        return;
      }
      const { mode, log, title } = data.data;
      if (mode === "groq" && !process.env.GROQ_API_KEY) {
        res.status(400).json({ error: "Groq is not configured." });
        return;
      }
      if (mode === "gemini" && !live) {
        res.status(400).json({ error: "Gemini is not configured." });
        return;
      }
      if (Buffer.byteLength(log) > 5242880) {
        res.status(413).json({ error: "Log exceeds 5 MiB." });
        return;
      }
      const normalized = log.replace(/\r\n?/g, "\n");
      if (
        normalized.split("\n", 50001).length > 50000 ||
        normalized.split("\n").some((l) => l.length > 8192)
      ) {
        res.status(413).json({
          error: "Maximum 50,000 lines and 8,192 characters per line.",
        });
        return;
      }
      const lines = redact(normalized).split("\n");
      if (lines.length > 50000 || lines.some((l) => l.length > 8192)) {
        res.status(413).json({
          error: "Maximum 50,000 lines and 8,192 characters per line.",
        });
        return;
      }
      const doc = await Investigation.create({
        title: redact(title),
        lines,
        mode,
        owner: res.locals.owner,
        status: "running",
      });
      res.status(202).json({ id: doc.id });
      const save = (fields: object) =>
        Investigation.updateOne({ _id: doc._id }, fields).exec();
      void Promise.resolve()
        .then(() =>
          investigate(
            lines,
            mode === "gemini" ? gemini() : mode === "groq" ? groq() : mock,
            async (step) => {
              await save({ $push: { steps: step } });
            },
          ),
        )
        .then((report) => save({ $set: { report, status: "complete" } }))
        .catch((err) =>
          save({
            $set: {
              status: "failed",
              error:
                err instanceof ProviderError
                  ? err.message
                  : "Investigation stopped. Check model access or retry with a shorter log.",
            },
          }),
        )
        .catch(() => console.error("Could not persist investigation"));
    },
  );
  app.get("/api/investigations", async (_, res) => {
    res.json(
      await Investigation.find(
        { owner: res.locals.owner },
        "title createdAt mode status",
      )
        .sort({ createdAt: -1 })
        .limit(50),
    );
  });
  app.param("id", (req, res, next, id) => {
    if (!mongoose.isObjectIdOrHexString(id)) {
      res.sendStatus(404);
      return;
    }
    res.locals.query = { _id: id, owner: res.locals.owner };
    next();
  });
  app.get("/api/investigations/:id", async (_, res) => {
    const d = await Investigation.findOne(res.locals.query, "-owner");
    if (!d) {
      res.sendStatus(404);
      return;
    }
    res.json(d);
  });
  app.patch("/api/investigations/:id", async (req, res) => {
    const rating = z
      .union([z.literal(1), z.literal(-1)])
      .safeParse(req.body?.feedback);
    if (!rating.success) {
      res.sendStatus(400);
      return;
    }
    const r = await Investigation.updateOne(res.locals.query, {
      feedback: rating.data,
    });
    res.sendStatus(r.matchedCount ? 204 : 404);
  });
  app.delete("/api/investigations/:id", async (_, res) => {
    const r = await Investigation.deleteOne(res.locals.query);
    res.sendStatus(r.deletedCount ? 204 : 404);
  });
  app.get("/api/investigations/:id/events", async (req, res) => {
    res.set({ "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" });
    let cursor = 0;
    for (let i = 0; i < 600 && !res.destroyed; i++) {
      const doc = await Investigation.findOne(
        res.locals.query,
        "steps status report error",
      ).lean();
      if (!doc) {
        res.end();
        return;
      }
      for (const step of doc.steps.slice(cursor)) {
        res.write("data: " + JSON.stringify({ step }) + "\n\n");
        cursor++;
      }
      if (doc.status !== "running") {
        res.end(
          "data: " +
            JSON.stringify({
              status: doc.status,
              report: doc.report,
              error: doc.error,
            }) +
            "\n\n",
        );
        return;
      }
      await new Promise((r) => setTimeout(r, 350));
    }
    res.end();
  });
  app.use(((err, req, res, next) => {
    if (res.headersSent) return next(err);
    res.status(err.status || 500).json({
      error:
        err.status === 413
          ? "Request too large."
          : "Cannot process this request.",
    });
  }) as express.ErrorRequestHandler);
  return app;
}
