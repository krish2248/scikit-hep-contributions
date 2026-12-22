// The fit model of src/skhep_examples/fit.py, in JavaScript, so the page can redraw the
// fit and recompute its chi2 while you move the parameters. Pure functions, no DOM:
// tests/js/model.test.mjs checks them against the values iminuit found.

const SQRT2 = Math.SQRT2;
const TWO_OVER_SQRT_PI = 2 / Math.sqrt(Math.PI);

// erf(x) = 2/sqrt(pi) exp(-x^2) sum_n (2x^2)^n x / (2n+1)!!. Every term is positive, so
// there is no cancellation and the result is good to about 1e-15. Beyond |x| = 6,
// 1 - erf is below 2e-17 and the answer is +-1.
export function erf(x) {
  if (x === 0) return 0;
  const ax = Math.abs(x);
  if (ax >= 6) return Math.sign(x);
  const x2 = ax * ax;
  let term = ax;
  let sum = ax;
  for (let n = 1; n < 500; n++) {
    term *= (2 * x2) / (2 * n + 1);
    sum += term;
    if (term < 1e-17 * sum) break;
  }
  return Math.sign(x) * TWO_OVER_SQRT_PI * Math.exp(-x2) * sum;
}

export function normalCdf(x, mu, sigma) {
  return 0.5 * (1 + erf((x - mu) / (sigma * SQRT2)));
}

export function signalCdf(x, p) {
  const core = normalCdf(x, p.mu, p.sigma);
  const wide = normalCdf(x, p.mu, p.sigma * p.width_ratio);
  return p.f_core * core + (1 - p.f_core) * wide;
}

export function backgroundCdf(x, slope, low, high) {
  if (Math.abs(slope) < 1e-6) return (x - low) / (high - low);
  return Math.expm1((-slope * (x - low)) / 1000) / Math.expm1((-slope * (high - low)) / 1000);
}

// Signal yields from the total and the raw asymmetry, as in fit.py.
export function signalYield(p, charge) {
  return (p.n_sig * (1 - charge * p.a_raw)) / 2;
}

// Expected candidates between low and x for one charge, split into its two parts.
export function integral(x, p, charge, low, high) {
  const sLow = signalCdf(low, p);
  const sHigh = signalCdf(high, p);
  const signal = (signalCdf(x, p) - sLow) / (sHigh - sLow);
  const nBkg = charge > 0 ? p.n_bkg_plus : p.n_bkg_minus;
  const slope = charge > 0 ? p.slope_plus : p.slope_minus;
  return {
    signal: signalYield(p, charge) * signal,
    background: nBkg * backgroundCdf(x, slope, low, high),
  };
}

// Expected counts per bin: {signal: [...], background: [...], total: [...]}.
export function expected(edges, p, charge) {
  const low = edges[0];
  const high = edges[edges.length - 1];
  const at = edges.map((x) => integral(x, p, charge, low, high));
  const out = { signal: [], background: [], total: [] };
  for (let i = 0; i + 1 < at.length; i++) {
    const s = at[i + 1].signal - at[i].signal;
    const b = at[i + 1].background - at[i].background;
    out.signal.push(s);
    out.background.push(b);
    out.total.push(s + b);
  }
  return out;
}

// iminuit's ExtendedBinnedNLL: the Poisson deviance 2 sum(mu - n + n ln(n / mu)).
export function deviance(counts, mu) {
  let sum = 0;
  for (let i = 0; i < counts.length; i++) {
    const n = counts[i];
    const m = mu[i];
    sum += m - n + (n > 0 ? n * Math.log(n / m) : 0);
  }
  return 2 * sum;
}

export function chi2(fit, p) {
  return (
    deviance(fit.counts_plus, expected(fit.edges, p, 1).total) +
    deviance(fit.counts_minus, expected(fit.edges, p, -1).total)
  );
}

// Boundary of the Dalitz plot of a decay to three particles of equal mass m (GeV),
// in m^2 of the two opposite-charge pairs (GeV^2): returns points of a closed curve.
export function dalitzBoundary(M, m, steps = 400) {
  const sMin = (2 * m) ** 2;
  const sMax = (M - m) ** 2;
  const upper = [];
  const lower = [];
  for (let i = 0; i <= steps; i++) {
    // Denser near the ends, where the curve turns fast.
    const t = 0.5 - 0.5 * Math.cos((Math.PI * i) / steps);
    const s12 = sMin + t * (sMax - sMin);
    const m12 = Math.sqrt(s12);
    const e2 = m12 / 2;
    const e3 = (M * M - s12 - m * m) / (2 * m12);
    const a = Math.sqrt(Math.max(e2 * e2 - m * m, 0));
    const b = Math.sqrt(Math.max(e3 * e3 - m * m, 0));
    upper.push([s12, (e2 + e3) ** 2 - (a - b) ** 2]);
    lower.push([s12, (e2 + e3) ** 2 - (a + b) ** 2]);
  }
  return upper.concat(lower.reverse());
}

// Invariant mass (MeV) of tracks [px, py, pz, charge] under one mass hypothesis.
export function invariantMass(tracks, mass) {
  let e = 0;
  let px = 0;
  let py = 0;
  let pz = 0;
  for (const [x, y, z] of tracks) {
    e += Math.sqrt(x * x + y * y + z * z + mass * mass);
    px += x;
    py += y;
    pz += z;
  }
  return Math.sqrt(e * e - (px * px + py * py + pz * pz));
}

// Mean and standard deviation of a histogram (bin centres), as ROOT's stat box shows.
export function histStats(counts, edges) {
  let n = 0;
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < counts.length; i++) {
    const c = (edges[i] + edges[i + 1]) / 2;
    n += counts[i];
    s1 += counts[i] * c;
    s2 += counts[i] * c * c;
  }
  const mean = n ? s1 / n : NaN;
  return { entries: n, mean, std: n ? Math.sqrt(Math.max(s2 / n - mean * mean, 0)) : NaN };
}
