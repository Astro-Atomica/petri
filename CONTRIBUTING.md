# Contributing to Petri

Keep a change focused on one behavior. Include a short reproduction, what you expected and what you observed. For rendering changes, include the browser or Windows version, viewport and a screenshot using a small reproducible dataset.

## Verify a change

Build the affected targets using the [README](README.md#build-from-source). The [layout tests](core/src/layout.blood) exercise networks and forests. The [Atlas tests](app/src/tests.blood) cover projection, hit testing, search, drag cancellation, moves, undo and tour timing.

```powershell
blood load .
blood lint
blood test --release
```

Test the compiled browser module with `npm test` after the web build. The [model tests](toolkit/model.test.mjs) cover invalid input, forests, deep trees and graph topology. For dataset changes, use the explorer's Data editor or edit [the examples](examples/explorer.js). The separate [Field Atlas](app/src/scene.blood) has its own six-collection scene and fixed-size frame buffer.

The web build concatenates the model, renderer and viewer into a single module. Keep the Wasm and script placeholders intact. To test the installable package, run `npm pack --pack-destination out` after building and install the resulting local archive in a separate project with its own package.json. Check `npm prefix` before installing.

## Browser benchmark

The optional [toolkit tests](toolkit/verify.cjs) and [Atlas measurement script](web/measure.cjs) use Node.js 24, Playwright Core and a local Chrome or Edge installation. Run from the repository root after building the HTML.

```powershell
npm install --no-save --no-package-lock playwright-core@1.64.1
node toolkit/verify.cjs --trace
npm run benchmark
node web/measure.cjs 1920 1080 --trace
$env:PETRI_BROWSER = "msedge"
node web/measure.cjs 3840 2160 --trace
```

Both scripts use temporary headless profiles. The toolkit checks imports, folding, hidden-node search, independent mounts, replacement, drag cancellation and disposal. With `--trace` it moves focus through a 167-node network for 4.8 seconds per mode at 1920 × 1080. Each compositor trace must average 60 FPS or more. Run performance tests individually on an idle machine. See the [10K benchmark](docs/performance.md) for the large graph and tree scenarios, correctness checks and hardware limitations.

The Atlas script checks search, reset, dragging, undo and zoom, then runs the 19.2-second tour. Use landscape viewports for these pointer checks. The reported canvas excludes the header and footer.

- The in-app F3 meter samples animation callbacks and CPU work during active frames.
- `--trace` also counts Chromium compositor events. Report the browser version, viewport, average rate, 95th percentile interval and number of intervals over 20 ms. The target is 60 FPS or higher. A headless trace cannot establish physical monitor refresh.
- `--readback` is a separate stress test. It forces a synchronous copy of the entire canvas on every frame. Do not compare it directly with ordinary navigation.

For a visual check, resize from landscape to portrait, search for `moon`, then clear the search. Confirm that the labels stay upright and the previous view returns. Try dragging a specimen, cancel it with Escape, and check that the collection counts are unchanged.

## Distribution

Keep generated binaries, measurements and local configuration out of Git. Include the project license and the complete `licenses/` directory with native binaries. Build the HTML from source so its license comments remain intact. Before sharing a source archive, test both build scripts from a clean extraction.
