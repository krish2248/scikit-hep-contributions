// Figure 2: the mass spectrum under cuts you choose, filled from every candidate in the
// window, the way the analysis fills its histogram.

import { forEachSelected } from "./data.js";
import { histStats } from "./model.js";
import { bindHover, el, fmt, frame, linear, log10Scale, onWidthChange, stepPath, svgPoint, tooltip, widthOf } from "./plot.js";

let W = 900;
let H = 450;
let BOX = { x: 84, y: 14, w: 798, h: 370 };
let compact = false;

function layout(plot) {
  W = widthOf(plot, 320, 900);
  compact = W < 600;
  H = compact ? 380 : 450;
  const x = compact ? 60 : 84;
  BOX = { x, y: 14, w: W - x - 12, h: H - 80 };
}
const N_BINS = 200;
const COLORS = { plus: "#257de0", minus: "#e8661f" };
const NOMINAL = { minK: 0.5, maxPi: 0.5, muonVeto: true, polarity: "both" };

export function initExplorer(root, site, c) {
  const svg = root.querySelector("svg");
  const plotNode = root.querySelector(".plot");
  const tip = tooltip(plotNode);
  const [lo, hi] = site.encoding.window_mev;
  const edges = Array.from({ length: N_BINS + 1 }, (_, i) => lo + ((hi - lo) * i) / N_BINS);
  const stepsPerBin = Math.round((hi - lo) / N_BINS / c.massStep);
  const bin = new Uint8Array(c.n);
  for (let i = 0; i < c.n; i++) bin[i] = Math.floor(c.mass[i] / stepsPerBin);
  const peak = site.peak_window_mev.map((m) => Math.floor((m - lo) / c.massStep));

  const inputs = {
    minK: root.querySelector("[name=minK]"),
    maxPi: root.querySelector("[name=maxPi]"),
    muonVeto: root.querySelector("[name=muonVeto]"),
    log: root.querySelector("[name=log]"),
    polarity: root.querySelectorAll("[name=polarity]"),
  };
  const out = {
    minK: root.querySelector("[data-out=minK]"),
    maxPi: root.querySelector("[data-out=maxPi]"),
    window: root.querySelector("[data-out=window]"),
  };

  let plus;
  let minus;

  function cuts() {
    return {
      minK: +inputs.minK.value,
      maxPi: +inputs.maxPi.value,
      muonVeto: inputs.muonVeto.checked,
      polarity: [...inputs.polarity].find((r) => r.checked).value,
    };
  }

  function fill() {
    const cut = cuts();
    plus = new Float64Array(N_BINS);
    minus = new Float64Array(N_BINS);
    let wPlus = 0;
    let wMinus = 0;
    const { mass, flags } = c;
    forEachSelected(c, cut, (i) => {
      const positive = flags[i] & 1;
      if (positive) plus[bin[i]] += 1;
      else minus[bin[i]] += 1;
      if (mass[i] >= peak[0] && mass[i] < peak[1]) {
        if (positive) wPlus += 1;
        else wMinus += 1;
      }
    });
    out.minK.textContent = fmt(cut.minK, 2);
    out.maxPi.textContent = fmt(cut.maxPi, 2);
    const n = wPlus + wMinus;
    if (n > 0) {
      const a = (wMinus - wPlus) / n;
      const err = Math.sqrt((1 - a * a) / n);
      out.window.innerHTML =
        `In the peak window, ${fmt(site.peak_window_mev[0])}\u2013${fmt(site.peak_window_mev[1])} MeV: ` +
        `<span class="key plus" aria-hidden="true"></span><b>${fmt(wPlus)} B<sup>+</sup></b> and <span class="key minus" aria-hidden="true"></span><b>${fmt(wMinus)} B<sup>\u2212</sup></b>, ` +
        `a count asymmetry of ${fmt(a * 100, 1)} \u00b1 ${fmt(err * 100, 1)}%. ` +
        `This counts background too; the fit below separates it.`;
    } else {
      out.window.textContent = "No candidates pass these cuts. Loosen one of them.";
    }
    draw();
  }

  function draw() {
    layout(plotNode);
    tip.hide();
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.replaceChildren();
    const x = linear([lo, hi], [BOX.x, BOX.x + BOX.w]);
    const max = Math.max(1, ...plus, ...minus);
    const logScale = inputs.log.checked;
    const y = logScale
      ? log10Scale([0.5, max * 4], [BOX.y + BOX.h, BOX.y])
      : linear([0, max * 1.18], [BOX.y + BOX.h, BOX.y]);

    const fitBand = el("g", { class: "band" }, svg);
    el(
      "rect",
      { x: x(5200), y: BOX.y, width: x(5600) - x(5200), height: BOX.h, class: "fit-range" },
      fitBand,
    );
    if (!compact) {
      const label = el("text", { x: x(5200) + 8, y: BOX.y + 20, class: "band-label" }, fitBand);
      label.textContent = "fit range";
    }

    const base = logScale ? 0.5 : 0;
    const yb = (v) => y(Math.max(v, base));
    el("path", { d: stepPath(plus, edges, x, yb), class: "step", stroke: COLORS.plus }, svg);
    el("path", { d: stepPath(minus, edges, x, yb), class: "step", stroke: COLORS.minus }, svg);

    frame(svg, BOX, {
      x,
      y,
      xTitle: "<tspan font-style='italic'>m</tspan>(K<tspan baseline-shift='super' font-size='70%'>\u00b1</tspan>K<tspan baseline-shift='super' font-size='70%'>+</tspan>K<tspan baseline-shift='super' font-size='70%'>\u2212</tspan>) [MeV]",
      yTitle: "Candidates / (4 MeV)",
      yTitleOffset: compact ? 48 : 66,
      xCount: compact ? 4 : 8,
    });
    statBox(svg, plus, minus);
    const hover = el("g", { class: "hover" }, svg);
    const hit = el("rect", { x: BOX.x, y: BOX.y, width: BOX.w, height: BOX.h, class: "hit" }, svg);
    tip.onHide = () => hover.replaceChildren();
    const show = (e) => {
      const p = svgPoint(svg, e);
      const i = Math.min(N_BINS - 1, Math.max(0, Math.floor((p.x - BOX.x) / (BOX.w / N_BINS))));
      hover.replaceChildren();
      el("rect", { x: x(edges[i]), y: BOX.y, width: x(edges[i + 1]) - x(edges[i]), height: BOX.h, class: "hover-bin" }, hover);
      const r = svg.getBoundingClientRect();
      tip.show(
        `<b>${fmt(edges[i])}\u2013${fmt(edges[i + 1])} MeV</b><br>` +
          `<span class="key plus"></span>B<sup>+</sup> ${fmt(plus[i])}<br>` +
          `<span class="key minus"></span>B<sup>\u2212</sup> ${fmt(minus[i])}`,
        ((x(edges[i]) - 0) / W) * r.width,
        (p.y / H) * r.height,
      );
    };
    bindHover(hit, show, () => tip.hide());
  }

  // ROOT's statistics box, top right inside the frame. It doubles as the legend.
  function statBox(parent, p, m) {
    const both = p.map((v, i) => v + m[i]);
    const s = histStats(both, edges);
    const rows = [
      ["Entries", fmt(s.entries)],
      ["Mean", s.entries ? fmt(s.mean, 1) : "\u2013"],
      ["Std Dev", s.entries ? fmt(s.std, 1) : "\u2013"],
      ["B\u207a", fmt(p.reduce((a, b) => a + b, 0)), COLORS.plus],
      ["B\u207b", fmt(m.reduce((a, b) => a + b, 0)), COLORS.minus],
    ];
    const w = compact ? 150 : 196;
    const lh = compact ? 18 : 21;
    const bx = BOX.x + BOX.w - w;
    const by = BOX.y;
    const g = el("g", { class: compact ? "statbox compact" : "statbox" }, parent);
    el("rect", { x: bx, y: by, width: w, height: lh * (rows.length + 1) + 8 }, g);
    const title = el("text", { x: bx + w / 2, y: by + lh, "text-anchor": "middle", class: "stat-title" }, g);
    title.textContent = "h_mass";
    el("line", { x1: bx, x2: bx + w, y1: by + lh + 7, y2: by + lh + 7 }, g);
    rows.forEach(([k, v, color], i) => {
      const yy = by + lh * (i + 2) + 2;
      if (color) el("line", { x1: bx + 10, x2: bx + 30, y1: yy - 5, y2: yy - 5, style: `stroke:${color}`, class: "swatch" }, g);
      const kt = el("text", { x: bx + (color ? 38 : 10), y: yy }, g);
      kt.textContent = k;
      const vt = el("text", { x: bx + w - 10, y: yy, "text-anchor": "end" }, g);
      vt.textContent = v;
    });
  }

  for (const name of ["minK", "maxPi"]) inputs[name].addEventListener("input", fill);
  for (const name of ["muonVeto", "log"]) inputs[name].addEventListener("change", fill);
  for (const r of inputs.polarity) r.addEventListener("change", fill);
  root.querySelector("[data-reset]").addEventListener("click", () => {
    inputs.minK.value = NOMINAL.minK;
    inputs.maxPi.value = NOMINAL.maxPi;
    inputs.muonVeto.checked = NOMINAL.muonVeto;
    for (const r of inputs.polarity) r.checked = r.value === NOMINAL.polarity;
    fill();
  });
  fill();
  onWidthChange(plotNode, draw);
}
