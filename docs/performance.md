# Petri performance

## 0.3.0 branch zoom and Blood viewport

On December 31, 2026 the full 10,000-node overview test ran on the same RTX 4090 at 1920 × 1080 using the browser versions and graph fixture below. The Chromium compositor reported these results after the move to Blood.

| Browser | View | FPS | p95 interval | Intervals over 20 ms |
| --- | --- | ---: | ---: | ---: |
| Chrome | Cells | 90.8 | 16.68 ms | 0 |
| Chrome | Links | 236.0 | 4.39 ms | 0 |
| Edge | Cells | 101.2 | 12.55 ms | 0 |
| Edge | Links | 239.2 | 4.32 ms | 0 |

The timing covers animated zoom with all sites visible. Separate functional checks exercise drill-down and return, including a directed cycle. These timings exclude the one-time cost of changing branches.

## 0.2.0 baseline

On December 31, 2026, both views averaged over 60 FPS with 10,000 nodes in headless Chromium on Windows x64 with an NVIDIA GeForce RTX 4090. The tests used 1920 × 1080 CSS pixels at device scale 1. Chrome was 159.0.8154.113 and Edge was 159.0.4402.78.

## Reproduce

Build the [web module](../README.md#build-from-source) and install the [browser test dependency](../CONTRIBUTING.md#browser-benchmark). Run these individually. Set `$env:PETRI_B| Chrome | Graph overview | Cells | 80.9 | 12.65 ms | 0 |
| Chrome | Graph overview | Links | 240.0 | 4.22 ms | 0 |
| Edge | Graph overview | Cells | 91.0 | 12.56 ms | 1 |
| Edge | Graph overview | Links | 239.6 | 4.25 ms | 0 |
| Chrome | Graph focus | Cells | 240.0 | 4.22 ms | 0 |
| Chrome | Graph focus | Links | 239.8 | 4.23 ms | 0 |
| Edge | Graph focus | Cells | 239.4 | 4.21 ms | 1 |
| Edge | Graph focus | Links | 240.0 | 4.21 ms | 0 |
| Chrome | Tree overview | Cells | 128.3 | 8.37 ms | 0 |
| Chrome | Tree overview | Links | 240.0 | 4.22 ms | 0 |ER = "msedge"` to use Edge.

```powershell
npm run benchmark
node toolkit/verify.cjs --large --trace
node toolkit/verify.cjs --large --tree --overview --trace
```

The [test](../toolkit/verify.cjs) uses a ternary tree with 9,999 edges. The network adds 2,500 deterministic cross-links and uses graph layout. The explorer's **10K · Star chart** has the same node and edge counts as the network with a different topology. Before timing, the test checks a click in that demo and verifies the actual pixels at all 10,000 centers of a grid with unique colors.

Each trace covers 4.8 seconds of continuous camera motion after warm-up. **Overview** alternates between 88% and 100% zoom every 320 ms, keeping every site in the viewport. **Focus** centers a new node every 320 ms at 360% zoom. All nodes stay in the model, but fewer are visible. Each run checks animation callback rate and Chromium compositor events independently. Displayed FPS below uses the compositor's `Display::FrameDisplayed` events.

| Browser | Scene | Mode | FPS | p95 interval | Intervals over 20 ms |
| --- | --- | --- | ---: | ---: | ---: |
ROWS

These are single runs on one GPU. Initial layout, resource compilation and synchronous pixel readback are outside the timed section. Headless compositor events cannot measure physical display refresh or input latency. Large numbers of overlapping edges, very high-degree nodes, coincident points, browser throttling and software rendering can change the result. At this density, some nodes can project onto the same screen pixel.

## What changes at scale

- [Blood layout](../core/src/packing.blood) walks each graph component iteratively. It divides space recursively in traversal order, avoiding pairwise spring simulation above 1,200 nodes. It favors locality and stable load times. It does not minimize crossings.
- [Cells](../toolkit/dense.js) partitions the viewport into tiles. A site can be excluded when it loses to the center winner at all four corners. WebGL 2 resolves the remaining candidates by distance, then draws boundaries using neighboring site IDs. The renderer uses CSS pixel resolution in this mode.
- **Links** batches ordinary segments and groups node paths by color. Selecting a node draws its incident edges separately with direction arrows. Both views limit labels to keep them readable. Zoom or search to inspect a region.
