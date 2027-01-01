const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const fs = require("node:fs");
const out = (name) => path.resolve(__dirname, "../out", name);

const tree = process.argv.includes("--tree");
const overview = process.argv.includes("--overview");
const large = process.argv.includes("--large");
const count = large ? 10000 : 167;
async function main() {
  const browser = await chromium.launch({
    channel: process.env.PETRI_BROWSER || "chrome",
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.goto(pathToFileURL(out("Petri-Toolkit.html")).href);
    await page.waitForSelector("canvas");
    assert.equal(await page.innerText("#stats"), "32 nodes · 39 edges");
    await page.selectOption("#theme", "blood");
    await page.selectOption("#shading", "center");
    await page.selectOption("#theme", "glow");
    assert.equal(await page.inputValue("#shading"), "center");
    await page.selectOption("#theme", "classic");
    await page.selectOption("#shading", "flat");
    await page.mouse.click(960, 530);
    await page.waitForSelector("#info");
    const focus = await page.innerText("#name");
    await page.click("#links");
    assert.equal(await page.innerText("#name"), focus);
    await page.click("#fit");
    await page.click("#cells");
    await page.waitForTimeout(750);
    await page.mouse.move(960, 530);
    await page.mouse.wheel(0, -260);
    await page.waitForSelector("#trail button");
    assert.equal(await page.innerText("#trail button:last-child"), "Sol");
    await page.waitForTimeout(300);
    await page.mouse.wheel(0, 260);
    await page.waitForSelector("#trail", { state: "hidden" });
    await page.click("#edit");
    const fixture = JSON.stringify([{ id: 0, children: [{ id: "A" }] }, { id: "B" }]);
    await page.setInputFiles("#file", {
      name: "forest.json",
      mimeType: "application/json",
      buffer: Buffer.from(fixture),
    });
    await page.waitForFunction((text) => document.querySelector("#json").value === text, fixture);
    const download = page.waitForEvent("download");
    await page.click("#save");
    assert.equal(fs.readFileSync(await (await download).path(), "utf8"), fixture);
    await page.click("#apply");
    assert.equal(await page.innerText("#stats"), "3 nodes · 1 edge");
    await page.selectOption("#sample", "tree");
    const searchNode = async (name) => {
      await page.fill("#find", name);
      await page.press("#find", "Enter");
    };
    await searchNode("Canopy");
    await page.click("#enter");
    assert.equal(await page.innerText("#stats"), "4 nodes · 3 edges");
    await searchNode("Fig");
    assert.equal(await page.innerText("#name"), "Fig");
    assert.equal(await page.innerText("#trail button:last-child"), "Orchard");
    await page.click("#trail button:first-child");
    assert.equal(await page.innerText("#stats"), "17 nodes · 16 edges");
    const fixtureDir = fs.mkdtempSync(out("folder-"));
    try {
      for (const name of ["alpha", "beta"]) {
        fs.mkdirSync(path.join(fixtureDir, name));
        fs.writeFileSync(path.join(fixtureDir, name, "example.txt"), "sample content");
      }
      await page.setInputFiles("#directory", fixtureDir);
      await page.waitForFunction(() => document.querySelector("#sample").value === "folder");
      await page.focus("canvas");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      assert.equal(await page.innerText("#stats"), "2 nodes · 1 edge");
      await page.keyboard.press("Backspace");
      assert.equal(await page.innerText("#stats"), "3 nodes · 2 edges");
      await searchNode("alpha");
      await page.click("#enter");
      assert.equal(await page.innerText("#stats"), "2 nodes · 1 edge");
      await searchNode("example.txt");
      const firstPath = await page.innerText("#summary");
      assert.match(firstPath, /14 bytes/);
      await page.press("#find", "Enter");
      assert.notEqual(await page.innerText("#summary"), firstPath);
      await page.click("#edit");
      assert.ok(!(await page.inputValue("#json")).includes("sample content"));
      await page.click("#close");
    } finally {
      fs.rmSync(fixtureDir, { recursive: true });
    }
    if (large) {
      await page.selectOption("#sample", "large");
      await page.waitForTimeout(250);
      assert.equal(await page.innerText("#stats"), "10000 nodes · 12499 edges");
      await page.mouse.click(960, 540);
      await page.waitForSelector("#info");
      const label = await page.innerText("#name");
      assert.match(label, /^R\d\d · \d\d$/);
      await page.waitForTimeout(750);
      await page.click("#links");
      assert.equal(await page.innerText("#name"), label);
      await page.click("#fit");
    }
    await page.selectOption("#sample", "tree");
    const find = page.locator("#find");
    await find.fill("Canopy");
    await find.press("Enter");
    await page.click("#fold");
    await find.fill("");
    assert.equal(await page.innerText("#stats"), "14 nodes · 13 edges");
    await find.fill("Aspen");
    await find.press("Enter");
    await find.fill("");
    assert.equal(await page.innerText("#stats"), "17 nodes · 16 edges");
    assert.equal(await page.innerText("#name"), "Aspen");
    await page.click("#edit");
    await page.fill("#json", '{"nodes":[{"id":0},{"id":0}]}');
    await page.click("#apply");
    assert.match(await page.innerText("#error"), /Duplicate/);
    assert.equal(await page.innerText("#stats"), "17 nodes · 16 edges");
    await page.fill(
      "#json",
      JSON.stringify({
        nodes: [{ id: "<b>A</b>" }, { id: 0 }],
        links: [
          { source: 0, target: 0 },
          { source: 0, target: "<b>A</b>" },
          { source: 0, target: "<b>A</b>" },
        ],
      }),
    );
    await page.click("#apply");
    assert.equal(await page.innerText("#stats"), "2 nodes · 3 edges");
    await page.click("#links");
    await find.fill("<b>");
    await find.press("Enter");
    assert.equal(await page.locator("#name b").count(), 0);
    assert.equal(await page.locator("#neighbors button").count(), 2);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("about:blank");
    // Exercise the actual distributable as an independent ES module.
    await page.evaluate(
      async (source) => {
        const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
        const { createPetri } = await import(url);
        window.createPetri = createPetri;
        URL.revokeObjectURL(url);
        document.body.style = "margin:0;height:100vh";
        const first = createPetri(document.body, {
          data: { id: 0 },
          view: "links",
          position: () => ({ x: 4, y: 5 }),
          color: () => "#33ccff",
        });
        if (first.getPositions().get(0).x !== 4) throw Error("Position accessor ignored");
        window.moves = [];
        window.app = createPetri(document.body, {
          data: { id: "root", children: [{ id: 0 }] },
          view: "links",
          onMove: (n, p) => moves.push([n.id, p]),
        });
        first.focus(0);
        first.destroy();
        if (app.getState().selected !== null || document.querySelectorAll("canvas").length !== 1)
          throw Error("Leaked instance");
        try {
          app.setData({ nodes: [{}] });
        } catch {}
      },
      fs.readFileSync(out("petri.mjs"), "utf8"),
    );
    await page.waitForTimeout(150);
    await page.mouse.move(960, 71);
    await page.mouse.down();
    await page.mouse.move(860, 171);
    await page.mouse.up();
    assert.equal(await page.evaluate(() => moves[0][0]), "root");
    assert.equal(await page.evaluate(() => app.getState().edgeCount), 1);
    await page.mouse.move(860, 171);
    await page.mouse.down();
    await page.mouse.move(760, 271);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    assert.ok(
      await page.evaluate(
        () =>
          JSON.stringify(app.getPositions().get("root")) === JSON.stringify(moves[0][1]) &&
          moves.length === 1,
      ),
    );
    // Travel two levels by wheel, reverse one step, and restore the overview.
    await page.evaluate(() => {
      app.setData({ id: "top", children: [{ id: 0, children: [{ id: "leaf" }] }, { id: "sibling" }] });
    });
    await page.waitForTimeout(160);
    await page.mouse.move(960, 71);
    await page.mouse.wheel(0, -260);
    await page.waitForFunction(() => app.getState().scope === "top");
    await page.waitForTimeout(700);
    const child = await page.evaluate(() => {
      const pos = app.getPositions(),
        p = pos.get(0);
      function axis(k, extent, pad) {
        const values = [...pos.values()].map((q) => q[k]),
          min = Math.min(...values),
          max = Math.max(...values);
        return pad / 2 + ((extent - pad) * (p[k] - min)) / (max - min);
      }
      return [axis("x", 1920, 148), axis("y", 1080, 142)];
    });
    await page.mouse.move(...child);
    await page.mouse.wheel(0, -260);
    await page.waitForFunction(() => app.getState().scope === 0);
    assert.equal(await page.evaluate(() => app.getState().nodeCount), 2);
    await page.waitForTimeout(300);
    await page.mouse.wheel(0, 260);
    await page.waitForFunction(() => app.getState().scope === "top");
    assert.equal(await page.evaluate(() => app.up() && app.getState().nodeCount === 4), true);
    await page.evaluate(() => {
      app.setView("cells");
      app.focus(0);
      app.zoom(1.2);
    });
    assert.equal(await page.evaluate(() => app.getState().scope), 0);
    assert.equal(await page.evaluate(() => app.openBranch("leaf")), false);
    await page.evaluate(() => {
      app.setData({
        nodes: [0, 1, 2, 3].map((id) => ({ id })),
        edges: [
          { source: 0, target: 1 },
          { source: 1, target: 0 },
          { source: 2, target: 0 },
          { source: 3, target: 0, directed: false },
        ],
      });
      app.openBranch(0);
    });
    assert.deepEqual(await page.evaluate(() => [...app.getPositions().keys()]), [0, 1, 3]);
    assert.deepEqual(
      await page.evaluate(() => {
        app.openBranch(1);
        app.openBranch(0);
        return app.getState().path;
      }),
      [0],
    );
    assert.equal(await page.evaluate(() => app.up() && app.getState().nodeCount === 4), true);
    if (large) {
      // Compare a packed grid's actual rendered colors with known owners.
      await page.evaluate(() => {
        const nodes = Array.from({ length: 10000 }, (_, id) => ({
          id,
          color: "#" + ((id + 1) * 1543).toString(16).padStart(6, "0"),
          emphasis: true,
        }));
        app.destroy();
        app = createPetri(document.body, {
          data: { nodes },
          position: (n) => ({ x: n.id % 100, y: Math.floor(n.id / 100) }),
        });
      });
      await page.waitForTimeout(300);
      const checks = await page.evaluate(() => {
        const ctx = document.querySelector("canvas").getContext("2d");
        const { width: w, height: h } = ctx.canvas;
        const rgba = ctx.getImageData(0, 0, w, h).data;
        const lens = (i) => {
          const t = (i / 99 - 0.5) * 1.12;
          return 0.5 + t / Math.sqrt(1 + 0.84 * t * t);
        };
        let passed = 0;
        for (let i = 0; i < 10000; i++) {
          const offset =
            (Math.floor(lens(i % 100) * w) + Math.floor(lens(Math.floor(i / 100)) * h) * w) * 4;
          if (rgba[offset] * 65536 + rgba[offset + 1] * 256 + rgba[offset + 2] === (i + 1) * 1543)
            passed++;
        }
        return passed;
      });
      assert.equal(checks, 10000, "Incorrect Voronoi ownership at cell centers");
      // Sample a site well away from the middle throughout the animation.
      await page.evaluate(async () => {
        const canvas = document.querySelector("canvas"),
          ctx = canvas.getContext("2d");
        const lens = (i) => {
          const t = (i / 99 - 0.5) * 1.12;
          return 0.5 + t / Math.sqrt(1 + 0.84 * t * t);
        };
        const x = Math.floor(canvas.width * lens(78)),
          y = Math.floor(canvas.height * lens(33));
        const pixel = () => ctx.getImageData(x, y, 1, 1).data.join();
        const owner = pixel();
        const rect = canvas.getBoundingClientRect();
        for (const deltaY of [-290, 290]) {
          canvas.dispatchEvent(
            new WheelEvent("wheel", { deltaY, clientX: rect.left + x, clientY: rect.top + y }),
          );
          for (let i = 0; i < 15; i++) {
            await new Promise(requestAnimationFrame);
            if (pixel() !== owner) throw Error("Wheel zoom moved the cell under the cursor");
          }
        }
      });
      await page.evaluate(() => {
        app.destroy();
        app = createPetri(document.body);
      });
    }
    await page.evaluate(
      ({ count, tree }) => {
        const nodes = Array.from({ length: count }, (_, id) => ({
          id,
          label: "Node " + id,
          group: id % 8,
        }));
        const edges = nodes
          .slice(1)
          .map(({ id }) => ({ source: Math.floor((id - 1) / 3), target: id }));
        if (count === 10000 && !tree)
          for (let i = 0; i < 2500; i++) edges.push({ source: i * 4, target: (i * 1531 + 71) % 10000 });
        const start = performance.now();
        app.setData({ nodes, edges, kind: tree ? "tree" : "graph" });
        window.setupMs = performance.now() - start;
        app.setView("cells");
      },
      { count, tree },
    );
    const summary = await page.evaluate(() => ({ ...app.getState(), setupMs }));
    assert.equal(summary.nodeCount, count);
    assert.equal(summary.edgeCount, large && !tree ? 12499 : count - 1);
    console.log(summary);
    if (large) {
      await page.evaluate(() => app.focus(0));
      await page.waitForTimeout(1000);
      await page.mouse.move(960, 540);
      await page.mouse.wheel(0, -260);
      await page.waitForFunction(() => app.getState().scope === 0);
      await page.waitForTimeout(420);
      await page.mouse.wheel(0, 260);
      await page.waitForFunction(() => app.getState().scope === null);
      const restored = await page.evaluate(() => app.getState());
      assert.equal(restored.nodeCount, 10000);
      assert.ok(Math.abs(restored.zoom - 3.6) < 0.01, "Must restore the parent camera");
      await page.evaluate(() => app.fit());
      await page.waitForTimeout(750);
    }
    await page.waitForTimeout(250);
    console.log(browser.version(), "tree, import, independent mounts, drag and cancel passed");
    if (process.argv.includes("--trace")) {
      for (const view of ["cells", "links"]) {
        await page.evaluate((mode) => {
          app.setView(mode);
          app.focus(null);
          app.fit();
        }, view);
        await page.waitForTimeout(700);
        const trace = await browser.newBrowserCDPSession(),
          times = [];
        trace.on("Tracing.dataCollected", ({ value }) => {
          for (const event of value)
            if (event.name === "Display::FrameDisplayed" && event.ph === "I") times.push(event.ts);
        });
        await trace.send("Tracing.start", { categories: "viz", options: "record-as-much-as-possible" });
        const samples = await page.evaluate(
          ({ count, overview }) =>
            new Promise((resolve) => {
              const start = performance.now();
              let step = -1;
              const frames = [];
              function run(now) {
                const next = Math.floor((now - start) / 320);
                frames.push(now);
                if (step !== next) {
                  step = next;
                  if (overview) app.zoom((next % 2 === 0 ? 0.88 : 1) / app.getState().zoom);
                  else app.focus((next * 1031) % count);
                }
                if (now - start < 4800) requestAnimationFrame(run);
                else resolve(frames);
              }
              requestAnimationFrame(run);
            }),
          { count, overview },
        );
        const done = new Promise((resolve) => trace.once("Tracing.tracingComplete", resolve));
        await trace.send("Tracing.end");
        await done;
        await trace.detach();
        times.sort((a, b) => a - b);
        const gaps = times
          .slice(1)
          .map((t, i) => (t - times[i]) / 1000)
          .sort((a, b) => a - b);
        const callbacks = ((samples.length - 1) * 1000) / (samples.at(-1) - samples[0]);
        const seconds = (times.at(-1) - times[0]) / 1e6,
          fps = gaps.length / seconds;
        console.log({
          view,
          overview,
          callbacks,
          seconds,
          fps,
          p95ms: gaps[Math.ceil(gaps.length * 0.95) - 1],
          over20ms: gaps.filter((n) => n > 20).length,
        });
        assert.ok(
          seconds > 4.5 && fps >= 60 && callbacks >= 60,
          "Incomplete trace or rate under 60 fps",
        );
      }
    }
    await page.evaluate(() => app.destroy());
    assert.equal(await page.locator("canvas").count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
