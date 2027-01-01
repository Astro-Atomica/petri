let scheduled = false,
  tour = 0n,
  started = 0,
  previous = 0,
  monitor = false,
  activePointer = null;
const encoder = new TextEncoder();
function wake() {
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(frame);
  }
}
function input(op, x = 0, y = 0, text = "") {
  const length = text
    ? encoder.encodeInto(text, new Uint8Array(api.memory.buffer, ptr, 256)).written
    : 0;
  api.petri_input(live, op, x, y, ptr, length);
  wake();
}
function stopTour() {
  if (tour) {
    api.petri_close(tour);
    tour = 0n;
    wake();
  }
}
function play() {
  if (tour) {
    stopTour();
    return;
  }
  if (activePointer !== null) return;
  search.blur();
  tour = api.petri_open();
  started = 0;
  samples = [];
  costs = [];
  previous = 0;
  wake();
}
// Measure requestAnimationFrame cadence separately from CPU time spent preparing a frame.
// Leave idle time and background-tab pauses out of the sample.
let samples = [],
  costs = [],
  shown = 0;
function stats() {
  const total = samples.reduce((a, b) => a + b, 0);
  const percentile = (arr) => arr.slice().sort((a, b) => a - b)[Math.ceil(arr.length * 0.95) - 1] || 0;
  return {
    frames: samples.length,
    ms: total,
    fps: total ? (1000 * samples.length) / total : 0,
    p95Interval: percentile(samples),
    p95Work: percentile(costs),
    over20ms: samples.filter((n) => n > 20).length,
    width: canvas.width,
    height: canvas.height,
  };
}
window.petriStats = stats;
function frame(now) {
  scheduled = false;
  const begin = performance.now();
  if (tour && !started) started = now;
  if (tour && now - started >= 19200) stopTour();
  const dt = previous ? now - previous : 16.67;
  api.petri_frame(tour || live, Math.min(50, dt), tour ? Math.floor(now - started) : -1, ptr, capacity);
  draw();
  if (previous && dt > 0) {
    samples.push(dt);
    costs.push(performance.now() - begin);
  }
  if (samples.length > 12000) {
    samples.splice(0, 600);
    costs.splice(0, 600);
  }
  if (monitor && now - shown > 400) {
    const r = stats();
    meter.textContent = r.fps.toFixed(1) + " FPS   ·   p95 work " + r.p95Work.toFixed(2) + " ms";
    shown = now;
  }
  if (tour || data[0]) wake();
  previous = scheduled ? now : 0;
}
function pointer(e, op) {
  const box = canvas.getBoundingClientRect();
  const x = (e.clientX - box.left - ox) / sx,
    y = (e.clientY - box.top - oy) / sy;
  input(op, portrait ? y : x, portrait ? 600 - x : y);
}
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointerdown", (e) => {
  if (activePointer !== null) return;
  if (tour) {
    stopTour();
    return;
  }
  search.blur();
  activePointer = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  pointer(e, e.button !== 0 || e.shiftKey ? 2 : 1);
});
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerId === activePointer) pointer(e, 3);
});
canvas.addEventListener("pointerup", (e) => {
  if (e.pointerId === activePointer) {
    pointer(e, 4);
    activePointer = null;
  }
});
function cancelDrag() {
  if (activePointer !== null) {
    activePointer = null;
    input(5);
  }
}
canvas.addEventListener("lostpointercapture", (e) => {
  if (activePointer === e.pointerId) cancelDrag();
});
canvas.addEventListener("pointercancel", cancelDrag);
window.addEventListener("blur", cancelDrag);
document.addEventListener("visibilitychange", () => {
  previous = 0;
  if (document.hidden) {
    cancelDrag();
    stopTour();
  }
});
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    stopTour();
    input(9, Math.exp(Math.max(-1, Math.min(1, -e.deltaY * (e.deltaMode ? 0.04 : 0.0014)))));
  },
  { passive: false },
);
search.addEventListener("focus", () => {
  if (tour) {
    stopTour();
    search.value = "";
  }
});
search.addEventListener("input", () => {
  stopTour();
  input(8, 0, 0, search.value);
});
function back() {
  if (tour) stopTour();
  else {
    input(6);
    activePointer = null;
    search.blur();
  }
}
$("back").onclick = back;
action.onclick = play;
$("undo").onclick = () => input(7);
$("plus").onclick = () => {
  stopTour();
  input(9, 1.2);
};
$("minus").onclick = () => {
  stopTour();
  input(9, 1 / 1.2);
};
$("scale").onclick = () => {
  stopTour();
  input(10);
};
window.addEventListener("keydown", (e) => {
  if (e.key === "F2") {
    e.preventDefault();
    if (!e.repeat) play();
    return;
  }
  if (e.key === "F3") {
    e.preventDefault();
    if (!e.repeat) {
      monitor = !monitor;
      meter.hidden = !monitor;
      wake();
    }
    return;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    back();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && document.activeElement !== search) {
    e.preventDefault();
    stopTour();
    input(7);
    return;
  }
  if (e.key === "Enter" && document.activeElement === search) {
    search.blur();
    return;
  }
  if (
    !e.ctrlKey &&
    !e.altKey &&
    !e.metaKey &&
    e.key.length === 1 &&
    document.activeElement !== search &&
    activePointer === null
  ) {
    if (e.key === " " && document.activeElement.tagName === "BUTTON") return;
    if (e.key === "/") e.preventDefault();
    search.focus();
  }
});
window.addEventListener("resize", resize);
resize();
if (location.hash === "#bench") {
  monitor = true;
  meter.hidden = false;
  play();
}
