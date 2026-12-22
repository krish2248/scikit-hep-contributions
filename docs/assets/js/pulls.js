// Figure 5: pull distributions of the 992 pseudo-experiments that converged. "Replay"
// drops them into the histogram one at a time, in the order they were generated.

import { bindHover, el, fmt, frame, linear, onWidthChange, reducedMotion, svgPoint, ticks, tooltip, widthOf } from "./plot.js";

let W = 820;
let H = 420;
let BOX = { x: 78, y: 12, w: 720, h: 340 };
const EDGES = Array.from({ length: 33 }, (_, i) => -4 + i * 0.25);
const LABELS = {
  a_raw: "A<sub>raw</sub>",
  n_plus: "N(B<sup>+</sup>)",
  n_minus: "N(B<sup>\u2212</sup>)",
};

export function initPulls(root, site) {
  const svg = root.querySelector("svg");
  const plotNode = root.querySelector(".plot");
  const tip = tooltip(plotNode);
  const radios = root.querySelectorAll("[name=pullVar]");
  const summary = root.querySelector("[data-out=pullSummary]");
  const replay = root.querySelector("[data-replay]");
  let shown = Infinity;
  let raf = 0;

  const variable = () => [...radios].find((r) => r.checked).value;

  function counts(values, upto) {
    const out = new Array(EDGES.length - 1).fill(0);
    for (let i = 0; i < Math.min(upto, values.length); i++) {
      const k = Math.floor((values[i] - EDGES[0]) / 0.25);
      if (k >= 0 && k < out.length) out[k] += 1;
    }
    return out;
  }

  function draw() {
    const name = variable();
    const values = site.toys.pulls[name];
    const n = Math.min(shown, values.length);
    const c = counts(values, n);
    tip.hide();
    W = widthOf(plotNode, 320, 820);
    H = W < 600 ? 340 : 420;
    const left = W < 600 ? 62 : 78;
    BOX = { x: left, y: 12, w: W - left - 14, h: H - 80 };
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.replaceChildren();
    const x = linear([-4, 4], [BOX.x, BOX.x + BOX.w]);
    // The axis is set by all the pulls, so it stays still while Replay fills it.
    const yMax = Math.max(values.length * 0.25 * 0.3989, ...counts(values, Infinity)) * 1.2;
    const y = linear([0, yMax], [BOX.y + BOX.h, BOX.y]);
    const bars = el("g", { class: "pull-bars" }, svg);
    c.forEach((v, i) => {
      if (!v) return;
      const x0 = x(EDGES[i]) + 1;
      const x1 = x(EDGES[i + 1]) - 1;
      el("path", { d: roundedTop(x0, x1, y(0), y(v), 3) }, bars);
    });
    // Unit Gaussian scaled to the number of pulls shown.
    let d = "";
    for (let t = -4; t <= 4.0001; t += 0.05) {
      const g = n * 0.25 * Math.exp(-0.5 * t * t) / Math.sqrt(2 * Math.PI);
      d += `${d ? "L" : "M"}${x(t).toFixed(2)},${y(g).toFixed(2)}`;
    }
    el("path", { d, class: "gauss" }, svg);
    const narrow = W < 600;
    const legend = el(
      "text",
      narrow
        ? { x: BOX.x + BOX.w - 8, y: BOX.y + 20, "text-anchor": "end", class: "direct-label" }
        : { x: x(1.9), y: y(n * 0.25 * 0.24) - 8, class: "direct-label" },
      svg,
    );
    legend.textContent = "mean 0, width 1";
    frame(svg, BOX, {
      x,
      y,
      xTicks: ticks(-4, 4, 8),
      xTitle: "Pull = (fitted \u2212 true) / uncertainty",
      yTitle: "Pseudo-experiments / 0.25",
      yTitleOffset: W < 600 ? 46 : 60,
    });
    const s = site.toys.summary[name];
    summary.innerHTML =
      `${LABELS[name]}: ${fmt(n)} pulls shown. Over all ${fmt(values.length)}: mean ${fmt(s.mean, 3)} \u00b1 ${fmt(s.mean_err, 3)}, ` +
      `width ${fmt(s.width, 3)} \u00b1 ${fmt(s.width_err, 3)}. ${site.toys.n_failed} of ${fmt(site.toys.n_toys)} fits failed (no valid minimum, or an inaccurate covariance matrix) and are left out.`;

    const hit = el("rect", { x: BOX.x, y: BOX.y, width: BOX.w, height: BOX.h, class: "hit" }, svg);
    const show = (ev) => {
      const pt = svgPoint(svg, ev);
      const k = Math.floor((x.invert(pt.x) + 4) / 0.25);
      if (k < 0 || k >= c.length) return tip.hide();
      const r = svg.getBoundingClientRect();
      tip.show(
        `<b>${fmt(EDGES[k], 2)} to ${fmt(EDGES[k + 1], 2)}</b><br>${fmt(c[k])} pseudo-experiments`,
        (pt.x / W) * r.width,
        (pt.y / H) * r.height,
      );
    };
    bindHover(hit, show, () => tip.hide());
  }

  function play() {
    cancelAnimationFrame(raf);
    if (reducedMotion()) {
      shown = Infinity;
      draw();
      return;
    }
    const total = site.toys.pulls[variable()].length;
    const start = performance.now();
    replay.disabled = true;
    const step = (now) => {
      const t = Math.min((now - start) / 3200, 1);
      shown = Math.round(total * t * t);
      draw();
      if (t < 1) raf = requestAnimationFrame(step);
      else replay.disabled = false;
    };
    raf = requestAnimationFrame(step);
  }

  for (const r of radios) {
    r.addEventListener("change", () => {
      cancelAnimationFrame(raf);
      replay.disabled = false;
      shown = Infinity;
      draw();
    });
  }
  replay.addEventListener("click", play);
  draw();
  onWidthChange(plotNode, draw);
}

// A bar with 3px rounded corners at its data end, anchored square to the baseline.
function roundedTop(x0, x1, yBase, yTop, r) {
  const rr = Math.min(r, (x1 - x0) / 2, Math.abs(yBase - yTop));
  return `M${x0},${yBase}V${yTop + rr}Q${x0},${yTop} ${x0 + rr},${yTop}H${x1 - rr}Q${x1},${yTop} ${x1},${yTop + rr}V${yBase}Z`;
}
