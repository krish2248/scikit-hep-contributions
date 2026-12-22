// The page's JavaScript agrees with the Python analysis. Run with: node --test tests/js/
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { decode, forEachSelected } from "../../docs/assets/js/data.js";
import { chi2, dalitzBoundary, erf, invariantMass } from "../../docs/assets/js/model.js";

const root = new URL("../../docs/data/", import.meta.url);
const site = JSON.parse(readFileSync(new URL("site.json", root), "utf8"));
const best = Object.fromEntries(Object.entries(site.fit.parameters).map(([k, v]) => [k, v.value]));

test("erf matches reference values", () => {
  const cases = [
    [0.5, 0.5204998778130465],
    [1, 0.8427007929497149],
    [2, 0.9953222650189527],
    [-1.5, -0.9661051464753108],
    [4, 0.9999999845827421],
  ];
  for (const [x, want] of cases) assert.ok(Math.abs(erf(x) - want) < 1e-14, `erf(${x})`);
});

test("chi2 at the fitted parameters is iminuit's minimum", () => {
  const value = chi2(site.fit, best);
  assert.ok(Math.abs(value - site.fit.fval) < 1e-6 * site.fit.fval, `${value} vs ${site.fit.fval}`);
});

test("moving a parameter away from the minimum raises chi2", () => {
  for (const [name, step] of [["mu", 1], ["sigma", 1], ["a_raw", 0.02], ["n_sig", 300]]) {
    assert.ok(chi2(site.fit, { ...best, [name]: best[name] + step }) > site.fit.fval, name);
    assert.ok(chi2(site.fit, { ...best, [name]: best[name] - step }) > site.fit.fval, name);
  }
});

test("the page's selection keeps exactly the analysis candidates", () => {
  const buffer = readFileSync(new URL("candidates.bin", root));
  const ab = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  const c = decode(ab, site.encoding);
  let n = 0;
  forEachSelected(c, { minK: 0.5, maxPi: 0.5, muonVeto: true, polarity: "both" }, () => n++);
  assert.equal(n, site.n_nominal_window);
  let up = 0;
  let down = 0;
  forEachSelected(c, { minK: 0.5, maxPi: 0.5, muonVeto: true, polarity: "up" }, () => up++);
  forEachSelected(c, { minK: 0.5, maxPi: 0.5, muonVeto: true, polarity: "down" }, () => down++);
  assert.equal(up + down, n);
});

test("hero candidates have their mass under the peak", () => {
  const [lo, hi] = site.peak_window_mev;
  for (const h of site.hero) {
    const m = invariantMass(h.tracks, site.kaon_mass_used_mev);
    assert.ok(m > lo && m < hi, `${m}`);
  }
});

test("the Dalitz boundary is closed and starts at threshold", () => {
  const mB = site.pdg["B+"].mass / 1000;
  const mK = site.pdg["K+"].mass / 1000;
  const b = dalitzBoundary(mB, mK);
  const [s0, t0] = b[0];
  assert.ok(Math.abs(s0 - 4 * mK * mK) < 1e-12);
  const [s1, t1] = b[b.length - 1];
  assert.ok(Math.abs(s1 - s0) < 1e-12 && Math.abs(t1 - t0) < 1e-9);
  // Every boundary point obeys s12 + s23 <= M^2 + 3 m^2 - 4 m^2 (the third pair's minimum).
  for (const [s, t] of b) assert.ok(s + t <= mB * mB - mK * mK + 1e-9);
});
