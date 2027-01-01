// Run with Node and playwright-core installed. Uses a disposable headless profile.
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const assert = require("node:assert/strict");
const width = Number(process.argv[2] || 1920),
  height = Number(process.argv[3] || 1080);
async function main() {
  const browser = await chromium.launch({
    channel: process.env.PETRI_BROWSER || "chrome",
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(pathToFileURL(path.resolve(__dirname, "../out/Petri.html")).href);
    await page.waitForFunction(() => typeof window.petriStats === "function");
    await page.waitForTimeout(300);
    console.log(browser.version(), width, height);
    const search = page.getByRole("searchbox"),
      status = page.locator("#status");
    await search.fill("moon");
    await page.waitForFunction(() => document.querySelector("#status").textContent === "4 results");
    await search.fill("reef");
    await page.waitForFunction(() => document.querySelector("#status").textContent === "29 results");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(750);
    assert.equal(await search.inputValue(), "");
    const box = await page.locator("canvas").boundingBox();
    const sx = Math.max(box.width / 960, box.height / 840),
      sy = Math.max(box.height / 600, box.width / 1230);
    const move = (x, y) =>
      page.mouse.move(box.x + box.width / 2 + (x - 480) * sx, box.y + box.height / 2 + (y - 300) * sy);
    await move(846, 467);
    await page.mouse.down();
    await move(146, 270);
    await page.waitForFunction(() => document.querySelector("#dest").textContent === "Move to Canopy");
    await page.mouse.up();
    await page.waitForFunction(() =>
      document.querySelector("#status").textContent.includes("to Canopy"),
    );
    await page.keyboard.press("Control+z");
    await page.waitForFunction(() =>
      document.querySelector("#status").textContent.includes("back in Reef"),
    );
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.waitForFunction(() => document.querySelector("#scale").textContent === "120%");
    await page.getByRole("button", { name: "Reset zoom" }).click();
    await page.waitForFunction(() => document.querySelector("#scale").textContent === "100%");
    console.log("search, reset, drag, undo and zoom passed");
    // Optional stress test. Force a synchronous read of the actual raster
    // on each callback, separate from the normal browser cadence test.
    if (process.argv.includes("--readback")) {
      await page.evaluate(() => {
        const ctx = document.querySelector("canvas").getContext("2d");
        window.reads = 0;
        window.changes = 0;
        let prev = -1;
        function sample() {
          const { width, height } = ctx.canvas;
          const rgba = ctx.getImageData(0, 0, width, height).data;
          let checksum = 0;
          for (let i = 0; i < rgba.length; i += 8172) checksum = (checksum * 31 + rgba[i]) | 0;
          if (checksum !== prev) changes++;
          prev = checksum;
          reads++;
          requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
      });
    }
    // Count frames in the browser compositor independently of rAF. This
    // tracing session is scoped to the one-page temporary browser.
    let trace;
    const presented = [];
    if (process.argv.includes("--trace")) {
      trace = await browser.newBrowserCDPSession();
      trace.on("Tracing.dataCollected", ({ value }) => {
        for (const e of value)
          if (e.name === "Display::FrameDisplayed" && e.ph === "I") presented.push(e.ts);
      });
      await trace.send("Tracing.start", { categories: "viz", options: "record-as-much-as-possible" });
    }
    await page.keyboard.press("F2");
    await page.waitForFunction(
      () => document.querySelector("#action").getAttribute("aria-pressed") === "true",
    );
    await page.waitForFunction(
      () =>
        document.querySelector("#status").textContent.includes("back in Reef") &&
        document.querySelector("#action").getAttribute("aria-pressed") === "false",
      {},
      { timeout: 25000 },
    );
    const result = await page.evaluate(() => window.petriStats());
    console.log(JSON.stringify(result));
    if (trace) {
      const done = new Promise((resolve) => trace.once("Tracing.tracingComplete", resolve));
      await trace.send("Tracing.end");
      await done;
      presented.sort((a, b) => a - b);
      const gaps = presented
        .slice(1)
        .map((t, i) => (t - presented[i]) / 1000)
        .sort((a, b) => a - b);
      const seconds = (presented.at(-1) - presented[0]) / 1e6;
      const fps = gaps.length / seconds;
      console.log({
        composited: presented.length,
        seconds,
        fps,
        p95ms: gaps[Math.ceil(0.95 * gaps.length) - 1],
        over20ms: gaps.filter((n) => n > 20).length,
      });
      assert.ok(seconds >= 19 && fps >= 60, "Incomplete trace or compositor under 60 fps");
    }
    if (process.argv.includes("--readback")) {
      const raster = await page.evaluate(() => ({ reads, changes }));
      console.log(raster);
      assert.ok(raster.changes > 100);
    }
    assert.deepEqual(errors, []);
    assert.match(await status.textContent(), /back in Reef/);
    assert.ok(result.ms >= 19000);
    if (!process.argv.includes("--readback"))
      assert.ok(result.fps >= 59.5 && result.p95Interval < 17.5, "Below 60 Hz target");
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
