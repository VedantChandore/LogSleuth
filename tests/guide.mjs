import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [1360, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 880 } });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await page.goto(process.env.APP_URL || "http://127.0.0.1:4173");
    await click("How it works");
    await page.getByText("Reuse verified fixes").waitFor();
    await click("Take the tour");
    await click("Next");
    await click("Back");
    await page.keyboard.press("Escape");
    await click("Take the tour");
    for (const [i, label] of [
      "Next",
      "Next",
      "Open sample",
      "Next",
      "Next",
      "Finish",
    ].entries()) {
      const dialog = page.getByRole("dialog");
      await dialog.getByText(new RegExp(i + 1 + " OF 6")).waitFor();
      if (i === 3) await page.locator(".verified").waitFor();
      if (i === 1 && process.env.SNAP)
        await page.screenshot({
          path: process.env.SNAP + "/tour" + width + ".png",
        });
      const box = await dialog.boundingBox();
      assert.ok(
        box.x >= 0 &&
          box.x + box.width <= width &&
          box.y >= 0 &&
          box.y + box.height <= 880,
      );
      await click(label);
    }
    await page.locator(".report").waitFor();
    for (const [i, title] of [
      "Deployment failure",
      "Worker restarts",
      "Database timeouts",
    ].entries()) {
      await page.getByText("New investigation").click();
      await click("Try sample logs");
      if (!i && process.env.SNAP)
        await page.screenshot({
          path: process.env.SNAP + "/practice" + width + ".png",
        });
      const [dl] = await Promise.all([
        page.waitForEvent("download"),
        page.getByLabel("Download " + title).click(),
      ]);
      assert.ok(dl.suggestedFilename().endsWith(".log"));
      await click("Run " + title);
      await page.locator(".verified").waitFor();
      await page.locator(".answer summary").click();
      await page.locator(".answer .cite").first().click();
      await page.locator("#selected").waitFor();
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      width,
      "tour, guide, three downloads, reports and answer key jumps passed",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
