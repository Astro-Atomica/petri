const wasm = new WebAssembly.Module(Uint8Array.from(atob("WASM_BASE64"), (c) => c.charCodeAt(0)));

function check(ok, text) {
  if (!ok) throw new TypeError(text);
}
function validId(id) {
  return typeof id === "string" || Number.isFinite(id);
}

// Flatten without recursion. Breadth and depth are limited by available memory.
function flatten(input) {
  const nodes = [],
    edges = [],
    stack = [];
  const roots = Array.isArray(input) ? input : [input];
  for (let i = roots.length - 1; i >= 0; --i) stack.push([roots[i], null]);
  const seen = new Set();
  while (stack.length) {
    const [item, parent] = stack.pop();
    check(item && validId(item.id), "Each tree node needs a string or finite numeric id");
    const { children = [], ...node } = item;
    check(!seen.has(node.id), "Repeated tree node: " + node.id);
    seen.add(node.id);
    check(Array.isArray(children), "Expected children array at " + node.id);
    nodes.push(node);
    if (parent !== null) edges.push({ source: parent, target: node.id });
    for (let i = children.length - 1; i >= 0; --i) stack.push([children[i], node.id]);
  }
  return { kind: "tree", nodes, edges };
}

// A flat tree must be a forest, with edges ordered parent -> child. Reorder
// its nodes for the Blood layout without changing IDs or the caller's arrays.
export function normalize(input) {
  const data = input && Object.hasOwn(input, "nodes") ? input : flatten(input);
  const { nodes, kind = "graph", directed = true } = data;
  check(kind === "graph" || kind === "tree", "Expected kind graph or tree");
  check(typeof directed === "boolean", "Expected a boolean directed flag");
  check(Array.isArray(nodes), "Expected nodes array");
  check(!(Object.hasOwn(data, "edges") && Object.hasOwn(data, "links")), "Use either edges or links");
  const edges = Object.hasOwn(data, "edges")
    ? data.edges
    : Object.hasOwn(data, "links")
      ? data.links
      : [];
  check(Array.isArray(edges), "Expected edges array");
  const byId = new Map(),
    children = new Map(),
    parents = new Map();
  for (const node of nodes) {
    check(node && validId(node.id), "Each node needs a string or finite numeric id");
    check(!byId.has(node.id), "Duplicate node: " + node.id);
    byId.set(node.id, { ...node, label: String(node.label ?? node.name ?? node.id) });
    children.set(node.id, []);
  }
  const links = edges.map((edge, i) => {
    check(edge && byId.has(edge.source) && byId.has(edge.target), "Unknown endpoint on edge " + i);
    check(
      edge.directed === undefined || typeof edge.directed === "boolean",
      "Invalid direction on edge " + i,
    );
    if (kind === "tree") {
      check(!parents.has(edge.target), "Multiple parents for " + edge.target);
      parents.set(edge.target, edge.source);
      children.get(edge.source).push(edge.target);
    }
    return { ...edge };
  });
  const ordered = [];
  if (kind === "tree") {
    const stack = [...byId.keys()].filter((id) => !parents.has(id)).reverse();
    while (stack.length) {
      const id = stack.pop();
      ordered.push(byId.get(id));
      const kids = children.get(id);
      for (let i = kids.length - 1; i >= 0; --i) stack.push(kids[i]);
    }
    check(ordered.length === nodes.length, "Cycle in tree. Use kind graph for cycles.");
  }
  return { kind, directed, nodes: kind === "tree" ? ordered : [...byId.values()], edges: links };
}

// Each mount has its own linear memory. Rebuild views after calls that can grow it.
function engine() {
  const api = new WebAssembly.Instance(wasm).exports;
  api.__wasm_call_ctors?.();
  let capacity = 0,
    ptr = 0;
  let framePtr = 0,
    frameCapacity = 0,
    pickCount = 0;
  function reserve(size) {
    if (size <= capacity) return;
    const p = api.blood_alloc(4 * size, 16) >>> 0;
    if (!p) throw Error("Insufficient graph memory");
    if (ptr) api.blood_free(ptr, capacity * 4);
    ptr = p;
    capacity = size;
  }
  function floats(count, offset = 0) {
    return new Float32Array(api.memory.buffer, ptr + 4 * offset, count);
  }
  return {
    bounds(points) {
      if (!points.length) return { x: 0, y: 0, w: 1, h: 1 };
      const size = 2 * Math.max(2, points.length);
      reserve(size * 2);
      const xy = new Float64Array(api.memory.buffer, ptr, size);
      for (let i = 0; i < size / 2; i++) {
        const p = (points[i] ?? points[0]).world;
        xy[2 * i] = p.x;
        xy[2 * i + 1] = p.y;
      }
      api.petri_fit_view(ptr, size);
      return { x: xy[0], y: xy[1], w: xy[2], h: xy[3] };
    },
    advance(camera, goal, base, w, h, dt, cells, n) {
      reserve(26);
      const state = new Float64Array(api.memory.buffer, ptr, 13);
      state.set([camera.x, camera.y, camera.z, goal.x, goal.y, goal.z, base.w, base.h, w, h]);
      const moving = api.petri_camera(ptr, 13, dt, +cells, n);
      [camera.x, camera.y, camera.z] = state;
      return { moving, sx: state[10], sy: state[11], bend: state[12] };
    },
    unproject: api.petri_unproject,
    zoomStep: api.petri_zoom_step,
    pick(x, y, cells) {
      return pickCount ? api.petri_pick(framePtr, 6 * pickCount, x, y, +cells) : -1;
    },
    viewport(points, w, h, camera, sx, sy, tree, bend) {
      const n = points.length;
      const slots = n * (2 + Math.max(0, Math.ceil(Math.log2(Math.max(w, h) / 23))));
      const bytes = 4 * (n * 8 + slots);
      if (bytes > frameCapacity) {
        const p = api.blood_alloc(bytes, 16) >>> 0;
        if (!p) throw Error("Insufficient viewport memory");
        if (framePtr) api.blood_free(framePtr, frameCapacity);
        framePtr = p;
        frameCapacity = bytes;
      }
      const input = framePtr + n * 24;
      const xy = new Float32Array(api.memory.buffer, input, n * 2);
      for (let i = 0; i < n; i++) {
        const p = points[i].world;
        xy[2 * i] = (p.x - camera.x) * sx;
        xy[2 * i + 1] = (p.y - camera.y) * sy;
      }
      api.petri_viewport(
        input,
        n * 2,
        framePtr,
        n * 6,
        input + n * 8,
        slots,
        w,
        h,
        camera.z,
        tree ? w * sx : 0,
        bend,
      );
      pickCount = n;
      return new Float32Array(api.memory.buffer, framePtr, 6 * n);
    },
    neighborhood(root, scene) {
      const n = scene.points.length,
        len = scene.edges.length * 3;
      reserve(n + len);
      const flags = new Uint32Array(api.memory.buffer, ptr, n);
      flags.fill(0);
      const edges = new Uint32Array(api.memory.buffer, ptr + n * 4, len);
      let k = 0;
      for (const e of scene.edges) {
        edges[k++] = e.a.i;
        edges[k++] = e.b.i;
        edges[k++] = +e.directed;
      }
      api.petri_neighborhood(ptr + n * 4, len, ptr, n, root.i);
      return scene.points.filter((p) => p !== root && flags[p.i]).map((p) => p.node);
    },
    branches(parents) {
      const n = parents.length;
      if (!n) return new Uint32Array();
      reserve(3 * n);
      new Uint32Array(api.memory.buffer, ptr, n).set(parents);
      api.petri_branches(ptr, n, ptr + n * 4, n, ptr + n * 8, n);
      return new Uint32Array(api.memory.buffer, ptr + n * 4, 2 * n).slice();
    },
    layout(data, custom) {
      const { nodes, edges, kind } = data;
      if (custom)
        return nodes.map((node) => {
          const p = custom(node);
          check(Number.isFinite(p?.x) && Number.isFinite(p?.y), "Invalid position for " + node.id);
          return { x: p.x, y: p.y };
        });
      if (!nodes.length) return [];
      const ids = new Map(nodes.map((node, i) => [node.id, i]));
      const tree = kind === "tree",
        size = 2 * nodes.length,
        count = tree ? nodes.length : edges.length * 2;
      reserve(size + count);
      const indices = new Uint32Array(api.memory.buffer, ptr + 4 * size, count);
      if (tree) for (let i = 0; i < count; i++) indices[i] = i;
      for (let i = 0; i < edges.length; i++) {
        const { source, target } = edges[i];
        if (tree) indices[ids.get(target)] = ids.get(source);
        else {
          indices[2 * i] = ids.get(source);
          indices[2 * i + 1] = ids.get(target);
        }
      }
      api.petri_layout(ptr, size, ptr + 4 * size, count, tree ? 1 : 0);
      const xy = floats(size);
      return nodes.map((_, i) => ({ x: xy[2 * i], y: xy[2 * i + 1] }));
    },
    cells(points, w, h) {
      const size = points.length * 2,
        output = points.length * 32 + 32;
      reserve(size + output);
      const xy = floats(size);
      for (let i = 0; i < points.length; i++) {
        xy[i * 2] = points[i].x;
        xy[i * 2 + 1] = points[i].y;
      }
      if (!api.petri_cells(ptr, size, ptr + 4 * size, output, w, h))
        throw Error("Cell buffer overflow");
      return floats(output, size);
    },
  };
}

export function layout(input) {
  const data = normalize(input);
  const positions = engine().layout(data);
  return new Map(data.nodes.map((node, i) => [node.id, positions[i]]));
}

// Index once. Navigating a branch then costs only its depth and direct fanout.
export function indexTree(input) {
  const data = normalize(input);
  check(data.kind === "tree", "Expected a tree or forest");
  const { nodes, edges } = data,
    n = nodes.length;
  const ids = new Map(nodes.map((node, i) => [node.id, i]));
  const parents = Uint32Array.from(nodes, (_, i) => i);
  for (const e of edges) parents[ids.get(e.target)] = ids.get(e.source);
  const table = engine().branches(parents);
  return function branch(id = null) {
    check(id === null || ids.has(id), "Unknown branch " + id);
    const i = id === null ? -1 : ids.get(id);
    const end = i < 0 ? n : table[i],
      children = [],
      path = [];
    for (let j = i + 1; j < end; j = table[j]) children.push(nodes[j]);
    for (let j = i; j >= 0; j = parents[j]) {
      path.push(nodes[j]);
      if (parents[j] === j) break;
    }
    return {
      path: path.reverse(),
      children,
      descendants: end - i - 1,
      leaves:
        i < 0 ? children.reduce((sum, node) => sum + table[n + ids.get(node.id)], 0) : table[n + i],
    };
  };
}
