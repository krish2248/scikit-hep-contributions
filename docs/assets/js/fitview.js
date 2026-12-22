// Figure 3: the fit, one panel per charge, and sliders that move four of its parameters
// so you can see why MIGRAD stopped where it did. Figure 4: the fit with one choice
// changed at a time.

import { chi2, expected, integral } from "./model.js";
import { bindHover, el, fmt, frame, linear, onWidthChange, svgMath, svgPoint, ticks, tooltip, widthOf } from "./plot.js";

let W = 560;
const H = 500;
let MAIN = { x: 78, y: 12, w: 462, h: 300 };
let RES = { x: 78, y: 330, w: 462, h: 104 };

function layout(node) {
  W = widthOf(node, 300, 560);
  const left = W < 440 ? 62 : 78;
  MAIN = { x: left, y: 12, w: W - left - 20, h: 300 };
  RES = { x: left, y: 330, w: W - left - 20, h: 104 };
}
const COLORS = { 1: "#257de0", "-1": "#e8661f" };
const SLIDERS = ["mu", "sigma", "a_raw", "n_sig"];

export function initFit(root, site) {
  const fit = site.fit;
  const best = Object.fromEntries(Object.entries(fit.parameters).map(([k, v]) => [k, v.value]));
  const p = { ...best };
  const panels = [1, -1].map((charge) => {
    const svg = root.querySelector(`svg[data-charge="${charge > 0 ? "plus" : "minus"}"]`);
    return { charge, svg, tip: tooltip(svg.parentElement) };
  });
  const show = {
    signal: root.querySelector("[name=showSignal]"),
    background: root.querySelector("[name=showBackground]"),
  };
  const readout = root.querySelector("[data-out=chi2]");

  for (const name of SLIDERS) {
    const input = root.querySelector(`[name=p_${name}]`);
    input.value = best[name];
    input.addEventListener("input", () => {
      p[name] = +input.value;
      update();
    });
  }
  root.querySelector("[data-reset-fit]").addEventListener("click", () => {
    Object.assign(p, best);
    for (const name of SLIDERS) root.querySelector(`[name=p_${name}]`).value = best[name];
    update();
  });
  show.signal.addEventListener("change", update);
  show.background.addEventListener("change", update);

  function update() {
    for (const name of SLIDERS) {
      const digits = { mu: 1, sigma: 1, a_raw: 3, n_sig: 0 }[name];
      root.querySelector(`[data-out=p_${name}]`).textContent = fmt(p[name], digits);
    }
    for (const panel of panels) draw(panel);
    const value = chi2(fit, p);
    const delta = value - fit.fval;
    let verdict;
    if (Math.abs(delta) < 0.005) verdict = "This is MIGRAD's minimum.";
    else if (delta > 0) verdict = `${fmt(delta, 2)} above MIGRAD's minimum of ${fmt(fit.fval, 2)}.`;
    else verdict = `${fmt(-delta, 2)} below MIGRAD's minimum. You found a better fit than iminuit.`;
    readout.innerHTML = `\u03c7\u00b2 = <b>${fmt(value, 2)}</b> for ${fit.ndof} degrees of freedom. ${verdict}`;
  }

  function draw({ charge, svg, tip }) {
    layout(svg.parentElement);
    tip.hide();
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.replaceChildren();
    const counts = charge > 0 ? fit.counts_plus : fit.counts_minus;
    const edges = fit.edges;
    const lo = edges[0];
    const hi = edges[edges.length - 1];
    const mu = expected(edges, p, charge);
    const x = linear([lo, hi], [MAIN.x, MAIN.x + MAIN.w]);
    const yMax = Math.max(...counts.map((n) => n + Math.sqrt(n)), ...mu.total) * 1.12;
    const y = linear([0, yMax], [MAIN.y + MAIN.h, MAIN.y]);
    const color = COLORS[charge];

    // Smooth curves: expected candidates per 4 MeV centred on each point.
    const half = (edges[1] - edges[0]) / 2;
    const at = (xx) => integral(xx, p, charge, lo, hi);
    const curve = { total: [], signal: [], background: [] };
    for (let xx = lo + half; xx <= hi - half + 1e-9; xx += 1) {
      const a = at(xx - half);
      const b = at(xx + half);
      curve.signal.push([xx, b.signal - a.signal]);
      curve.background.push([xx, b.background - a.background]);
      curve.total.push([xx, b.signal - a.signal + b.background - a.background]);
    }
    const path = (pts) => pts.map(([xx, v], i) => `${i ? "L" : "M"}${x(xx).toFixed(2)},${y(v).toFixed(2)}`).join("");

    if (show.background.checked) {
      const bg = curve.background;
      el(
        "path",
        { d: `${path(bg)}L${x(bg[bg.length - 1][0])},${y(0)}L${x(bg[0][0])},${y(0)}Z`, class: "bkg" },
        svg,
      );
    }
    if (show.signal.checked) el("path", { d: path(curve.signal), class: "sig", stroke: color }, svg);
    el("path", { d: path(curve.total), class: "model", stroke: color }, svg);

    const pts = el("g", { class: "data" }, svg);
    counts.forEach((n, i) => {
      const cx = x((edges[i] + edges[i + 1]) / 2);
      const e = Math.sqrt(n);
      el("line", { x1: cx, x2: cx, y1: y(n - e), y2: y(Math.min(n + e, yMax)) }, pts);
      el("circle", { cx, cy: y(n), r: 2.4 }, pts);
    });

    const isPlus = charge > 0;
    frame(svg, MAIN, {
      x,
      y,
      hideXLabels: true,
      yTitle: "Candidates / (4 MeV)",
      yTitleOffset: MAIN.x - 16,
      xCount: 5,
    });
    const name = el("text", { x: MAIN.x + MAIN.w - 16, y: MAIN.y + 34, "text-anchor": "end", class: "panel-name" }, svg);
    name.innerHTML = svgMath(
      isPlus
        ? "B<tspan baseline-shift='super' font-size='70%'>+</tspan>"
        : "B<tspan baseline-shift='super' font-size='70%'>\u2212</tspan>",
    );
    const n = signalCount(p, charge);
    const yieldText = el("text", { x: MAIN.x + MAIN.w - 16, y: MAIN.y + 56, "text-anchor": "end", class: "panel-note" }, svg);
    yieldText.textContent = `signal ${fmt(n)}`;

    // Residuals: (data - fit) / sqrt(fit).
    const pulls = counts.map((nn, i) => (nn - mu.total[i]) / Math.sqrt(mu.total[i]));
    const yr = linear([-4.5, 4.5], [RES.y + RES.h, RES.y]);
    for (const level of [-2, 2]) {
      el("line", { x1: RES.x, x2: RES.x + RES.w, y1: yr(level), y2: yr(level), class: "guide" }, svg);
    }
    const bars = el("g", { class: "res", fill: color }, svg);
    pulls.forEach((v, i) => {
      const x0 = x(edges[i]) + 0.6;
      const x1 = x(edges[i + 1]) - 0.6;
      const clamped = Math.max(-4.5, Math.min(4.5, v));
      el("rect", { x: x0, width: x1 - x0, y: Math.min(yr(0), yr(clamped)), height: Math.abs(yr(clamped) - yr(0)) }, bars);
    });
    frame(svg, RES, {
      x,
      y: yr,
      yTicks: ticks(-4, 4, 4),
      xTitle: "<tspan font-style='italic'>m</tspan>(KKK) [MeV]",
      yTitle: "Pull",
      yTitleOffset: MAIN.x - 16,
      xCount: 5,
    });

    const hover = el("g", { class: "hover" }, svg);
    const hit = el("rect", { x: MAIN.x, y: MAIN.y, width: MAIN.w, height: RES.y + RES.h - MAIN.y, class: "hit" }, svg);
    tip.onHide = () => hover.replaceChildren();
    const onPointer = (ev) => {
      const pt = svgPoint(svg, ev);
      const i = Math.min(counts.length - 1, Math.max(0, Math.floor((pt.x - MAIN.x) / (MAIN.w / counts.length))));
      hover.replaceChildren();
      el("rect", { x: x(edges[i]), y: MAIN.y, width: x(edges[i + 1]) - x(edges[i]), height: RES.y + RES.h - MAIN.y, class: "hover-bin" }, hover);
      const r = svg.getBoundingClientRect();
      tip.show(
        `<b>${fmt(edges[i])}\u2013${fmt(edges[i + 1])} MeV</b><br>Data ${fmt(counts[i])}<br>Fit ${fmt(mu.total[i], 1)}<br>Pull ${fmt(pulls[i], 2)}`,
        (x(edges[i]) / W) * r.width,
        (pt.y / H) * r.height,
      );
    };
    bindHover(hit, onPointer, () => tip.hide());
  }

  update();
  onWidthChange(panels[0].svg.parentElement, () => panels.forEach(draw));
  fillParameterTable(root.querySelector("[data-params]"), fit);
}

function signalCount(p, charge) {
  return (p.n_sig * (1 - charge * p.a_raw)) / 2;
}

const PARAM_NAMES = {
  n_sig: ["Signal yield, both charges", 0],
  a_raw: ["A<sub>raw</sub>", 4],
  mu: ["Mean <i>\u03bc</i> (MeV)", 2],
  sigma: ["Core width <i>\u03c3</i> (MeV)", 2],
  f_core: ["Core fraction", 3],
  width_ratio: ["Wide / core width", 3],
  n_bkg_plus: ["Background yield, B<sup>+</sup>", 0],
  slope_plus: ["Background slope, B<sup>+</sup> (1/GeV)", 2],
  n_bkg_minus: ["Background yield, B<sup>\u2212</sup>", 0],
  slope_minus: ["Background slope, B<sup>\u2212</sup> (1/GeV)", 2],
};

function fillParameterTable(table, fit) {
  const rows = Object.entries(PARAM_NAMES).map(([k, [label, d]]) => {
    const v = fit.parameters[k];
    return `<tr><th scope="row">${label}</th><td>${fmt(v.value, d)}</td><td>\u00b1 ${fmt(v.error, d)}</td></tr>`;
  });
  table.innerHTML = `<thead><tr><th scope="col">Parameter</th><th scope="col">Value</th><th scope="col">Uncertainty</th></tr></thead><tbody>${rows.join("")}</tbody>`;
}

// Figure 4: A_raw for each variation, as a dot with its error bar.
export function initVariations(root, site) {
  const svg = root.querySelector("svg");
  const plotNode = root.querySelector(".plot");
  const rows = [
    ["Nominal", { a_raw: site.fit.parameters.a_raw.value, a_raw_err: site.fit.parameters.a_raw.error, p_value: site.fit.p_value }],
    ...Object.entries(site.variations),
  ];

  function draw() {
    const Wv = widthOf(plotNode, 300, 860);
    const narrow = Wv < 620;
    // Wide: name | dot plot | p-value. Narrow: the name on its own line above each row.
    const rowH = narrow ? 52 : 38;
    const box = narrow
      ? { x: 12, y: 8, w: Wv - 24 - 74, h: rowH * rows.length }
      : { x: 300, y: 10, w: Wv - 300 - 120, h: rowH * rows.length };
    const Hv = box.y + box.h + 50;
    svg.setAttribute("viewBox", `0 0 ${Wv} ${Hv}`);
    svg.replaceChildren();
    const lo = Math.min(...rows.map(([, v]) => v.a_raw - v.a_raw_err));
    const hi = Math.max(...rows.map(([, v]) => v.a_raw + v.a_raw_err));
    const pad = (hi - lo) * 0.12;
    const x = linear([lo - pad, hi + pad], [box.x, box.x + box.w]);
    const nominal = rows[0][1].a_raw;
    el("line", { x1: x(nominal), x2: x(nominal), y1: box.y, y2: box.y + box.h, class: "guide" }, svg);
    rows.forEach(([name, v], i) => {
      const top = box.y + rowH * i;
      const cy = narrow ? top + 36 : top + rowH / 2;
      const label = el(
        "text",
        narrow
          ? { x: box.x, y: top + 16, class: i ? "row-label" : "row-label strong" }
          : { x: box.x - 14, y: cy + 5, "text-anchor": "end", class: i ? "row-label" : "row-label strong" },
        svg,
      );
      label.textContent = name;
      el("line", { x1: x(v.a_raw - v.a_raw_err), x2: x(v.a_raw + v.a_raw_err), y1: cy, y2: cy, class: "errbar" }, svg);
      el("circle", { cx: x(v.a_raw), cy, r: 4.5, class: "dot" }, svg);
      const pv = el("text", { x: box.x + box.w + 14, y: cy + 5, class: v.p_value < 0.01 ? "row-label bad" : "row-label" }, svg);
      pv.textContent = `p = ${v.p_value < 0.01 ? fmt(v.p_value, 4) : fmt(v.p_value, 2)}`;
    });
    const t = ticks(lo - pad, hi + pad, narrow ? 3 : 5);
    const axis = el("g", { class: "axes" }, svg);
    el("line", { x1: box.x, x2: box.x + box.w, y1: box.y + box.h, y2: box.y + box.h, class: "frame-line" }, axis);
    for (const v of t.values) {
      el("line", { x1: x(v), x2: x(v), y1: box.y + box.h, y2: box.y + box.h - 7, class: "tick" }, axis);
      const lt = el("text", { x: x(v), y: box.y + box.h + 18, "text-anchor": "middle", class: "tick-label" }, axis);
      lt.textContent = fmt(v, 2);
    }
    const title = el("text", { x: box.x + box.w, y: box.y + box.h + 40, "text-anchor": "end", class: "axis-title" }, axis);
    title.innerHTML = svgMath("A<tspan baseline-shift='sub' font-size='70%'>raw</tspan>");
  }

  draw();
  onWidthChange(plotNode, draw);
}
