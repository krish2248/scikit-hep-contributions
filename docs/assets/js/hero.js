// The opening figure: one real candidate, its three tracks drawn from the measured
// momenta, and the arithmetic that turns them into a B mass.

import { invariantMass } from "./model.js";
import { fmt, reducedMotion } from "./plot.js";

const COLORS = { 1: "#4f9bf0", "-1": "#f47230" };
const Z_MAX = 20; // metres shown
const MAGNET = [3, 8]; // metres, approximate
const KICK = 1200; // MeV: transverse momentum a track picks up in the magnet, roughly
const STRETCH = 3; // the sideways direction is drawn three times larger

export function initHero(root, site) {
  const canvas = root.querySelector("canvas");
  const table = root.querySelector("[data-arith]");
  const meta = root.querySelector("[data-candidate]");
  const next = root.querySelector("[data-next]");
  const hypo = root.querySelectorAll("input[name=hypothesis]");
  const masses = { kaon: site.pdg["K+"].mass, pion: site.pdg["pi+"].mass };
  const order = shuffle(site.hero.map((_, i) => i));
  let index = 0;
  let progress = 1;
  let raf = 0;

  function candidate() {
    return site.hero[order[index % order.length]];
  }

  function bCharge(c) {
    return Math.sign(c.tracks.reduce((s, t) => s + t[3], 0));
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const left = Math.min(56, w * 0.06);
    const scale = (w - left - 24) / Z_MAX; // pixels per metre, same on both axes
    const zx = (z) => left + z * scale;
    const xy = (x) => h / 2 - x * scale * STRETCH;

    // Magnet region and beam line.
    ctx.fillStyle = "rgba(159, 176, 198, 0.10)";
    ctx.fillRect(zx(MAGNET[0]), 0, (MAGNET[1] - MAGNET[0]) * scale, h);
    ctx.fillStyle = "#9fb0c6";
    ctx.font = "13px 'Helvetica Neue', Helvetica, Arial, sans-serif";
    ctx.fillText("magnet", zx(MAGNET[0]) + 8, 20);
    ctx.strokeStyle = "rgba(159, 176, 198, 0.45)";
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(0, xy(0));
    ctx.lineTo(w, xy(0));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillText("beam", 8, xy(0) - 8);

    // Scale bar: one metre.
    ctx.strokeStyle = "#9fb0c6";
    ctx.beginPath();
    ctx.moveTo(w - 24 - scale, h - 18);
    ctx.lineTo(w - 24, h - 18);
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText("1 m", w - 24, h - 26);
    ctx.textAlign = "left";

    const c = candidate();
    const color = COLORS[bCharge(c)];
    const polarity = c.file === "up" ? 1 : -1;
    const zEnd = Z_MAX * progress;
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    for (const [px, py, pz, q] of c.tracks) {
      const p = Math.hypot(px, py, pz);
      let x = 0;
      let slope = px / pz;
      const kickPerMetre = (polarity * q * KICK) / p / (MAGNET[1] - MAGNET[0]);
      ctx.beginPath();
      ctx.moveTo(zx(0), xy(0));
      const dz = 0.05;
      let z = 0;
      for (; z < zEnd; z += dz) {
        if (z >= MAGNET[0] && z < MAGNET[1]) slope += kickPerMetre * dz;
        x += slope * dz;
        ctx.lineTo(zx(z + dz), xy(x));
      }
      ctx.stroke();
      if (progress === 1) {
        const label = `${q > 0 ? "K\u207a" : "K\u207b"}  ${fmt(p / 1000, 1)} GeV`;
        ctx.fillStyle = "#e6edf5";
        const ly = Math.min(Math.max(xy(x) + 4, 14), h - 8);
        const lx = Math.min(zx(z) + 6, w - ctx.measureText(label).width - 4);
        ctx.fillText(label, lx, ly);
      }
    }
    ctx.fillStyle = "#e6edf5";
    ctx.beginPath();
    ctx.arc(zx(0), xy(0), 3.5, 0, 2 * Math.PI);
    ctx.fill();
  }

  function animate() {
    cancelAnimationFrame(raf);
    if (reducedMotion()) {
      progress = 1;
      draw();
      return;
    }
    const start = performance.now();
    const step = (now) => {
      const t = Math.min((now - start) / 1100, 1);
      progress = 1 - (1 - t) ** 3;
      draw();
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  function arithmetic() {
    const c = candidate();
    const which = [...hypo].find((r) => r.checked)?.value || "kaon";
    const m = masses[which];
    const symbol = which === "kaon" ? "K" : "\u03c0";
    let e = 0;
    const sum = [0, 0, 0];
    const rows = c.tracks.map(([px, py, pz, q]) => {
      const p = Math.hypot(px, py, pz);
      const en = Math.sqrt(p * p + m * m);
      e += en;
      sum[0] += px;
      sum[1] += py;
      sum[2] += pz;
      return `<tr><th scope="row">${symbol}<sup>${q > 0 ? "+" : "\u2212"}</sup></th><td>${fmt(p, 1)}</td><td>${fmt(en, 1)}</td></tr>`;
    });
    const pTot = Math.hypot(...sum);
    const mass = invariantMass(c.tracks, m);
    table.innerHTML = `
      <thead><tr><th scope="col">Track</th><th scope="col">|<i>p</i>| (MeV)</th><th scope="col"><i>E</i> = &radic;(<i>p</i>&sup2; + <i>m</i>&sup2;)</th></tr></thead>
      <tbody>${rows.join("")}</tbody>
      <tfoot>
        <tr><th scope="row">Sum</th><td>|&Sigma;<b><i>p</i></b>| = ${fmt(pTot, 1)}</td><td>&Sigma;<i>E</i> = ${fmt(e, 1)}</td></tr>
      </tfoot>`;
    root.querySelector("[data-mass]").textContent = `${fmt(mass, 1)} MeV`;
    root.querySelector("[data-mass-note]").textContent =
      which === "kaon"
        ? `\u221a((\u03a3E)\u00b2 \u2212 |\u03a3p|\u00b2). The two sums differ by only ${fmt((1 - pTot / e) * 100, 2)}%, and the B mass lives in that difference.`
        : `With the pion mass the same tracks give ${fmt(mass, 1)} MeV, nowhere near the B. The mass hypothesis matters.`;
    meta.textContent = `Magnet-${c.file} file, entry ${fmt(c.entry)}. B${bCharge(c) > 0 ? "\u207a" : "\u207b"} candidate.`;
  }

  next.addEventListener("click", () => {
    index += 1;
    arithmetic();
    animate();
  });
  for (const r of hypo) r.addEventListener("change", arithmetic);
  new ResizeObserver(() => draw()).observe(canvas);
  arithmetic();
  animate();
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
