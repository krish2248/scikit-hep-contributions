// Small SVG plotting helpers in the style of ROOT and mplhep: a frame with ticks pointing
// inwards on all four sides, axis titles at the far end of each axis.

const NS = "http://www.w3.org/2000/svg";

export function el(name, attrs = {}, parent = null) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (parent) parent.appendChild(node);
  return node;
}

export function linear([d0, d1], [r0, r1]) {
  const k = (r1 - r0) / (d1 - d0);
  const f = (x) => r0 + (x - d0) * k;
  f.invert = (y) => d0 + (y - r0) / k;
  f.domain = [d0, d1];
  return f;
}

export function log10Scale([d0, d1], [r0, r1]) {
  const l0 = Math.log10(d0);
  const l1 = Math.log10(d1);
  const f = (x) => r0 + ((Math.log10(Math.max(x, d0)) - l0) * (r1 - r0)) / (l1 - l0);
  f.domain = [d0, d1];
  f.log = true;
  return f;
}

// "Nice" tick values: steps of 1, 2 or 5 times a power of ten.
export function ticks(lo, hi, count = 6) {
  const raw = (hi - lo) / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => raw <= s);
  const out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) {
    out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
  }
  return { values: out, step };
}

export function minorTicks(major, lo, hi, divisions = 5) {
  const step = major.step / divisions;
  const out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}

const fmtCache = new Map();
export function fmt(value, digits = 0) {
  const key = digits;
  if (!fmtCache.has(key)) {
    fmtCache.set(
      key,
      new Intl.NumberFormat("en-GB", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }),
    );
  }
  return fmtCache.get(key).format(value).replace("-", "\u2212");
}

// Draws the frame, ticks and labels. box = {x, y, w, h} in SVG units.
// opts: {x: scale, y: scale, xTitle, yTitle, xTicks, yTicks, xFormat, yFormat, hideXLabels}
export function frame(svg, box, opts) {
  const g = el("g", { class: "axes" }, svg);
  const { x, y } = opts;
  const major = 9;
  const minor = 5;
  const xt = opts.xTicks || ticks(x.domain[0], x.domain[1], opts.xCount || 8);
  const xMinor = minorTicks(xt, x.domain[0], x.domain[1]);
  const bottom = box.y + box.h;
  const right = box.x + box.w;
  for (const v of xMinor) {
    const px = x(v);
    el("line", { x1: px, x2: px, y1: bottom, y2: bottom - minor, class: "tick" }, g);
    el("line", { x1: px, x2: px, y1: box.y, y2: box.y + minor, class: "tick" }, g);
  }
  for (const v of xt.values) {
    const px = x(v);
    el("line", { x1: px, x2: px, y1: bottom, y2: bottom - major, class: "tick" }, g);
    el("line", { x1: px, x2: px, y1: box.y, y2: box.y + major, class: "tick" }, g);
    if (!opts.hideXLabels) {
      const t = el("text", { x: px, y: bottom + 18, class: "tick-label", "text-anchor": "middle" }, g);
      t.textContent = (opts.xFormat || fmt)(v);
    }
  }
  let yValues;
  if (y.log) {
    yValues = [];
    for (let e = Math.ceil(Math.log10(y.domain[0])); 10 ** e <= y.domain[1]; e++) yValues.push(10 ** e);
    for (let e = Math.floor(Math.log10(y.domain[0])); 10 ** e <= y.domain[1]; e++) {
      for (let m = 2; m < 10; m++) {
        const v = m * 10 ** e;
        if (v < y.domain[0] || v > y.domain[1]) continue;
        const py = y(v);
        el("line", { x1: box.x, x2: box.x + minor, y1: py, y2: py, class: "tick" }, g);
        el("line", { x1: right, x2: right - minor, y1: py, y2: py, class: "tick" }, g);
      }
    }
  } else {
    const yt = opts.yTicks || ticks(y.domain[0], y.domain[1], opts.yCount || 6);
    yValues = yt.values;
    for (const v of minorTicks(yt, y.domain[0], y.domain[1])) {
      const py = y(v);
      el("line", { x1: box.x, x2: box.x + minor, y1: py, y2: py, class: "tick" }, g);
      el("line", { x1: right, x2: right - minor, y1: py, y2: py, class: "tick" }, g);
    }
  }
  for (const v of yValues) {
    const py = y(v);
    el("line", { x1: box.x, x2: box.x + major, y1: py, y2: py, class: "tick" }, g);
    el("line", { x1: right, x2: right - major, y1: py, y2: py, class: "tick" }, g);
    const t = el("text", { x: box.x - 8, y: py + 4, class: "tick-label", "text-anchor": "end" }, g);
    t.textContent = y.log ? fmtPow(v) : (opts.yFormat || fmt)(v);
  }
  el("rect", { x: box.x, y: box.y, width: box.w, height: box.h, class: "frame" }, g);
  if (opts.xTitle) {
    const t = el("text", { x: right, y: bottom + 40, class: "axis-title", "text-anchor": "end" }, g);
    t.innerHTML = svgMath(opts.xTitle);
  }
  if (opts.yTitle) {
    const t = el(
      "text",
      {
        x: 0,
        y: 0,
        class: "axis-title",
        "text-anchor": "end",
        transform: `translate(${box.x - (opts.yTitleOffset || 52)} ${box.y}) rotate(-90)`,
      },
      g,
    );
    t.innerHTML = svgMath(opts.yTitle);
  }
  return g;
}

function fmtPow(v) {
  const e = Math.round(Math.log10(v));
  return e <= 3 ? fmt(v) : `10${"\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079"[e] || e}`;
}

// A step outline through histogram counts (the "hist" draw option in ROOT).
export function stepPath(counts, edges, x, y) {
  let d = `M${x(edges[0])},${y(0)}`;
  for (let i = 0; i < counts.length; i++) {
    const py = y(counts[i]);
    d += `V${py}H${x(edges[i + 1])}`;
  }
  return d + `V${y(0)}`;
}

// One tooltip element per figure, positioned inside the figure.
export function tooltip(container) {
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.setAttribute("role", "status");
  tip.hidden = true;
  container.appendChild(tip);
  const api = {
    onHide: null,
    show(html, px, py) {
      tip.innerHTML = html;
      tip.hidden = false;
      const cw = container.clientWidth;
      const tw = tip.offsetWidth;
      const left = px + 14 + tw > cw ? px - tw - 14 : px + 14;
      tip.style.left = `${Math.max(0, left)}px`;
      tip.style.top = `${Math.max(0, py - 10)}px`;
    },
    hide() {
      tip.hidden = true;
      if (api.onHide) api.onHide();
    },
  };
  document.addEventListener("pointerdown", (e) => {
    if (!container.contains(e.target)) api.hide();
  });
  return api;
}

// Mouse position in SVG user units.
export function svgPoint(svg, event) {
  const pt = svg.createSVGPoint();
  pt.x = event.clientX;
  pt.y = event.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}

// Mouse position in pixels relative to an element.
export function localPoint(node, event) {
  const r = node.getBoundingClientRect();
  return [event.clientX - r.left, event.clientY - r.top];
}

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Width to draw a figure at, in CSS pixels, so its text keeps its size on a phone.
export function widthOf(node, min, max) {
  const w = node.clientWidth || max;
  return Math.round(Math.max(min, Math.min(max, w)));
}

// Calls fn when the node's width changes (not its height, which the drawing sets).
export function onWidthChange(node, fn) {
  let last = node.clientWidth;
  let frame = 0;
  new ResizeObserver(() => {
    const w = node.clientWidth;
    if (Math.abs(w - last) < 1) return;
    last = w;
    // Redraw on the next frame: redrawing inside the callback changes the observed
    // element's height and makes the browser report a ResizeObserver loop.
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fn);
  }).observe(node);
}

// Superscripts and subscripts in SVG text. Firefox ignores baseline-shift, so shift the
// small text with dy and move back with an invisible character afterwards.
export function svgMath(markup) {
  return markup.replace(
    /<tspan baseline-shift='(super|sub)' font-size='70%'>(.*?)<\/tspan>/g,
    (_, kind, text) =>
      kind === "super"
        ? `<tspan dy='-0.45em' font-size='70%'>${text}</tspan><tspan dy='0.315em'>\u200b</tspan>`
        : `<tspan dy='0.3em' font-size='70%'>${text}</tspan><tspan dy='-0.21em'>\u200b</tspan>`,
  );
}

// Hover and tap: show on pointer move or press; on a mouse, hide when it leaves. A tap
// elsewhere on the page hides the tooltip (see tooltip()).
export function bindHover(hit, show, hide) {
  hit.addEventListener("pointermove", show);
  hit.addEventListener("pointerdown", show);
  hit.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse") hide();
  });
}
