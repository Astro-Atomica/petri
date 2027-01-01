import test from "node:test";
import assert from "node:assert/strict";
import { normalize, layout, indexTree } from "../out/petri.mjs";

const graph = {
  nodes: [{ id: 0 }, { id: "0" }, { id: "__proto__" }, { id: "isolated" }],
  links: [
    { source: 0, target: "0", label: "a" },
    { source: "0", target: 0 },
    { source: 0, target: "0", label: "b" },
    { source: 0, target: "__proto__" },
    { source: "0", target: "__proto__" },
    { source: 0, target: 0 },
  ],
};
test("parallel edges, cycles, shared descendants, loops and isolates survive", () => {
  const before = structuredClone(graph),
    data = normalize(graph);
  assert.deepEqual(data.edges, graph.links);
  const points = layout(graph);
  assert.equal(points.size, 4);
  assert.deepEqual(layout(graph), points);
  for (const p of points.values()) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
  assert.deepEqual(graph, before);
});
test("empty and singleton input", () => {
  assert.equal(layout([]).size, 0);
  assert.equal(layout({ nodes: [] }).size, 0);
  assert.equal(layout({ nodes: [{ id: "" }] }).size, 1);
});
test("flat forest and nested roots produce the same positions", () => {
  const nested = [{ id: "a", children: [{ id: "b" }, { id: "c" }] }, { id: "d" }];
  const flat = {
    kind: "tree",
    nodes: ["b", "c", "a", "d"].map((id) => ({ id })),
    edges: [
      { source: "a", target: "b" },
      { source: "a", target: "c" },
    ],
  };
  assert.deepEqual(layout(flat), layout(nested));
  assert.deepEqual(
    normalize(flat).nodes.map((n) => n.id),
    ["a", "b", "c", "d"],
  );
});
test("deep trees avoid the JS call stack", () => {
  let root = { id: 0 };
  for (let i = 1; i <= 12000; i++) root = { id: i, children: [root] };
  assert.equal(layout(root).get(0).y, 15000);
});
test("malformed graphs fail before entering Wasm", () => {
  const loop = { id: 1 };
  loop.children = [loop];
  for (const input of [
    loop,
    { nodes: [{ id: Infinity }] },
    { nodes: [{ id: 0 }, { id: 0 }] },
    { id: 3, children: 4 },
    { nodes: [], edges: [{ source: 0, target: 2 }] },
    { nodes: [], edges: null },
    { nodes: [], links: [], edges: [] },
    { kind: "tree", nodes: [{ id: 1 }], edges: [{ source: 1, target: 1 }] },
    {
      kind: "tree",
      nodes: [{ id: 1 }, { id: 2 }, { id: 3 }],
      edges: [
        { source: 1, target: 2 },
        { source: 3, target: 2 },
      ],
    },
  ])
    assert.throws(() => layout(input), TypeError);
});

test("tree index skips descendants and preserves root order and typed IDs", () => {
  const branch = indexTree([
    { id: 0, children: [{ id: "0", children: [{ id: "a" }, { id: "b" }] }, { id: "c" }] },
    { id: "root" },
  ]);
  assert.deepEqual(
    branch().children.map((n) => n.id),
    [0, "root"],
  );
  assert.equal(branch().leaves, 4);
  assert.deepEqual(
    branch(0).children.map((n) => n.id),
    ["0", "c"],
  );
  assert.equal(branch(0).descendants, 4);
  assert.deepEqual(
    branch("a").path.map((n) => n.id),
    [0, "0", "a"],
  );
  assert.throws(() => branch("missing"));
  assert.throws(() => indexTree({ nodes: [] }));
});
