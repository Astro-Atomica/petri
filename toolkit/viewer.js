function createScene(data, collapsed, math, options) {
  const { nodes, edges, kind, directed } = data;
  const hidden = new Set(),
    childCount = new Map(),
    groups = new Map();
  const incoming = new Map();
  if (kind === "tree")
    for (const edge of edges) {
      incoming.set(edge.target, edge.source);
      childCount.set(edge.source, (childCount.get(edge.source) ?? 0) + 1);
    }
  for (const node of nodes) {
    const parent = incoming.get(node.id);
    if (collapsed.has(parent) || hidden.has(parent)) hidden.add(node.id);
    const group = node.group ?? 0;
    if (!groups.has(group)) groups.set(group, groups.size);
  }
  const visible = nodes.filter((n) => !hidden.has(n.id));
  const links = edges.filter((e) => !hidden.has(e.source) && !hidden.has(e.target));
  const coords = math.layout({ nodes: visible, edges: links, kind }, options.position);
  const byId = new Map();
  const points = visible.map((node, i) => {
    const index = groups.get(node.group ?? 0);
    const color = options.color?.(node) ?? node.color ?? colors[index % colors.length];
    check(
      typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color),
      "Expected #rrggbb color at " + node.id,
    );
    const p = {
      node,
      i,
      world: coords[i],
      palette: palette(color),
      petals: 4 + (index % 6),
      neighbors: new Set(),
      degree: 0,
      caption: node.label + (collapsed.has(node.id) ? " +" + childCount.get(node.id) : ""),
    };
    byId.set(node.id, p);
    return p;
  });
  const buckets = new Map();
  const routes = links.map((edge) => {
    const a = byId.get(edge.source),
      b = byId.get(edge.target);
    a.neighbors.add(b);
    b.neighbors.add(a);
    a.degree++;
    if (a !== b) b.degree++;
    const key = Math.min(a.i, b.i) + "/" + Math.max(a.i, b.i);
    if (!buckets.has(key)) buckets.set(key, []);
    const route = { a, b, directed: typeof edge.directed === "boolean" ? edge.directed : directed };
    buckets.get(key).push(route);
    return route;
  });
  for (const group of buckets.values())
    group.forEach((e, i) => {
      e.lane = e.a === e.b ? i : (i - (group.length - 1) * 0.5) * (e.a.i < e.b.i ? 1 : -1);
    });
  for (const p of points)
    p.detail = String(p.node.detail ?? p.degree + " LINK" + (p.degree === 1 ? "" : "S"));
  return { points, edges: routes, byId, incoming, childCount };
}

export function createPetri(host, options = {}) {
  const canvas = host.ownerDocument.createElement("canvas");
  canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:none;";
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", options.ariaLabel ?? "Petri graph");
  const g = canvas.getContext("2d", { alpha: false });
  let math = engine(),
    dense;
  const events = new AbortController();
  let data,
    scene,
    base,
    collapsed = new Set(),
    chosen = null,
    query = "",
    matches = null;
  let trail = [],
    branch = null,
    scope = null,
    rootScene = null;
  let view = options.view ?? "cells",
    w = 0,
    h = 0,
    frame = 0,
    last = 0,
    drag = null,
    disposed = false;
  let camera = { x: 0, y: 0, z: 1 },
    goal = { ...camera };
  function validateView(mode) {
    check(mode === "cells" || mode === "links", "Unknown view " + mode);
  }
  validateView(view);
  const motion = options.animate ?? !matchMedia("(prefers-reduced-motion: reduce)").matches;
  function request() {
    if (!frame && !disposed) frame = requestAnimationFrame(draw);
  }
  function notify() {
    request();
    options.onChange?.(getState());
  }
  function getState() {
    return {
      view,
      selected: chosen,
      scope,
      path: [...trail],
      zoom: goal.z,
      nodeCount: scene.points.length,
      edgeCount: scene.edges.length,
      collapsed: [...collapsed],
      matches: matches ? [...matches] : [],
    };
  }
  function fit() {
    base = math.bounds(scene.points);
    goal = { x: base.x, y: base.y, z: 1 };
    notify();
  }
  function search(text) {
    query = String(text).trim().toLowerCase();
    matches = query
      ? new Set(data.nodes.filter((n) => n.label.toLowerCase().includes(query)).map((n) => n.id))
      : null;
    notify();
    return matches ? [...matches] : [];
  }
  function replace(next, folds, prepared) {
    cancelDrag();
    data = next;
    collapsed = folds;
    scene = prepared;
    base = math.bounds(scene.points);
    goal = { x: base.x, y: base.y, z: 1 };
    camera = { ...goal };
    if (!scene.byId.has(chosen)) chosen = null;
  }
  function setData(input) {
    const next = normalize(input),
      folds = new Set();
    const prepared = createScene(next, folds, math, options);
    chosen = null;
    matches = null;
    query = "";
    scope = null;
    trail = [];
    rootScene = null;
    branch = next.kind === "tree" ? indexTree(next) : null;
    replace(next, folds, prepared);
    notify();
  }
  // Retain the overview (including dragged positions and folds) while drilling.
  function openBranch(id) {
    if (id === scope) return false;
    const overview = rootScene ?? scene;
    let entry = null;
    if (id !== null) {
      if (branch) entry = branch(id);
      else {
        const root = overview.byId.get(id);
        check(root, "Unknown node " + id);
        const previous = trail.indexOf(id);
        const path = previous < 0 ? [...trail, id] : trail.slice(0, previous + 1);
        entry = {
          path: path.map((key) => overview.byId.get(key).node),
          children: math.neighborhood(root, overview),
        };
      }
    }
    if (entry && !entry.children.length) return false;
    const members = entry && new Set([id, ...entry.children.map((n) => n.id)]);
    const prepared = entry
      ? createScene(
          {
            kind: "graph",
            nodes: [entry.path.at(-1), ...entry.children],
            edges: data.edges.filter((e) => members.has(e.source) && members.has(e.target)),
            directed: data.directed,
          },
          new Set(),
          math,
          options,
        )
      : rootScene;
    if (scope === null) rootScene = scene;
    const goingUp = scope !== null && (id === null || trail.includes(id));
    trail = entry ? entry.path.map((n) => n.id) : [];
    scope = id;
    chosen = null;
    replace(data, collapsed, prepared);
    if (id === null) rootScene = null;
    if (motion) camera.z = goingUp ? 1.5 : 0.55;
    notify();
    options.onSelect?.(null);
    return true;
  }
  function up() {
    if (scope === null) return false;
    return openBranch(trail.at(-2) ?? null);
  }
  function toggle(id) {
    if (!scene.childCount.has(id)) return false;
    const folds = new Set(collapsed);
    if (folds.has(id)) folds.delete(id);
    else folds.add(id);
    replace(data, folds, createScene(data, folds, math, options));
    notify();
    return folds.has(id);
  }
  function focus(id) {
    if (scope !== null && id !== null && !scene.byId.has(id)) {
      check(branch || rootScene.byId.has(id), "Unknown node " + id);
      openBranch(branch?.(id).path.at(-2)?.id ?? null);
    }
    if (id !== null && !scene.byId.has(id)) {
      check(scene.incoming.has(id), "Unknown node " + id);
      const folds = new Set(collapsed);
      let parent = id;
      while (scene.incoming.has(parent)) {
        parent = scene.incoming.get(parent);
        folds.delete(parent);
      }
      replace(data, folds, createScene(data, folds, math, options));
    }
    chosen = id;
    const point = scene.byId.get(id);
    if (point) goal = { ...point.world, z: Math.max(scene.points.length > 1200 ? 3.6 : 1.65, goal.z) };
    else goal = { x: base.x, y: base.y, z: 1 };
    notify();
    options.onSelect?.(point?.node ?? null);
  }
  function setView(mode) {
    validateView(mode);
    cancelDrag();
    view = mode;
    notify();
  }
  function zoom(factor, target = chosen) {
    check(Number.isFinite(factor) && factor > 0, "Expected positive zoom");
    const next = Math.max(0.15, Math.min(32, goal.z * factor));
    if (options.semanticZoom !== false) {
      const step = math.zoomStep(goal.z, next);
      if (step < 0 && up()) return;
      if (step > 0 && target !== null && target !== scope && openBranch(target)) return;
      if (target !== null && target !== scope && factor > 1) {
        const p = scene.byId.get(target);
        if (p) {
          goal.x = p.world.x;
          goal.y = p.world.y;
        }
      }
    }
    goal.z = next;
    notify();
  }
  function resize() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio || 1, Math.sqrt(8294400 / Math.max(1, w * h)));
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.textAlign = "center";
    g.textBaseline = "middle";
    request();
  }
  let projection = { sx: 1, sy: 1, bend: 0 };
  function inverse(t) {
    return math.unproject(t, projection.bend);
  }
  function draw(now) {
    frame = 0;
    if (!w || !h) return;
    projection = math.advance(
      camera,
      goal,
      base,
      w,
      h,
      motion ? Math.min(40, now - last) : -1,
      view === "cells",
      scene.points.length,
    );
    last = now;
    if (projection.moving) request();
    g.fillStyle = ink;
    g.fillRect(0, 0, w, h);
    if (!scene.points.length) {
      g.fillStyle = paper;
      g.font = "16px system-ui";
      g.fillText("Empty graph", w / 2, h / 2);
      return;
    }
    const selected = scene.byId.get(chosen);
    const vertices = math.viewport(
      scene.points,
      w,
      h,
      camera,
      projection.sx,
      projection.sy,
      data.kind === "tree",
      projection.bend,
    );
    for (const p of scene.points) {
      const k = p.i * 6;
      p.x = vertices[k];
      p.y = h - vertices[k + 1];
      p.near = selected?.neighbors.has(p);
      if (view === "links") {
        p.radius = vertices[k + 2];
        p.labelWidth = vertices[k + 3];
      }
    }
    scene.chosen = chosen;
    scene.matches = matches;
    const large = scene.points.length > 1200;
    if (large && view === "cells") {
      if (dense === undefined) {
        try {
          dense = denseRenderer();
        } catch (error) {
          dense = null;
          console.warn("Petri WebGL unavailable", error);
        }
      }
      if (dense?.paint(g, scene, w, h, vertices)) {
        denseLabels(g, scene, w, h, camera.z);
        return;
      }
    }
    if (view === "cells") paintCells(g, scene, math.cells(scene.points, w, h));
    else {
      if (large) denseLinks(g, scene, w, h, camera.z);
      else paintLinks(g, scene, w, h);
    }
  }
  function mouse(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  function hit({ x, y }) {
    return scene.points[math.pick(x, h - y, view === "cells")];
  }
  function listen(type, fn) {
    canvas.addEventListener(type, fn, { signal: events.signal, passive: false });
  }
  function cancelDrag() {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.p) d.p.world = d.start;
    else goal = { ...d.start };
    if (canvas.hasPointerCapture(d.id)) canvas.releasePointerCapture(d.id);
    request();
  }
  listen("pointerdown", (e) => {
    if (drag || e.button > 2) return;
    const point = mouse(e),
      p = e.button === 0 && !e.shiftKey ? hit(point) : null;
    drag = { id: e.pointerId, p, point, start: { ...(p ? p.world : camera) } };
    canvas.setPointerCapture(e.pointerId);
  });
  listen("pointermove", (e) => {
    const m = mouse(e);
    if (!drag) {
      canvas.style.cursor = hit(m) ? "pointer" : "grab";
      return;
    }
    if (e.pointerId !== drag.id) return;
    const { point, p, start } = drag;
    if (!drag.moved && Math.hypot(m.x - point.x, m.y - point.y) < 4) return;
    if (!drag.moved) {
      goal = { ...camera };
      drag.moved = true;
      notify();
    }
    const dx = (inverse(m.x / w - 0.5) - inverse(point.x / w - 0.5)) / projection.sx;
    const dy = (inverse(m.y / h - 0.5) - inverse(point.y / h - 0.5)) / projection.sy;
    if (p) p.world = { x: start.x + dx, y: start.y + dy };
    else {
      camera = { ...start, x: start.x - dx, y: start.y - dy };
      goal = { ...camera };
    }
    request();
  });
  listen("pointerup", (e) => {
    if (e.pointerId !== drag?.id) return;
    const { p, moved } = drag;
    drag = null;
    if (!moved && e.button === 0) focus(p?.node.id ?? null);
    if (moved && p) options.onMove?.(p.node, { ...p.world });
  });
  listen("contextmenu", (e) => e.preventDefault());
  listen("pointercancel", cancelDrag);
  listen("lostpointercapture", cancelDrag);
  let wheelLock = 0;
  listen("dblclick", (e) => {
    if (options.semanticZoom === false) return;
    const p = hit(mouse(e));
    if (p) openBranch(p.node.id);
  });
  listen("wheel", (e) => {
    e.preventDefault();
    if (drag || performance.now() < wheelLock) return;
    const before = scope,
      delta = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? h : 1);
    zoom(Math.exp(-0.002 * Math.max(-300, Math.min(300, delta))), hit(mouse(e))?.node.id ?? chosen);
    if (before !== scope) wheelLock = performance.now() + 220;
  });
  listen("keydown", (e) => {
    if (e.key === "Escape") {
      if (drag) cancelDrag();
      else focus(null);
    } else if (e.key === "+" || e.key === "=") zoom(1.2);
    else if (e.key === "-") zoom(1 / 1.2);
    else if (e.key === "0") fit();
    else return;
    e.preventDefault();
  });
  const observer = new ResizeObserver(resize);
  function destroy() {
    disposed = true;
    math = null;
    dense?.destroy();
    dense = null;
    events.abort();
    observer.disconnect();
    cancelAnimationFrame(frame);
    canvas.remove();
  }
  setData(options.data ?? { nodes: [] });
  host.append(canvas);
  resize();
  observer.observe(canvas);
  return {
    setData,
    openBranch,
    up,
    setView,
    focus,
    search,
    toggle,
    fit,
    zoom,
    getState,
    destroy,
    getPositions: () => new Map(scene.points.map((p) => [p.node.id, { ...p.world }])),
  };
}
