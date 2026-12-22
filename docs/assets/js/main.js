// Loads the data written by `python -m skhep_examples.site`, fills the numbers into the
// text and starts each figure. site.json is small and arrives first; the candidates
// (about 2 MB) follow for the two figures that need them.

import { decode } from "./data.js";
import { initDalitz } from "./dalitz.js";
import { initExplorer } from "./explorer.js";
import { initFit, initVariations } from "./fitview.js";
import { initHero } from "./hero.js";
import { fmt } from "./plot.js";
import { initPulls } from "./pulls.js";

const HBAR_C = 197.3269804; // MeV fm

function get(obj, path) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function derived(site) {
  const widthB = HBAR_C / (site.pdg["B+"].ctau_mm * 1e12); // MeV
  const exp = Math.floor(Math.log10(widthB));
  const sup = (n) => String(n).replace("-", "\u207b").replace(/\d/g, (d) => "\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079"[d]);
  return {
    width_b: `${fmt(widthB / 10 ** exp, 1)} \u00d7 10${sup(exp)}`,
    d0_m2: (site.pdg.D0.mass / 1000) ** 2,
    chic0_m2: (site.pdg.chi_c0.mass / 1000) ** 2,
    wide_width: site.fit.parameters.sigma.value * site.fit.parameters.width_ratio.value,
    n_fit_range: site.fit.counts_plus.reduce((a, b) => a + b, 0) + site.fit.counts_minus.reduce((a, b) => a + b, 0),
    shared_slope_dchi2: site.variations["Same background slope for both charges"].fval - site.fit.fval,
  };
}

function fillValues(site) {
  let extra = {};
  try {
    extra = derived(site);
  } catch (error) {
    console.error(error);
  }
  const values = { ...site, derived: extra };
  for (const node of document.querySelectorAll("[data-value]")) {
    const v = get(values, node.dataset.value);
    if (v === undefined) {
      console.warn(`No value for ${node.dataset.value}`);
      continue;
    }
    if (typeof v === "number") {
      const scale = node.dataset.scale ? +node.dataset.scale : 1;
      node.textContent = fmt(v * scale, node.dataset.digits ? +node.dataset.digits : 0);
    } else {
      node.textContent = v;
    }
  }
}

function fail(selector, error) {
  for (const node of document.querySelectorAll(selector)) {
    const p = document.createElement("p");
    p.className = "error";
    p.textContent = `This figure needs data that didn't load (${error.message}). Reload the page to try again.`;
    node.prepend(p);
  }
  console.error(error);
}

async function fetchOk(url, kind) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return kind === "json" ? r.json() : r.arrayBuffer();
}

function run(name, fn) {
  try {
    fn();
  } catch (error) {
    fail(name, error);
  }
}

async function contributions() {
  const box = document.querySelector("[data-contributions]");
  if (!box) return;
  try {
    const items = await fetchOk("data/contributions.json", "json");
    if (!items.length) return;
    const list = document.createElement("ul");
    list.className = "contributions";
    for (const item of items) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = item.url;
      a.textContent = item.number ? `${item.repository} #${item.number}` : item.repository;
      li.append(a, `: ${item.title}. ${item.status}, ${item.date}.`);
      list.append(li);
    }
    box.replaceChildren(list);
  } catch (error) {
    console.error(error);
  }
}

async function main() {
  const binPromise = fetchOk("data/candidates.bin", "bin");
  binPromise.catch(() => {}); // handled where it is awaited; this only marks it as observed
  let site;
  try {
    site = await fetchOk("data/site.json", "json");
  } catch (error) {
    fail("figure", error);
    return;
  }
  run("body", () => fillValues(site));
  run("#figure-1", () => initHero(document.querySelector("#figure-1"), site));
  run("[data-fit]", () => initFit(document.querySelector("[data-fit]"), site));
  run("#figure-4", () => initVariations(document.querySelector("#figure-4"), site));
  run("[data-pulls]", () => initPulls(document.querySelector("[data-pulls]"), site));
  contributions();
  let candidates;
  try {
    candidates = decode(await binPromise, site.encoding);
  } catch (error) {
    fail("[data-explorer], [data-dalitz]", error);
    return;
  }
  run("[data-explorer]", () => initExplorer(document.querySelector("[data-explorer]"), site, candidates));
  run("[data-dalitz]", () => initDalitz(document.querySelector("[data-dalitz]"), site, candidates));
}

main();
