// Figure 6: the Dalitz plot of the selected candidates under the B peak. Each point is
// one candidate; its position is fixed by how the three kaons share the B's energy.

import { forEachSelected } from "./data.js";
import { dalitzBoundary } from "./model.js";
import { el, fmt, frame, linear, onWidthChange, svgPoint, ticks, tooltip, widthOf } from "./plot.js";

let W = 760;
let H = 620;
let BOX = { x: 78, y: 14, w: 660, h: 540 };
const X_MAX = 15;
const Y_MAX = 24;
const COLORS = { 1: "rgba(37, 125, 224, 0.42)", "-1": "rgba(232, 102, 31, 0.42)" };
const CELL = 1.5; // GeV^2
const MIN_PER_CELL = 40;

export function initDalitz(root, site, c) {
  const svg = root.querySelector("svg");
  const canvas = root.querySelector("canvas");
  const plot = root.querySelector(".plot");
  const tip = tooltip(plot);
  const radios = root.querySelectorAll("[name=dalitzView]");
  const note = root.querySelector("[data-out=dalitz]");
  let x;
  let y;
  function layout() {
    W = widthOf(plot, 300, 760);
    H = Math.round(W * 0.82);
    const left = W < 520 ? 60 : 78;
    BOX = { x: left, y: 14, w: W - left - 22, h: H - 80 };
    x = linear([0, X_MAX], [BOX.x, BOX.x + BOX.w]);
    y = linear([0, Y_MAX], [BOX.y + BOX.h, BOX.y]);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  }

  // Selected candidates in the peak window, in GeV^2.
  const [lo] = site.encoding.window_mev;
  const peak = site.peak_window_mev.map((m) => Math.floor((m - lo) / c.massStep));
  const points = [];
  forEachSelected(c, { minK: 0.5, maxPi: 0.5, muonVeto: true, polarity: "both" }, (i) => {
    if (c.mass[i] < peak[0] || c.mass[i] >= peak[1]) return;
    points.push([c.m2Low[i] / c.m2Scale, c.m2High[i] / c.m2Scale, c.flags[i] & 1 ? 1 : -1]);
  });

  const mB = site.pdg["B+"].mass / 1000;
  const mK = site.pdg["K+"].mass / 1000;
  const boundary = dalitzBoundary(mB, mK);
  const m2 = (name) => (site.pdg[name].mass / 1000) ** 2;
  // Bands checked in the data (see the study notes): the phi and the D0 appear only as
  // the lower pair mass, the chi_c0 as either.
  const lines = [
    [m2("phi(1020)"), "\u03c6(1020)", "x", "start"],
    [m2("D0"), "D\u2070", "x", "start"],
    [m2("chi_c0"), "\u03c7c0", "x", "end"],
    [m2("chi_c0"), "\u03c7c0", "y", "end"],
  ];

  const view = () => [...radios].find((r) => r.checked).value;

  function drawPoints() {
    const dpr = window.devicePixelRatio || 1;
    const w = plot.clientWidth;
    const h = (w * H) / W;
    canvas.style.height = `${h}px`;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform((dpr * w) / W, 0, 0, (dpr * w) / W, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const v = view();
    if (v === "asym") return;
    const size = 1.9;
    for (const [a, b, q] of points) {
      if ((v === "plus" && q < 0) || (v === "minus" && q > 0)) continue;
      ctx.fillStyle = COLORS[q];
      ctx.fillRect(x(a) - size / 2, y(b) - size / 2, size, size);
    }
  }

  function cells() {
    const nx = Math.ceil(X_MAX / CELL);
    const ny = Math.ceil(Y_MAX / CELL);
    const grid = Array.from({ length: nx * ny }, () => [0, 0]);
    for (const [a, b, q] of points) {
      const i = Math.floor(a / CELL);
      const j = Math.floor(b / CELL);
      if (i < nx && j < ny) grid[j * nx + i][q > 0 ? 0 : 1] += 1;
    }
    const out = [];
    grid.forEach(([np, nm], k) => {
      if (np + nm < MIN_PER_CELL) return;
      const a = (nm - np) / (np + nm);
      out.push({ i: k % nx, j: Math.floor(k / nx), np, nm, a, err: Math.sqrt((1 - a * a) / (np + nm)) });
    });
    return out;
  }

  function diverging(a) {
    // Grey at zero, blue for more B+ (a < 0), orange for more B- (a > 0); saturates at 0.4.
    const t = Math.min(Math.abs(a) / 0.4, 1);
    const end = a < 0 ? [37, 125, 224] : [232, 102, 31];
    const mid = [214, 219, 225];
    const rgb = mid.map((m, k) => Math.round(m + (end[k] - m) * t));
    return `rgb(${rgb.join(",")})`;
  }

  function drawOverlay() {
    svg.replaceChildren();
    const v = view();
    let cellList = [];
    if (v === "asym") {
      cellList = cells();
      const g = el("g", { class: "cells" }, svg);
      for (const cell of cellList) {
        el(
          "rect",
          {
            x: x(cell.i * CELL) + 1,
            y: y((cell.j + 1) * CELL) + 1,
            width: x(CELL) - x(0) - 2,
            height: y(0) - y(CELL) - 2,
            fill: diverging(cell.a),
          },
          g,
        );
      }
    }
    const d = boundary
      .filter(([a, b]) => b >= a - 1e-9)
      .map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(2)},${y(b).toFixed(2)}`)
      .join("");
    el("path", { d, class: "boundary" }, svg);
    const narrow = W < 520;
    lines.forEach(([value, label, axis, anchor], k) => {
      if (axis === "x") {
        el("line", { x1: x(value), x2: x(value), y1: BOX.y, y2: BOX.y + BOX.h, class: "resonance" }, svg);
        const t = el(
          "text",
          // On a phone the phi and D0 lines are close: put their labels on two rows.
          { x: x(value) + (anchor === "start" ? 5 : -5), y: BOX.y + 18 + (narrow && k === 1 ? 18 : 0), "text-anchor": anchor, class: "direct-label" },
          svg,
        );
        t.textContent = label;
      } else {
        el("line", { x1: BOX.x, x2: BOX.x + BOX.w, y1: y(value), y2: y(value), class: "resonance" }, svg);
        const t = el("text", { x: BOX.x + BOX.w - 8, y: y(value) - 6, "text-anchor": "end", class: "direct-label" }, svg);
        t.textContent = label;
      }
    });
    frame(svg, BOX, {
      x,
      y,
      xTicks: ticks(0, X_MAX, 5),
      yTicks: ticks(0, Y_MAX, 6),
      xTitle:
        "<tspan font-style='italic'>m</tspan><tspan baseline-shift='super' font-size='70%'>2</tspan>(K<tspan baseline-shift='super' font-size='70%'>+</tspan>K<tspan baseline-shift='super' font-size='70%'>\u2212</tspan>), lower of the two [GeV<tspan baseline-shift='super' font-size='70%'>2</tspan>]",
      yTitle:
        "<tspan font-style='italic'>m</tspan><tspan baseline-shift='super' font-size='70%'>2</tspan>(K<tspan baseline-shift='super' font-size='70%'>+</tspan>K<tspan baseline-shift='super' font-size='70%'>\u2212</tspan>), higher [GeV<tspan baseline-shift='super' font-size='70%'>2</tspan>]",
      yTitleOffset: BOX.x - 22,
    });

    const nPlus = points.filter((p) => p[2] > 0).length;
    if (v === "asym") {
      note.innerHTML = `Cells of ${CELL} \u00d7 ${CELL} GeV\u00b2 with at least ${MIN_PER_CELL} candidates. Colour: A<sub>raw</sub> in the cell, from blue (more B<sup>+</sup>) through grey to orange (more B<sup>\u2212</sup>), full colour at \u00b140%.`;
      const hit = el("rect", { x: BOX.x, y: BOX.y, width: BOX.w, height: BOX.h, class: "hit" }, svg);
      hit.addEventListener("pointermove", (ev) => {
        const pt = svgPoint(svg, ev);
        const i = Math.floor(x.invert(pt.x) / CELL);
        const j = Math.floor(y.invert(pt.y) / CELL);
        const cell = cellList.find((cc) => cc.i === i && cc.j === j);
        if (!cell) return tip.hide();
        const r = svg.getBoundingClientRect();
        tip.show(
          `<b>${fmt(i * CELL, 1)}\u2013${fmt((i + 1) * CELL, 1)} \u00d7 ${fmt(j * CELL, 1)}\u2013${fmt((j + 1) * CELL, 1)} GeV\u00b2</b><br>` +
            `B<sup>+</sup> ${fmt(cell.np)}, B<sup>\u2212</sup> ${fmt(cell.nm)}<br>A<sub>raw</sub> ${fmt(cell.a * 100, 0)} \u00b1 ${fmt(cell.err * 100, 0)}%`,
          (pt.x / W) * r.width,
          (pt.y / H) * r.height,
        );
      });
      hit.addEventListener("pointerleave", () => tip.hide());
    } else {
      tip.hide();
      const shown = v === "plus" ? nPlus : v === "minus" ? points.length - nPlus : points.length;
      note.textContent = `${fmt(shown)} candidates.`;
    }
  }

  function draw() {
    layout();
    drawOverlay();
    drawPoints();
  }

  for (const r of radios) r.addEventListener("change", draw);
  onWidthChange(plot, draw);
  draw();
}
