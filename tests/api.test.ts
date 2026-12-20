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
