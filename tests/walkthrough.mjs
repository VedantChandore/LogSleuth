import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const video = process.env.RECORD_DEMO;
const size = { width: 1280, height: 850 };
const page = await browser.newPage({ viewport: size });
let stop = false;
async function capture() {
  if (!video) return;
  const encoder = spawn(
    process.env.FFMPEG || "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-f",
      "image2pipe",
      "-framerate",
      "6",
      "-c:v",
      "mjpeg",
      "-i",
      "pipe:0",
      "-c:v",
      "libvpx",
      "-b:v",
      "1500k",
      "-pix_fmt",
      "yuv420p",
      "public/walkthrough.webm",
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
  const closed = once(encoder, "close");
  while (!stop) {
    const start = Date.now();
    const frame = await page.screenshot({ type: "jpeg", quality: 93 });
    if (!encoder.stdin.write(frame)) await once(encoder.stdin, "drain");
    await page.waitForTimeout(Math.max(0, 167 - Date.now() + start));
  }
  encoder.stdin.end();
  assert.equal((await closed)[0], 0);
}
let recording;
const pause = async (ms = 1200) => {
  if (video) await page.waitForTimeout(ms);
};
const button = (name) => page.getByRole("button", { name, exact: true });
page.setDefaultTimeout(9000);
try {
  await page.goto(process.env.APP_URL || "http://127.0.0.1:4173");
  await page.getByText("What went wrong?").waitFor();
  recording = capture();
  await pause(1800);
  await page.getByText(/Replay a multi-service/).click();
  await page.locator(".verified").waitFor();
  await pause(2200);
  await page.getByText(/Incident replay ·/).click();
  await page.getByText(/3 errors vs median/).waitFor();
  await page.getByLabel("Replay speed").selectOption("2");
  await button("Play").click();
  await page.getByText("Event 12 / 12").waitFor();
  await pause();
  await page.getByText(/Incident replay ·/).click();
  await page.getByText(/Incident resolution ·/).click();
  await page.getByLabel("state", { exact: true }).selectOption("Resolved");
  await page
    .getByLabel("cause", { exact: true })
    .fill("Checkout exhausted the database connection pool");
  await page
    .getByLabel("solution", { exact: true })
    .fill("Released idle clients and verified recovery");
  await button("Save incident").click();
  await page.getByText("Incident saved").waitFor();
  await pause(2000);
  await page.getByText("New investigation").click();
  await page.getByText(/Replay a multi-service/).click();
  await page.getByText(/1 similar fixes/).click();
  await page.getByText(/100% signature overlap/).waitFor();
  await pause(2600);
  if (!video) {
    await page.getByText("New investigation").click();
    await page
      .locator("input[type=file]")
      .setInputFiles(
        ["proxy", "db"].map((service, i) => ({
          name: service + ".log",
          mimeType: "text/plain",
          buffer: Buffer.from(
            "12:01:0" + (2 - i) + " ERROR trace_id=x " + service + " timeout",
          ),
        })),
      );
    await button("Investigate").click();
    await page.getByText(/1 cross-service trails/).click();
    assert.match(
      await page.locator(".lines").innerText(),
      /db.log:1.*[\s\S]*proxy.log:1/,
    );
  }
  console.log("Replay, resolution and memory passed");
} finally {
  stop = true;
  await recording;
  await page.context().close();

  await browser.close();
}
