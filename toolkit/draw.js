const ink = "#080e12",
  paper = "#f2f6f5";
const colors = ["#00ff88", "#ffbc6d", "#c2a4ff", "#64dafa", "#ff8e79", "#ff9fc8", "#8fe5ad"];
const themes = {
  classic: colors,
  blood: ["#ff2d46", "#ff7460", "#ef396d", "#ff9a8c", "#fa194c", "#ec4552", "#ff6065"],
  shaded: ["#37f2c2", "#ffc066", "#ba9aff", "#56dcff", "#ff8268", "#ff8fc6", "#a1ed89"],
  glow: ["#ff794a", "#ffbd51", "#ae79ff", "#40e6dc", "#ff699d", "#617fff", "#c1f765"],
};
const spectra = [
  ["#fff7bd", "#ffb52e", "#fa163a", "#37108e"],
  ["#fffbbc", "#fbc051", "#fc6c37", "#96207f"],
  ["#ffdabe", "#c086e9", "#7027fc", "#2615d5"],
  ["#f4fe8c", "#59e6cf", "#06a8b8", "#19317b"],
  ["#ffbe64", "#ff7186", "#ce3eab", "#5813a5"],
  ["#8be7ff", "#407aff", "#6836ff", "#32127b"],
  ["#fff49b", "#a0ee58", "#05bda2", "#16315a"],
];
function applyTheme(scene, theme) {
  if (scene.theme === theme) return;
  scene.theme = theme;
  for (const p of scene.points) {
    const i = p.groupIndex % colors.length;
    p.palette = palette(p.customColor ?? themes[theme][i]);
    p.spectrum = p.customColor ? null : spectra[i];
  }
}
// Fixed grain keeps the image steady while the camera moves.
const grainPatterns = new WeakMap();
function grain(g, w, h) {
  let texture = grainPatterns.get(g);
  if (!texture) {
    const tile = document.createElement("canvas");
    tile.width = tile.height = 192;
    const ctx = tile.getContext("2d"),
      pixels = ctx.createImageData(192, 192);
    let seed = 37;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = seed >>> 24;
      pixels.data[i + 3] = 16;
    }
    ctx.putImageData(pixels, 0, 0);
    texture = g.createPattern(tile, "repeat");
    grainPatterns.set(g, texture);
  }
  g.save();
  g.fillStyle = texture;
  g.fillRect(0, 0, w, h);
  g.restore();
}
function surfaceFill(g, p, x, y, r, theme, bright, dim, shading) {
  const c = p.palette;
  if (shading === "flat") return bright ? c.solid : c.dark;
  const glow = theme === "glow";
  const ramp =
    shading === "center"
      ? g.createRadialGradient(x, y, 0, x, y, r * 1.24)
      : g.createLinearGradient(x - r * 0.75, y - r, x + r * 0.82, y + r);
  if (glow && bright && p.spectrum) {
    p.spectrum.forEach((s, i) => ramp.addColorStop(i / 3, s));
  } else {
    const rgb = c.rgb;
    const tone = (scale, white = 0) =>
      "rgb(" + rgb.map((n) => Math.round(n * scale + white)).join(",") + ")";
    if (glow) {
      ramp.addColorStop(0, tone(dim ? 0.08 : 0.32, 27));
      ramp.addColorStop(0.55, tone(0.055, 28));
      ramp.addColorStop(1, "#171623");
    } else if (bright) {
      ramp.addColorStop(0, tone(0.68, 94));
      ramp.addColorStop(0.48, c.solid);
      ramp.addColorStop(1, tone(0.52, 4));
    } else {
      ramp.addColorStop(0, tone(dim ? 0.14 : 0.45, 12));
      ramp.addColorStop(0.55, tone(dim ? 0.06 : 0.17, 10));
      ramp.addColorStop(1, tone(0.065, 12));
    }
  }
  return ramp;
}
function palette(hex) {
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)
    .map((c) => parseInt(c, 16));
  const mix = (k) => "rgb(" + [r, g, b].map((v) => Math.round(v * k + 12 * (1 - k))).join(",") + ")";
  return {
    solid: hex,
    rgb: [r, g, b],
    dark: mix(0.19),
    muted: mix(0.45),
    text: r * 0.299 + g * 0.587 + b * 0.114 > 148 ? ink : paper,
  };
}

function rounded(g, b, start, count) {
  let last = start + count * 2 - 2;
  g.beginPath();
  g.moveTo((b[last] + b[start]) / 2, (b[last + 1] + b[start + 1]) / 2);
  for (let i = start; i <= last; i += 2) {
    const prev = i === start ? last : i - 2,
      next = i === last ? start : i + 2;
    const x = b[i],
      y = b[i + 1];
    const r = Math.min(
      22,
      0.42 * Math.hypot(b[prev] - x, b[prev + 1] - y),
      0.42 * Math.hypot(b[next] - x, b[next + 1] - y),
    );
    g.arcTo(x, y, b[next], b[next + 1], r);
  }
  g.closePath();
}

// An optional radial mark for the node's group. No icon fonts or remote assets.
function mark(g, x, y, size, petals) {
  g.save();
  g.translate(x, y);
  g.scale(size, size);
  g.beginPath();
  for (let j = 0; j < petals; j++) {
    g.rotate((Math.PI * 2) / petals);
    g.moveTo(0.18, -0.64);
    g.ellipse(0, -0.64, 0.18, 0.39, 0, 0, Math.PI * 2);
  }
  g.moveTo(0.18, 0);
  g.arc(0, 0, 0.18, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function paintCells(g, scene, b) {
  const theme = scene.theme;
  const halos = [];
  let k = 0;
  const { chosen, matches, points } = scene;
  for (const p of points) {
    const count = b[k],
      x = b[k + 1],
      y = b[k + 2],
      box = b[k + 3];
    k += 4;
    if (!count) continue;
    rounded(g, b, k, count);
    k += 2 * count;
    const id = p.node.id,
      active = id === chosen,
      highlight = matches?.has(id);
    const dim = matches ? !highlight : chosen !== null && !active && !p.near;
    const bright = active || highlight || (!dim && (p.node.emphasis || p.near));
    const c = p.palette;
    const span = Math.max(box, 28);
    g.fillStyle = surfaceFill(g, p, x, y, span, theme, bright, dim, scene.shading);
    if (theme === "glow" && scene.shading !== "flat" && bright && box > 30)
      halos.push([x, y, span * 1.85, c.solid]);
    g.fill();
    g.strokeStyle = theme === "glow" ? "#161523" : theme === "blood" ? "#1a060f" : ink;
    g.lineWidth = theme === "classic" ? 4 : theme === "glow" ? 1.3 : 3;
    if (scene.shading === "edge" && theme !== "glow") {
      g.save();
      g.clip();
      g.strokeStyle = "#ffffff3d";
      g.lineWidth = 8;
      g.stroke();
      g.restore();
    }
    g.stroke();
    if (active) {
      g.strokeStyle = paper;
      g.lineWidth = 2;
      g.stroke();
    }
    if (box < 8) continue;
    g.fillStyle = dim
      ? c.muted
      : bright
        ? theme === "glow"
          ? ink
          : c.text
        : theme === "blood"
          ? "#ffb0aa"
          : theme === "glow"
            ? "#efebfa"
            : c.solid;
    const size = Math.min(
      44,
      box * 0.41,
      Math.max(9, (box * 2) / (0.56 * Math.max(1, p.node.label.length))),
    );
    const full = box >= 69,
      offset = full ? box * 0.09 : 0;
    if (full) mark(g, x, y - Math.min(44, box * 0.3), Math.min(20, box * 0.145), p.petals);
    g.font = "bold " + Math.round(size) + "px system-ui";
    g.fillText(p.caption, x, y + offset, box * 1.88);
    if (full) {
      g.font = "bold " + Math.round(Math.min(12, box * 0.13)) + "px monospace";
      g.fillText(p.detail, x, y + offset + size * 0.62 + 9, box * 1.8);
    }
  }
  if (theme === "glow") {
    g.save();
    g.globalCompositeOperation = "screen";
    for (const [x, y, r, color] of halos) {
      const light = g.createRadialGradient(x, y, 0, x, y, r);
      light.addColorStop(0, color + "0a");
      light.addColorStop(0.52, color + "42");
      light.addColorStop(1, color + "00");
      g.fillStyle = light;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.restore();
  }
}

function line(g, edge, active, dim) {
  const { a, b, lane, directed } = edge;
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dist = Math.hypot(dx, dy) || 1;
  const bend = lane * 30;
  let cx = (a.x + b.x) * 0.5 - (dy / dist) * bend,
    cy = (a.y + b.y) * 0.5 + (dx / dist) * bend;
  g.strokeStyle = g.fillStyle = active ? a.palette.solid : dim ? "#203036" : "#59717c";
  g.lineWidth = active ? 2.3 : 1.5;
  g.beginPath();
  g.moveTo(a.x, a.y);
  if (a === b) {
    const r = a.radius + 22 + lane * 14;
    cx = b.x + r;
    cy = b.y - r * 1.85;
    g.bezierCurveTo(a.x - r, cy, cx, cy, b.x, b.y);
  } else g.quadraticCurveTo(cx, cy, b.x, b.y);
  g.stroke();
  if (!directed) return;
  const t = Math.atan2(b.y - cy, b.x - cx),
    u = Math.cos(t),
    v = Math.sin(t);
  const x = b.x - u * (b.radius + 2),
    y = b.y - v * (b.radius + 2);
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x - u * 8 - v * 4, y - v * 8 + u * 4);
  g.lineTo(x - u * 8 + v * 4, y - v * 8 - u * 4);
  g.fill();
}
// Place labels below, above or beside each node. Reserve occupied screen
// space in small buckets so dense diagrams can omit colliding labels.
function labelGrid(points) {
  const grid = new Map();
  function visit(x, y, rx, ry, add) {
    for (let i = Math.floor((x - rx) / 80); i <= Math.floor((x + rx) / 80); i++)
      for (let j = Math.floor((y - ry) / 40); j <= Math.floor((y + ry) / 40); j++) {
        const key = i * 65536 + j;
        const bucket = grid.get(key);
        if (add) {
          const rect = { x, y, rx, ry };
          if (bucket) bucket.push(rect);
          else grid.set(key, [rect]);
        } else if (bucket?.some((b) => Math.abs(b.x - x) < rx + b.rx && Math.abs(b.y - y) < ry + b.ry))
          return true;
      }
    return false;
  }
  for (const p of points) visit(p.x, p.y, p.radius, p.radius, true);
  return (x, y, r, width, priority) => {
    const half = width / 2 + 2;
    for (const [cx, cy] of [
      [x, y + r + 12],
      [x, y - r - 12],
      [x + r + half + 3, y],
      [x - r - half - 3, y],
    ]) {
      if (!visit(cx, cy, half, 9, false) || priority) {
        visit(cx, cy, half, 9, true);
        return [cx, cy];
      }
    }
  };
}
function paintLinks(g, scene, w, h) {
  const { points, edges, chosen, matches } = scene;
  const selected = chosen !== null;
  const place = labelGrid(points);
  g.fillStyle = "#1d292e";
  for (let x = 12; x < w; x += 24) for (let y = 12; y < h; y += 24) g.fillRect(x, y, 1.5, 1.5);
  for (const e of edges) line(g, e, e.a.node.id === chosen || e.b.node.id === chosen, selected);
  for (const p of points) {
    const {
      x,
      y,
      radius: r,
      palette: c,
      node: { id },
    } = p;
    if (x < -120 || y < -60 || x > w + 120 || y > h + 60) continue;
    const active = id === chosen;
    const dim = matches ? !matches.has(id) : selected && !active && !p.near;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = surfaceFill(g, p, x, y, r, scene.theme, !dim, dim, scene.shading);
    g.fill();
    if (active) {
      g.strokeStyle = paper;
      g.lineWidth = 2;
      g.stroke();
    }
    if (r >= 10) {
      g.fillStyle = dim ? c.muted : c.text;
      mark(g, x, y, r * 0.65, p.petals);
    }
    if (r >= 7 || active || matches?.has(id)) {
      g.font = "600 " + Math.round(Math.min(15, 10 + r * 0.25)) + "px system-ui";
      const location = place(x, y, r, Math.min(p.labelWidth, g.measureText(p.caption).width), active);
      if (!location) continue;
      const [tx, ty] = location;
      g.strokeStyle = ink;
      g.lineWidth = 4;
      g.lineJoin = "round";
      g.strokeText(p.caption, tx, ty, p.labelWidth);
      g.fillStyle = dim ? c.muted : paper;
      g.fillText(p.caption, tx, ty, p.labelWidth);
    }
  }
}
