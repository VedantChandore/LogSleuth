import { test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import mongoose from "mongoose";
import { createApp } from "../server/app.ts";
test("full investigation lifecycle with real MongoDB and session isolation", async (t) => {
  await mongoose.connect(
    process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/logsleuth_test",
    { serverSelectionTimeoutMS: 4000 },
  );
  t.after(() => mongoose.disconnect());
  const app = createApp(),
    client = request.agent(app),
    base = "/api/investigations";
  await client
    .post(base)
    .send({ title: "empty", mode: "demo", log: " " })
    .expect(400);
  await client
    .post(base)
    .send({ title: "bad", mode: "demo", log: "x".repeat(8193) })
    .expect(413);
  const {
    body: { id },
  } = await client
    .post(base)
    .send({
      title: "test",
      mode: "demo",
      log: "Bearer hidden\nERROR pool exhausted\nERROR 500",
    })
    .expect(202);
  const url = base + "/" + id;
  await request(app).get(url).expect(404);
  const events = await client
    .get(url + "/events")
    .timeout(8000)
    .expect(200);
  assert.match(events.text, /error_histogram/);
  assert.match(events.text, /"status":"complete"/);
  const { body } = await client.get(url).expect(200);
  assert.equal(body.steps.length, 5);
  assert.doesNotMatch(JSON.stringify(body), /hidden/);
  assert.match(body.report.cause.text, /pool/);
  await client.patch(url).send({ feedback: 0 }).expect(400);
  await client.patch(url).send({ feedback: 1 }).expect(204);
  assert.equal((await client.get(url)).body.feedback, 1);
  assert.equal((await client.get(base)).body[0]._id, id);
  await client.delete(url).expect(204);
  await client.get(url).expect(404);
});
test("account isolation, resolution memory, regression gates and lease recovery", async (t) => {
  await mongoose.connect(
    process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/logsleuth_test",
  );
  const { Investigation, claim } = await import("../server/jobs.ts");
  const app = createApp(),
    a = request.agent(app),
    b = request.agent(app),
    name = "qa" + Date.now(),
    credentials = { name, password: "synthetic-password" };
  t.after(async () => {
    const u = await mongoose.model("User").findOne({ name });
    if (u) {
      for (const model of ["Memory", "Session", "Investigation"])
        await mongoose.model(model).deleteMany({ owner: u.id });
      await u.deleteOne();
    }
    await mongoose.disconnect();
  });
  await a.post("/api/auth/register").send(credentials).expect(200);
  await b.post("/api/auth/register").send(credentials).expect(409);
  await b
    .post("/api/auth/login")
    .send({ ...credentials, password: "wrong-secret" })
    .expect(401);
  const good = Array(20).fill("INFO service=frontend GET / 200").join("\n");
  const bad = good.replace("200", "502") + "\nERROR pool exhausted";
  const gate = await a
    .post("/api/deployment-check")
    .send({ before: good, after: bad })
    .expect(200);
  assert.equal(gate.body.verdict, "review");
  const create = async (log: string) => {
    const r = await a
      .post("/api/investigations")
      .send({ title: "window", mode: "demo", log })
      .expect(202);
    const url = "/api/investigations/" + r.body.id;
    await a.get(url + "/events").expect(200);
    return url;
  };
  for (let i = 0; i < 3; i++) await create(good);
  const first = await create(bad);
  assert.equal((await a.get(first + "/baseline")).body[0].review, true);
  const form = {
    state: "Resolved",
    severity: "P1",
    cause: "Pool exhausted",
    solution: "Release clients",
    notes: "",
    assignee: "QA",
  };
  await a
    .put(first + "/memory")
    .send({ ...form, cause: "" })
    .expect(400);
  await a
    .put(first + "/memory")
    .send(form)
    .expect(200);
  await b.get(first + "/memory").expect(404);
  await b
    .put(first + "/memory")
    .send(form)
    .expect(404);
  const second = await create(bad);
  assert.equal((await a.get(second + "/memory")).body.matches[0].score, 100);
  await a.post("/api/auth/logout").expect(204);
  await a.get(first).expect(404);
  await a.post("/api/auth/login").send(credentials).expect(200);
  assert.equal((await a.get("/api/memory")).body.length, 1);
  await a
    .put(first + "/memory")
    .send({ ...form, state: "Investigating" })
    .expect(200);
  assert.equal((await a.get(second + "/memory")).body.matches.length, 0);
  const id = first.split("/").pop();
  await Investigation.updateOne(
    { _id: id },
    { status: "running", lease: new Date(0) },
  );
  const claims = await Promise.all([
    claim(undefined, id),
    claim(undefined, id),
  ]);
  assert.equal(claims.filter(Boolean).length, 1);
  assert.equal((await a.get(first)).body.status, "complete");
});
