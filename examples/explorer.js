const el = (id) => document.getElementById(id);
function orbital() {
  const nodes = [{ id: "Sol", group: "Star", emphasis: true }],
    edges = [];
  const systems = {
    Mercury: ["Caloris", "Rachmaninoff", "Borealis"],
    Venus: ["Ishtar", "Aphrodite", "Atla", "Themis"],
    Earth: ["Luna", "Tranquility", "Apollo", "Artemis"],
    Mars: ["Deimos", "Phobos", "Olympus", "Valles"],
    Jupiter: ["Io", "Europa", "Callisto", "Ganymede", "Amalthea"],
    Saturn: ["Dione", "Titan", "Rhea", "Enceladus", "Mimas"],
  };
  for (const [group, stations] of Object.entries(systems)) {
    nodes.push({ id: group, group, emphasis: true });
    edges.push({ source: "Sol", target: group });
    for (const id of stations) {
      nodes.push({ id, group });
      edges.push({ source: group, target: id });
    }
  }
  edges.push(
    { source: "Apollo", target: "Luna" },
    { source: "Luna", target: "Artemis" },
    { source: "Artemis", target: "Apollo" },
    { source: "Titan", target: "Europa" },
    { source: "Europa", target: "Mars" },
    { source: "Phobos", target: "Earth" },
    { source: "Luna", target: "Venus" },
    { source: "Ishtar", target: "Caloris" },
  );
  return { nodes, edges };
}
const botanical = {
  id: "Garden",
  emphasis: true,
  children: Object.entries({
    Canopy: ["Oak", "Aspen", "Elm"],
    Orchard: ["Plum", "Pear", "Fig"],
    Meadow: ["Aster", "Poppy", "Iris"],
    Wetland: ["Reed", "Sedge", "Rush"],
  }).map(([group, plants]) => ({
    id: group,
    group,
    emphasis: true,
    children: plants.map((id) => ({ id, group })),
  })),
};
// One hundred relay systems, each containing a hundred connected stations.
function starChart() {
  const nodes = [],
    edges = [];
  // Keep the layout and topology fixed. A seeded palette breaks up the
  // rectangular traversal regions without flickering on reload.
  let seed = 731;
  for (let id = 0; id < 10000; id++) {
    const sector = Math.floor(id / 100),
      local = id % 100;
    const label = "R" + String(sector).padStart(2, "0") + " · " + String(local).padStart(2, "0");
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    nodes.push({ id, label, group: seed % 7, sector, emphasis: local === 0 });
    if (id > 0)
      edges.push({ source: local ? id - local + Math.floor((local - 1) / 3) : id - 100, target: id });
    if (local % 4 === 3) edges.push({ source: id, target: id - local + ((local * 37 + 5) % 100) });
  }
  return { nodes, edges };
}
const datasets = { graph: orbital(), tree: botanical };
let branch = null,
  scope = null,
  siblings = [];
let current = datasets.graph,
  model = normalize(current),
  lastSelected = null,
  matchIndex = 0;
function show(state) {
  if (state.scope !== scope) updateTrail(state.scope, state.path);
  el("cells").setAttribute("aria-pressed", state.view === "cells");
  el("links").setAttribute("aria-pressed", state.view === "links");
  el("zoom").textContent = Math.round(state.zoom * 100) + "%";
  el("stats").textContent = el("find").value.trim()
    ? state.matches.length + (state.matches.length === 1 ? " match" : " matches")
    : state.nodeCount +
      (state.nodeCount === 1 ? " node · " : " nodes · ") +
      state.edgeCount +
      (state.edgeCount === 1 ? " edge" : " edges");
  const id = state.selected;
  el("info").hidden = id === null;
  if (id === null) {
    lastSelected = null;
    return;
  }
  const fold = el("fold");
  fold.textContent = state.collapsed.includes(id) ? "Expand branch" : "Collapse branch";
  if (id === lastSelected) return;
  lastSelected = id;
  const entry = branch?.(id);
  const isFolder = current === datasets.folder;
  const enter = el("enter");
  enter.hidden = !entry?.children.length || scope === id;
  enter.textContent = isFolder ? "Open folder" : "Open branch";
  el("summary").hidden = !entry;
  if (entry) {
    const node = entry.path.at(-1);
    const count = entry.children.length;
    const detail = isFolder
      ? count
        ? entry.leaves + (entry.leaves === 1 ? " file" : " files")
        : node.detail
      : entry.descendants + (entry.descendants === 1 ? " descendant" : " descendants");
    el("summary").textContent = entry.path.map((n) => n.label).join(" / ") + " · " + detail;
  }
  const connections = model.edges.filter((e) => e.source === id || e.target === id);
  if (!branch) {
    enter.textContent = "Explore links";
    enter.hidden =
      scope === id ||
      !connections.some(
        (e) => e.source !== e.target && (e.source === id || !(e.directed ?? model.directed)),
      );
  }
  fold.hidden = scope !== null || model.kind !== "tree" || !connections.some((e) => e.source === id);
  const labels = new Map(model.nodes.map((n) => [n.id, n.label]));
  el("name").textContent = labels.get(id);
  const list = el("neighbors");
  list.replaceChildren();
  if (!connections.length) list.textContent = "No connections";
  for (const e of connections) {
    const out = e.source === id,
      other = out ? e.target : e.source;
    const button = document.createElement("button");
    const arrow = (e.directed ?? model.directed) ? (out ? "→" : "←") : "↔";
    button.textContent = arrow + "  " + labels.get(other) + (e.label != null ? " · " + e.label : "");
    button.onclick = () => reveal(other);
    list.append(button);
  }
}
const viewer = createPetri(el("map"), { data: current, onChange: show });
function loadData(input) {
  const next = normalize(input);
  viewer.setData(next);
  model = next;
  branch = next.kind === "tree" ? indexTree(next) : null;
  scope = null;

  el("trail").hidden = true;
  current = input;
  el("find").value = "";
  show(viewer.getState());
}
el("sample").onchange = (e) => {
  if (e.target.value === "large") datasets.large ??= starChart();
  loadData(datasets[e.target.value]);
  if (current === datasets.folder) {
    openBranch(model.nodes[0].id);
    viewer.setView("cells");
  } else viewer.setView(model.kind === "tree" ? "links" : "cells");
};
for (const mode of ["cells", "links"]) el(mode).onclick = () => viewer.setView(mode);
el("plus").onclick = () => viewer.zoom(1.2);
el("minus").onclick = () => viewer.zoom(1 / 1.2);
el("zoom").onclick = () => viewer.zoom(1 / viewer.getState().zoom);
el("fit").onclick = () => {
  viewer.focus(null);
  viewer.fit();
};
el("clear").onclick = () => viewer.focus(null);
el("fold").onclick = () => viewer.toggle(viewer.getState().selected);
el("find").oninput = (e) => {
  matchIndex = 0;
  viewer.search(e.target.value);
};
el("find").onkeydown = (e) => {
  const hits = viewer.getState().matches;
  if (e.key === "Enter" && hits.length) reveal(hits[matchIndex++ % hits.length]);
};
document.addEventListener("keydown", (e) => {
  if (el("editor").open || e.defaultPrevented) return;
  if (e.key === "/" && e.target !== el("find")) {
    e.preventDefault();
    el("find").focus();
  }
  if (e.key === "Escape") {
    el("find").value = "";
    viewer.search("");
    viewer.focus(null);
  }
});
const editor = el("editor"),
  json = el("json"),
  error = el("error");
el("edit").onclick = () => {
  json.value = JSON.stringify(current, null, 2);
  error.textContent = "";
  editor.showModal();
};
el("close").onclick = () => editor.close();
el("open").onclick = () => el("file").click();
el("file").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    json.value = await file.text();
    error.textContent = "";
  } catch (err) {
    error.textContent = err.message;
  }
  e.target.value = "";
};
el("save").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([json.value], { type: "application/json" }));
  a.download = "petri.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
el("apply").onclick = () => {
  try {
    const input = JSON.parse(json.value);
    loadData(input);
    datasets.custom = input;
    el("sample").querySelector('[value="custom"]').hidden = false;
    el("sample").value = "custom";
    editor.close();
    viewer.setView(model.kind === "tree" ? "links" : "cells");
  } catch (err) {
    error.textContent = err.message;
  }
};

function openBranch(id) {
  el("find").value = "";
  viewer.search("");
  matchIndex = 0;
  viewer.openBranch(id);
}
function updateTrail(id, keys) {
  scope = id;
  const trail = el("trail");
  trail.replaceChildren();
  trail.hidden = id === null;
  if (id === null) return;
  const labels = new Map(model.nodes.map((n) => [n.id, n]));
  const path = keys.map((k) => labels.get(k));
  const children = branch ? branch(id).children : [];
  for (const item of [{ id: null, label: branch ? "Full tree" : "Full graph" }, ...path]) {
    const button = document.createElement("button");
    button.textContent = item.label;
    button.onclick = () => openBranch(item.id);
    trail.append(button);
  }
  trail.scrollLeft = trail.scrollWidth;
  siblings = children.map((n) => n.id);
}
function reveal(id) {
  viewer.focus(id);
}
el("enter").onclick = () => {
  openBranch(viewer.getState().selected);
  el("map").querySelector("canvas").focus();
};
el("map").addEventListener("keydown", (e) => {
  const id = viewer.getState().selected;
  if (!e.defaultPrevented && e.key === "Enter" && id !== null && !el("enter").hidden) openBranch(id);
  else if (e.key === "Backspace" && scope !== null) {
    const previous = scope;
    viewer.up();
    viewer.focus(previous);
  } else if (scope !== null && ["ArrowDown", "ArrowUp"].includes(e.key) && siblings.length) {
    const i = siblings.indexOf(id);
    const next = e.key === "ArrowDown" ? i + 1 : i < 0 ? siblings.length - 1 : i - 1;
    viewer.focus(siblings[(next + siblings.length) % siblings.length]);
  } else return;
  e.preventDefault();
});
el("browse").onclick = () => el("directory").click();
el("directory").onchange = (e) => {
  const files = e.target.files;
  if (!files.length) return;
  const entries = new Map(),
    edges = [];
  for (const file of files) {
    const parts = file.webkitRelativePath.split("/");
    let parent = "";
    for (let i = 0; i < parts.length; i++) {
      const label = parts[i],
        id = parent ? parent + "/" + label : label;
      const folder = i < parts.length - 1;
      if (!entries.has(id)) {
        entries.set(id, {
          id,
          label,
          group: folder ? "folder" : label.split(".").pop().toLowerCase(),
          emphasis: folder,
          detail: folder ? "Folder" : file.size.toLocaleString() + " bytes",
        });
        if (parent) edges.push({ source: parent, target: id });
      }
      parent = id;
    }
  }
  e.target.value = "";
  datasets.folder = { kind: "tree", nodes: [...entries.values()], edges };
  const sample = el("sample");
  sample.querySelector('[value="folder"]').hidden = false;
  sample.value = "folder";
  sample.dispatchEvent(new Event("change"));
};

if (location.hash === "#10k") {
  el("sample").value = "large";
  el("sample").dispatchEvent(new Event("change"));
}

let explicitShading = false;
function chooseTheme(theme) {
  viewer.setTheme(theme);
  if (!explicitShading) el("shading").value = theme === "classic" ? "flat" : "edge";
  viewer.setShading(el("shading").value);
  document.body.dataset.theme = theme;
  el("theme").value = theme;
}
el("theme").onchange = (e) => chooseTheme(e.target.value);
const initialTheme = new URLSearchParams(location.search).get("theme");
chooseTheme(Object.hasOwn(themes, initialTheme) ? initialTheme : "classic");

el("shading").onchange = (e) => {
  explicitShading = true;
  viewer.setShading(e.target.value);
};
const initialShading = new URLSearchParams(location.search).get("shading");
if (["flat", "center", "edge"].includes(initialShading)) {
  explicitShading = true;
  el("shading").value = initialShading;
  viewer.setShading(initialShading);
}
