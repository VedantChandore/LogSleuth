import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1380, height: 940 },
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name) => page.getByRole("button", { name });
  await page.goto("http://127.0.0.1:4173");
  await button(/Nginx/).waitFor();
  await page.screenshot({ path: "docs/workspace.png" });
  await button(/Nginx/).click();
  await page.locator(".report .cite").first().click();
  assert.match(
    await page.locator("#selected").innerText(),
    /Connection refused/,
  );
  await page.screenshot({ path: "docs/report.png" });
  await page.getByText(/Compare incidents & trace requests/).click();
  await page.getByText("pay-a9 · 3 matches").waitFor();
  await page.getByText(/Compare incidents & trace requests/).click();
  await button(/Tool trace/).click();
  await page.locator(".report summary").first().click();
  assert.equal(await page.locator(".report summary").count(), 5);
  await button(/^Report$/).click();
  await button("Helpful").first().click();
  await page.locator("[aria-label=Helpful].chosen").waitFor();
  await Promise.all([
    page.waitForEvent("download"),
    button("Export report").click(),
  ]);
  await page.getByRole("link", { name: "History", exact: true }).click();
  await page.locator(".entry a").first().click();
  await page.locator(".verified").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await fits();
  await page.getByText("New investigation").click();
  await fits();
  await page.locator("input[type=file]").setInputFiles("public/oom.txt");
  await button("Investigate").click();
  await page.getByText(/Container terminated by/).waitFor();
  await page.getByText(/Compare incidents & trace requests/).click();
  await page.getByLabel("Baseline investigation").selectOption({ index: 1 });
  await page.getByText(/changed patterns/).waitFor();
  await fits();
  await page.getByText("New investigation").click();
  await page.locator("textarea").fill("INFO Hello");
  await button("Investigate").click();
  await page.getByText("Insufficient evidence").waitFor();
  assert.deepEqual(errors, []);
  console.log("Browser workflows passed");
} finally {
  await browser.close();
}
