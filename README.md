# Petri

[**Explore Petri live**](https://astro-atomica.github.io/petri/) · [10,000-node demo](https://astro-atomica.github.io/petri/#10k) · [Watch Pulse](https://astro-atomica.github.io/petri/Petri-X.mp4?v=pulse) · [Download the offline explorer](https://github.com/Astro-Atomica/petri/releases/download/v0.3.0/Petri-Toolkit.html)

Explore graphs and trees in the browser. Pick a node in **Cells** to expand its neighborhood. Switch to **Links** to trace its connections. Both views share selection and node positions.

Petri runs offline in one HTML file. You can also embed it as a dependency-free ES module with TypeScript declarations. Blood compiles the layout engine to WebAssembly. Canvas 2D draws the interface, and WebGL 2 accelerates large cell maps.

[![Petri Pulse shows a treemap turning into cells, a folder opening and the 10,000-node benchmark](docs/teaser.webp)](https://astro-atomica.github.io/petri/Petri-X.mp4?v=pulse)

[Watch Pulse with sound (16 seconds, 60 FPS)](https://astro-atomica.github.io/petri/Petri-X.mp4?v=pulse) · [Watch the walkthrough](https://github.com/Astro-Atomica/petri/releases/download/v0.3.0/Petri-demo.mp4) · Edited with [Bloodshot](https://github.com/anomalyco/bloodshot)

## Explore 10,000 nodes

Open the [live explorer](https://astro-atomica.github.io/petri/) or the downloaded HTML and choose **10K · Star chart**. Search for `R58 · 96`, press Enter, then switch views and follow a connection. Choose **Fit** to return to the full map. Appending `#10k` to the explorer URL opens this dataset directly.

![The complete 10,000-node star chart with 12,499 edges](docs/10k.png)

See [performance measurements and limitations](docs/performance.md) for hardware, frame times and reproduction steps.

## Zoom into a node

Point at a node and scroll in, or double-click it. In a tree, the map opens the selected node and its immediate children. In a graph, it follows outgoing and undirected links and keeps the edges within that neighborhood. Follow another node to go deeper. Breadcrumbs show your route. Revisiting a graph node already on the route shortens the trail.

Zoom out below 82% to go up a level, or use Backspace with the map focused. Click **Full tree** or **Full graph** to restore the overview. The viewer keeps the overview's folds and dragged positions. A leaf zooms normally. Search still covers the full dataset.

## Browse a folder or tree

Choose **Open folder** to explore a local directory in Chrome or Edge. Select a folder on the map and use **Open folder** in the details panel to step inside. Breadcrumbs take you back up. Imported JSON trees and the Botanical tree sample have the same **Open branch** control. Choose **Full tree** for the complete hierarchy.

With the map focused, use ↑ and ↓ to move among siblings in an open branch, Enter to open the selection and Backspace to go up. Search spans the whole tree. Press Enter in the search field to cycle through matching names across folders.

The browser provides a snapshot of relative paths and file sizes. Petri does not read file contents, upload files, or change anything on disk. Empty folders are omitted by the directory picker. Dragging affects the map only. **Save JSON** includes names, relative paths and sizes, so review the export before sharing it.

## Try your own data

Open **Petri-Toolkit.html** in Chrome or Edge. Choose **Data** to paste JSON or open a local file, then **Apply**. Switch between the sample network and botanical tree to see both input formats. The standalone explorer works offline. **Save JSON** saves the editor contents. Camera state, folds and dragged positions are local to the view.

Click a node to inspect its neighbors. Follow a connection using the side panel or collapse a tree branch. Press `/` to search by label and Enter to cycle through matches, including hidden descendants. Drag a node to reposition it, Shift-drag or right-drag to pan, scroll to zoom and use **Fit** to frame the graph. Escape cancels a drag or clears focus.

![Petri displaying a tree with four branches](docs/tree.png)

## Embed in an application

Download the [release files](https://github.com/Astro-Atomica/petri/releases/latest). Copy `petri.mjs` and its optional TypeScript declaration `petri.d.mts` together into your app. The module includes the Wasm binary and license notices. It has no runtime dependencies. Use your app's usual HTTP origin or bundler for module imports. To run directly from disk, use the standalone explorer.

```html
<div id="graph" style="height: 70vh"></div>
<script type="module">
  import { createPetri } from "./petri.mjs";

  const graph = createPetri(document.querySelector("#graph"), {
    view: "links",
    data: {
      nodes: [{ id: 0, label: "Source" }, { id: "sink", group: "output" }],
      edges: [{ source: 0, target: "sink", label: "feeds" }]
    },
    onSelect: node => console.log(node?.id),
    onMove: (node, position) => console.log(node.id, position)
  });

  // On application teardown call graph.destroy().
</script>
```

For a package manager, run `npm install ./petri-graph-0.3.0.tgz` with the local distribution archive and import from `"petri-graph"`. You can build the archive yourself with `npm pack` after the web build. The package is distributed as a local tarball through GitHub Releases.

## Data contract

IDs are unique strings or finite numbers. Numeric `0` and string `"0"` are distinct. Each edge references two existing IDs. Normalize other formats with ordinary JavaScript, for example `edges: pairs.map(([source, target]) => ({source, target}))`.

- **Graph** accepts `{nodes, edges}` or `{nodes, links}`. Directed by default. Set `directed: false` on the graph or a single edge for undirected links. Cycles, shared descendants, parallel edges, self-loops, disconnected components and isolated nodes are valid.
- **Tree** accepts a nested node, an array of roots or a flat graph with `kind: "tree"` and parent-to-child edges. Every child must have one parent. Duplicate IDs, cycles and missing endpoints throw before replacing the current graph.
- **Node** uses `label`, then `name`, then its ID. Optional `group` picks a palette slot, `color` overrides it with `#rrggbb`, `emphasis: true` fills the cell and `detail` replaces the degree caption. The explorer shows edge labels in its connection list. Extra metadata is shallow-copied.
- **Cells** highlights the selected node and its direct neighbors. Adjacent polygons indicate spatial proximity. Use **Links** to read topology.

```js
graph.setData({
  id: "root",
  children: [
    { id: "alpha", children: [{ id: "leaf" }] },
    { id: "beta" }
  ]
});
graph.toggle("alpha");
graph.focus("leaf"); // Reopens the ancestor branch.
```

## API

See [TypeScript declarations](toolkit/petri.d.mts) and the [explorer source](examples/explorer.js).

| Export | Purpose |
| --- | --- |
| `normalize(input)` | Validate and return a flat model without editing the input. |
| `indexTree(input)` | Build a reusable tree lookup. Call the returned function with a node ID for its path, direct children, descendant count and leaf count. Omit the ID for all roots. |
| `layout(input)` | Return a deterministic Map from ID to world-space point. Works in Node.js without a DOM. |
| `createPetri(host, options)` | Append a responsive canvas to a sized element. Each instance owns its own memory and listeners. |

Choose **Classic**, **Blood**, **Shaded** or **Afterglow** in the explorer. The surface control switches between flat color, a circular highlight at each site and directional edge shading. Try `?theme=glow&shading=center#10k` for the large map. Wheel zoom follows the cursor and waits until 5× on maps with over 1,200 visible nodes before entering a branch. Going back restores the parent camera.

Options include `data`, `view` (default `"cells"`), `ariaLabel`, `animate` (respects reduced motion by default), `color(node)` and `position(node)`. Supply distinct finite `{x, y}` points via `position` to use your own layout. `onSelect(nodeOrNull)` reports focus actions, `onMove(node, point)` reports completed drags, and `onChange(state)` reports the initial state and subsequent view, filter, fold, zoom or selection changes.

| Viewer method | Behavior |
| --- | --- |
| `setData(input)` | Replace the model and reset the view state while keeping the chosen rendering mode. |
| `setView("links" \| "cells")` | Switch renderers. |
| `focus(id)`, `focus(null)` | Center and select a node or clear selection and return to the overview. |
| `search(text)` | Highlight matching labels and return an array of IDs. An empty string clears the filter. |
| `openBranch(id)`, `up()` | Open a neighborhood or go up one level. Both return whether the scope changed. Pass `null` to restore the overview. |
| `toggle(id)` | Fold or unfold a tree branch and recompute the visible layout. Returns whether it is folded. |
| `setTheme(theme)`, `setShading(shading)` | Also accepted as options. Themes are `classic` (default), `blood`, `shaded` and `glow`. Shading is `auto` (default), `flat`, `center` or `edge`. |
| `fit()`, `zoom(factor)` | Frame current positions or multiply zoom. A zoom-in reaching 145% opens the selected branch. Set `semanticZoom: false` for purely geometric zoom. |
| `getState()`, `getPositions()` | Read the current `scope`, breadcrumb ID `path` and view state, or copy visible positions as a Map. Capture moves before replacing or folding data to persist them. |
| `destroy()` | Disconnect observers and listeners, cancel rendering and remove this canvas. |

For Blood clients, [the core package](core/src/layout.blood) exposes `petri.network` for dense zero-based edge indices and `petri.forest` for DFS preorder parent indices. Each root points to itself. [Geometry](core/src/geometry.blood) exposes projection, weighted cell clipping, centroid and label fitting. The [Wasm bridge](core/src/bridge.blood) expects validated indices.

### Scale

Up to 1,200 nodes, Petri uses spring placement for networks and draws rounded cells with detailed captions. Larger networks use a [depth-first layout](core/src/packing.blood) that packs nearby vertices into the same region. Forests use the same linear layout at every size. You can always supply your own positions.

Blood computes [camera motion and framing](core/src/camera.blood), [projection, hit testing and screen bounds](core/src/viewport.blood), and [tree indexing and graph neighborhood membership](core/src/branches.blood). JavaScript manages browser input, public IDs and metadata, scene changes and drawing commands.

Above 1,200 visible nodes, [the dense renderer](toolkit/dense.js) uses WebGL 2 for cell boundaries and batches edges in Links. Click to see direction arrows on incident edges. Zoom in to reveal more labels. Crowded labels are suppressed, and multiple sites can occupy the same pixel. Without WebGL 2 the CPU cell renderer is substantially slower. Layout and data replacement run synchronously. Rendering sleeps when the camera settles.

## Build from source

Use the [pinned compiler release](https://github.com/anomalyco/blood/releases/tag/v0.0.28) to match CI. The tested build environment is Windows x64 with PowerShell, [Blood](https://github.com/anomalyco/blood) **0.0.28**, Visual Studio Build Tools with the C++ desktop workload and Windows SDK. The browser build also needs LLVM's `wasm-ld`. Put the tools on PATH or pass their locations with `-Blood` and `-WasmLd`.

```powershell
./build-web.ps1
./build.ps1
```

The first command creates `out/petri.mjs`, `out/petri.d.mts`, `out/Petri-Toolkit.html` and `out/Petri.html`. The HTML files under `examples/` and `web/` are build templates. The second lints and tests the Blood workspace, builds `out/Petri.exe` and runs a hidden-window smoke test. The commands work independently. If a previous Windows build is running, use `./build.ps1 -OutputName Petri-test.exe`.

## Field Atlas example

Open **Petri.html** for the original 160-specimen collection demo. The same demo runs on Windows x64 as **Petri.exe**. It shares the Blood geometry and adds a guided tour, moves between collections and undo. The general graph viewer lives in the browser toolkit.

![Petri Field Atlas with six illustrated collections](docs/field-atlas.png)

| Action | Control |
| --- | --- |
| Play or stop the guided tour | F2 or **Play tour** in the browser |
| Focus | Click or tap a cell |
| Pan | Drag a collection, or right-drag anywhere |
| Zoom | Scroll or use the browser zoom buttons in the footer |
| Search | Type a name, or press / in the browser |
| Clear search, reset view or cancel a drag | Escape |
| Move | Clear search, then drag a specimen to another collection |
| Undo | Ctrl+Z, the browser undo button or the native Undo control |
| Show browser frame timing | F3 |

Edits last until you close or reload the app. The tour runs on a separate board. The sample is for exploring the interface. Its collections are editable and make no claim to scientific classification.

### Atlas implementation

- [Blood model](app/src/model.blood) owns navigation, search, moves and undo. [Geometry](core/src/geometry.blood) computes a weighted Voronoi diagram after projecting the sites through a focus lens. The same distance rule drives hit testing.
- [Sample data](app/src/scene.blood) and [vector marks](app/src/marks.blood) define the field guide. Both renderers use the same assets.
- [Browser bridge](app/src/browser.blood) packs cell geometry into WebAssembly memory. [Canvas rendering](web/render.js) caches labels and marks. [Input](web/input.js) requests frames during interaction and sleeps when the layout settles.
- [Native Windows](app/src/main.blood) draws the same board with GDI+. The runtime uses system fonts.

## Contributing and licensing

See [CONTRIBUTING.md](CONTRIBUTING.md) for tests and browser benchmarks.

Petri is available under [MIT No Attribution](LICENSE) (MIT-0). The [Blood license](licenses/LICENSE), [third-party notices](licenses/THIRD-PARTY-NOTICES.md) and [Unicode license](licenses/UNICODE-LICENSE.txt) accompany runtime distributions. The notices are also embedded in the standalone HTML.
