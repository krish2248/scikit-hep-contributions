// Loads docs/data and decodes candidates.bin (the format is written by
// src/skhep_examples/site.py: encode).

export async function loadSite(base = "data/") {
  const [site, bin] = await Promise.all([
    fetch(base + "site.json").then((r) => {
      if (!r.ok) throw new Error(`site.json: HTTP ${r.status}`);
      return r.json();
    }),
    fetch(base + "candidates.bin").then((r) => {
      if (!r.ok) throw new Error(`candidates.bin: HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
  ]);
  return { site, candidates: decode(bin, site.encoding) };
}

// Columns: uint16 mass, uint16 m2_low, uint16 m2_high, uint8 k_code, uint8 pi_code,
// uint8 flags (1: B+, 2: magnet up, 4: a muon-tagged track). Little-endian, which is
// what every browser's typed arrays use.
export function decode(buffer, enc) {
  const n = enc.n;
  if (buffer.byteLength !== 9 * n) {
    throw new Error(`candidates.bin has ${buffer.byteLength} bytes, expected ${9 * n}`);
  }
  return {
    n,
    mass: new Uint16Array(buffer, 0, n),
    m2Low: new Uint16Array(buffer, 2 * n, n),
    m2High: new Uint16Array(buffer, 4 * n, n),
    kCode: new Uint8Array(buffer, 6 * n, n),
    piCode: new Uint8Array(buffer, 7 * n, n),
    flags: new Uint8Array(buffer, 8 * n, n),
    massStep: enc.mass_step_mev,
    massLow: enc.window_mev[0],
    m2Scale: 65535 / enc.m2_max_gev2,
    probScale: enc.prob_scale,
  };
}

// The selection: every track has ProbK > minK and ProbPi < maxPi, and (optionally) no
// track is tagged as a muon. polarity is "both", "up" or "down". Calls fn(i) for each
// candidate that passes. The integer codes make the comparisons exact (see site.py).
export function forEachSelected(c, cuts, fn) {
  const kMin = Math.round(cuts.minK * c.probScale);
  const piMax = Math.round(cuts.maxPi * c.probScale);
  const veto = cuts.muonVeto ? 4 : 0;
  const polMask = cuts.polarity === "both" ? 0 : 2;
  const polWant = cuts.polarity === "up" ? 2 : 0;
  const { kCode, piCode, flags, n } = c;
  for (let i = 0; i < n; i++) {
    const f = flags[i];
    if (kCode[i] >= kMin && piCode[i] <= piMax && (f & veto) === 0 && (f & polMask) === polWant) {
      fn(i);
    }
  }
}

export function massOf(c, i) {
  return c.massLow + c.mass[i] * c.massStep;
}

export function chargeOf(c, i) {
  return c.flags[i] & 1 ? 1 : -1;
}
