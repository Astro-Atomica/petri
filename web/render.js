const $ = (id) => document.getElementById(id);
const canvas = document.querySelector("canvas"),
  g = canvas.getContext("2d", { alpha: false });
const search = $("search"),
  dest = $("dest"),
  action = $("action"),
  meter = $("meter");
const live = api.petri_open(),
  capacity = 16384,
  ptr = api.blood_alloc(4 * capacity, 16);
if (!ptr || !live) throw Error("No board memory");
let data, index;
function readFrame(offset) {
  if (!data || data.buffer !== api.memory.buffer)
    data = new Float32Array(api.memory.buffer, ptr, capacity);
  index = offset;
}
const decoder = new TextDecoder();
function word() {
  const length = data[index++];
  const start = index;
  index += length;
  return decoder.decode(Uint8Array.from(data.subarray(start, index)));
}
const ink = "#080e12",
  paper = "#f2f6f5";
const accent = ["#00ff88", "#8fe5ad", "#ffbc6d", "#c2a4ff", "#64dafa", "#ff8e79", "#ff9fc8"];
const dark = ["#0f2720", "#15342b", "#392a1d", "#292140", "#0e3041", "#3a2123", "#361f32"];
const marks = [],
  tiles = [];
const end = Number(api.petri_catalog(live, ptr, capacity));
readFrame(0);
// The Blood catalog starts with seven vector marks. Bake once at high resolution.
for (let i = 0; i < accent.length; i++) {
  const img = document.createElement("canvas");
  img.width = img.height = 200;
  const ctx = img.getContext("2d");
  ctx.translate(100, 100);
  ctx.scale(98, 98);
  const paths = data[index++];
  for (let j = 0; j < paths; j++) {
    const count = data[index++];
    ctx.fillStyle = data[index++] ? accent[i] : ink;
    ctx.beginPath();
    for (let k = 0; k < count; k++) ctx.lineTo(data[index++], data[index++]);
    ctx.closePath();
    ctx.fill();
  }
  marks.push(img);
}
while (index < end) tiles.push({ title: word(), detail: word() });
const sprites = new Map();
// Rasterize each label once. Zooming scales its image instead of allocating a
// new browser font and shaping the same string on every animation frame.
function sprite(text, headline, color) {
  const key = color + headline + text;
  let label = sprites.get(key);
  if (label) return label;
  const size = headline ? 76 : 36;
  const font = headline ? '650 76px "Segoe UI",system-ui,sans-serif' : "bold 36px Consolas,monospace";
  g.font = font;
  const measured = g.measureText(text);
  const width = Math.ceil(measured.width) + 6;
  const img = document.createElement("canvas");
  img.width = width;
  img.height = Math.ceil(size * 1.36);
  const ctx = img.getContext("2d");
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.fillText(
    text,
    3,
    (img.height + measured.actualBoundingBoxAscent - measured.actualBoundingBoxDescent) / 2,
  );
  label = { img, w: width / size, h: img.height / size };
  sprites.set(key, label);
  return label;
}
let W, H, sx, sy, ox, oy, dpr, portrait;
function resize() {
  W = canvas.clientWidth;
  H = canvas.clientHeight;
  dpr = Math.min(devicePixelRatio, Math.sqrt(8294400 / (W * H)));
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  portrait = W < H;
  const cols = portrait ? 600 : 960,
    rows = portrait ? 960 : 600;
  sx = Math.max(W / cols, (H / rows) * 0.83);
  sy = Math.max(H / rows, (W / cols) * 0.78);
  ox = (W - cols * sx) / 2;
  oy = (H - rows * sy) / 2;
  g.imageSmoothingQuality = "medium";
  g.setTransform(dpr * sx, 0, 0, dpr * sy, dpr * ox, dpr * oy);
  wake();
}
function print(label, x, y, height) {
  if (height * sy < 8) return;
  const w = (height * label.w * sy) / sx,
    h = height * label.h;
  g.drawImage(label.img, x - w / 2, y - h / 2, w, h);
}
function fit(start, stop, x, y, ratio) {
  let ax = data[stop - 2],
    ay = data[stop - 1],
    r = 200;
  for (let j = start; j < stop; j += 2) {
    const bx = data[j],
      by = data[j + 1],
      dx = bx - ax,
      dy = by - ay,
      len = Math.sqrt(dx * dx + dy * dy);
    if (len > 0.01)
      r = Math.min(
        r,
        (dx * (y - ay) - dy * (x - ax) - 5 * len) / (Math.abs(dx) + ratio * Math.abs(dy)),
      );
    ax = bx;
    ay = by;
  }
  return Math.max(0, 2 * r);
}
function tile(i) {
  const n = data[index],
    group = data[index + 1],
    match = data[index + 2],
    k = data[index + 5];
  let x = data[index + 3],
    y = data[index + 4];
  const start = index + 6,
    stop = start + n * 2;
  index = stop;
  if (n < 3) return;
  // Rotate geometry in the scratch view only. Text and icons stay upright.
  if (portrait) {
    const oldX = x;
    x = 600 - y;
    y = oldX;
    for (let j = start; j < stop; j += 2) {
      const px = data[j];
      data[j] = 600 - data[j + 1];
      data[j + 1] = px;
    }
  }
  const card = tiles[i],
    head = i < marks.length;
  const color = head ? accent[group] : dark[group];
  if (i === data[3] && group !== data[4] && data[4]) showDestination(data[4]);
  const scale = 1 - Math.min(0.24, 3.65 / Math.max(12, k)),
    radius = Math.min(26, 0.27 * k + 3);
  let ax = data[stop - 2],
    ay = data[stop - 1];
  g.globalAlpha = filter && !match ? 0.29 : 1;
  g.beginPath();
  for (let j = start; j < stop; j += 2) {
    const bx = data[j],
      by = data[j + 1],
      next = j + 2 === stop ? start : j + 2;
    const dx = ax - bx,
      dy = ay - by,
      ex = data[next] - bx,
      ey = data[next + 1] - by;
    const a = scale * Math.min(0.42, radius / Math.sqrt(dx * dx + dy * dy));
    const b = scale * Math.min(0.42, radius / Math.sqrt(ex * ex + ey * ey));
    const vx = x + (bx - x) * scale,
      vy = y + (by - y) * scale;
    if (j === start) g.moveTo(vx + dx * a, vy + dy * a);
    else g.lineTo(vx + dx * a, vy + dy * a);
    g.quadraticCurveTo(vx, vy, vx + ex * b, vy + ey * b);
    ax = bx;
    ay = by;
  }
  g.closePath();
  g.fillStyle = color;
  g.fill();
  if (!head) {
    g.strokeStyle = accent[group] + (i === data[3] ? "ff" : "53");
    g.lineWidth = (i === data[3] ? 2 : 1) / sy;
    g.stroke();
  }
  if (k < 9) return;
  const size = Math.min(k, (k * sx) / sy);
  const title = sprite(card.title, true, head ? ink : accent[group]);
  const maxTitle = (fit(start, stop, x, y, 2.7) * 2.7 * sx) / sy / title.w;
  if (head && size > 36) {
    const r = size * 0.175;
    g.drawImage(marks[i], x - (r * sy) / sx, y - size * 0.235 - r, (2 * r * sy) / sx, 2 * r);
    print(title, x, y + size * 0.103, Math.min(34, size * 0.235, maxTitle * 0.94));
    const sub = sprite(card.detail.toUpperCase(), false, ink);
    print(
      sub,
      x,
      y + size * 0.324,
      Math.min(12, Math.max(size * 0.102, 9 / sy), (1.28 * size) / sub.w),
    );
  } else {
    const fs = Math.min(18, size * 0.27, maxTitle * 0.94);
    const show = size > 42 || fs * sy < 8;
    if (show) {
      g.fillStyle = accent[group];
      const radius = Math.max(1.8 / sy, Math.min(3.2, size * 0.04));
      g.beginPath();
      g.ellipse(x, y - (fs * sy < 8 ? 0 : size * 0.17), (radius * sy) / sx, radius, 0, 0, Math.PI * 2);
      g.fill();
    }
    print(title, x, y + (show ? size * 0.081 : 0), fs);
  }
}
function showDestination(group) {
  dest.hidden = false;
  dest.textContent = "Move to " + tiles[group].title;
  dest.style.background = accent[group];
  dest.style.color = ink;
  dest.style.left =
    Math.max(70, Math.min(W - 70, ox + (portrait ? 600 - data[6] : data[5]) * sx)) + "px";
  dest.style.top = Math.max(22, oy + ((portrait ? data[5] : data[6]) - 70) * sy) + "px";
}
let filter = "",
  lastStatus = "",
  lastZoom = 0;
function draw() {
  readFrame(9);
  filter = word();
  const notice = word();
  for (let i = 1; i < marks.length; i++) tiles[i].detail = word();
  if (search.value !== filter) search.value = filter;
  const status = filter
    ? data[2] + (data[2] === 1 ? " result" : " results")
    : notice || tiles[0].detail + " · " + (marks.length - 1) + " collections";
  const zoom = Math.round(data[8] * 100);
  if (lastZoom !== zoom) {
    $("scale").textContent = zoom + "%";
    lastZoom = zoom;
  }
  if (lastStatus !== status + !!tour + data[7]) {
    lastStatus = status + !!tour + data[7];
    $("status").textContent = status;
    $("undo").disabled = !!tour || !data[7];
    action.lastElementChild.textContent = tour ? "End tour" : "Play tour";
    action.setAttribute("aria-pressed", String(!!tour));
  }
  g.globalAlpha = 1;
  g.fillStyle = ink;
  g.fillRect(-1, -1, 962, 962);
  dest.hidden = true;
  for (let i = 0; i < tiles.length; i++) tile(i);
  g.globalAlpha = 1;
  if (tour && data[3] >= 0) {
    g.fillStyle = paper;
    g.strokeStyle = ink;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(portrait ? 600 - data[6] : data[5], portrait ? data[5] : data[6], 9, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
}
