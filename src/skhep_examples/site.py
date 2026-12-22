"""Data for the interactive web page in docs/.

The page lets a reader move the particle-identification cuts, so it needs every
candidate in the mass window with its loosest track identification, not only the
selected ones. This module streams both files once, keeps the candidates between
5000 and 5800 MeV with a few derived quantities, and packs them into a small
binary file that the browser decodes (see docs/assets/js/data.js).
"""

import json
from pathlib import Path

import awkward as ak
import numpy as np
import uproot

from skhep_examples import fit, io
from skhep_examples.physics import (
    KAON_MASS,
    MAX_PROB_PI,
    MIN_PROB_K,
    TRACKS,
    b_candidate_p4,
    b_charge,
    kaon_selection,
    track_p4,
)

WINDOW = (5000.0, 5800.0)  # MeV, the range of the histograms
WINDOW_CACHE = io.REPO / "data" / "cache" / "window.parquet"
DOCS_DATA = io.REPO / "docs" / "data"

# Binary encoding. Masses are stored in steps of 0.0125 MeV, so a 4 MeV bin is exactly
# 320 steps and the page bins candidates exactly as hist does. Probabilities become
# integer codes on a grid of 0.005 (threshold t <-> T = 200 t), chosen so that
#     ProbK > t   <=>   k_code >= T      with k_code  = ceil(200 ProbK) - 1
#     ProbPi < t  <=>   pi_code <= T     with pi_code = floor(200 ProbPi) + 1
# hold exactly for every threshold on the grid, the nominal 0.5 included.
MASS_STEP = 0.0125  # MeV
PROB_SCALE = 200
M2_MAX = 30.0  # GeV^2, above the largest m^2(KK) possible in the window
M2_SCALE = 65535 / M2_MAX

# The loosest cuts the page offers; looser ones would make the file too large.
LOOSE_MIN_PROB_K = 0.1
LOOSE_MAX_PROB_PI = 0.9


def pair_masses_squared(events):
    """m^2 of the two opposite-charge kaon pairs, (low, high), in GeV^2.

    In B+ -> K+ K+ K- the K- pairs with each K+, and the same with charges flipped
    for B-. These two invariant masses are the axes of the Dalitz plot; sorting them
    folds the plot, because the two same-charge kaons can't be told apart.
    """
    tracks = {track: track_p4(events, track) for track in TRACKS}
    charges = {track: ak.to_numpy(events[f"{track}_Charge"]) for track in TRACKS}
    total = sum(charges.values())
    low = np.full(len(events), np.nan)
    high = np.full(len(events), np.nan)
    for odd in TRACKS:
        others = [track for track in TRACKS if track != odd]
        is_odd = charges[odd] == -total
        m2 = [ak.to_numpy((tracks[odd] + tracks[o]).mass) ** 2 / 1e6 for o in others]
        low = np.where(is_odd, np.minimum(*m2), low)
        high = np.where(is_odd, np.maximum(*m2), high)
    return low, high


def window_quantities(events, polarity):
    """Per-candidate quantities the page needs, for candidates in the mass window."""
    p4 = b_candidate_p4(events)
    mass = ak.to_numpy(p4.mass)
    keep = (mass > WINDOW[0]) & (mass < WINDOW[1])
    events, p4, mass = events[keep], p4[keep], mass[keep]
    prob_k = np.stack([ak.to_numpy(events[f"{t}_ProbK"]) for t in TRACKS])
    prob_pi = np.stack([ak.to_numpy(events[f"{t}_ProbPi"]) for t in TRACKS])
    muon = np.stack([ak.to_numpy(events[f"{t}_isMuon"]) for t in TRACKS])
    p_tracks = np.stack([ak.to_numpy(track_p4(events, t).p) for t in TRACKS])
    m2_low, m2_high = pair_masses_squared(events)
    return {
        "mass": mass,
        "charge": ak.to_numpy(b_charge(events)).astype(np.int8),
        "polarity": np.full(len(mass), polarity == "up"),
        "min_prob_k": prob_k.min(axis=0).astype(np.float32),
        "max_prob_pi": prob_pi.max(axis=0).astype(np.float32),
        "any_muon": muon.max(axis=0) > 0,
        "nominal": ak.to_numpy(kaon_selection(events)),
        "m2_low": m2_low,
        "m2_high": m2_high,
        "p_b": ak.to_numpy(p4.p).astype(np.float32),
        "p_kaon_mean": p_tracks.mean(axis=0).astype(np.float32),
    }


def load_window(cache=WINDOW_CACHE, progress=print):
    """All candidates in the mass window from both files. Streams the files once."""
    cache = Path(cache)
    if not cache.exists():
        parts = []
        for polarity, url in io.REMOTE_FILES.items():
            n_read = 0
            for chunk in uproot.iterate(
                {url: io.TREE}, io.BRANCHES, step_size=500_000, library="ak"
            ):
                n_read += len(chunk)
                parts.append(ak.zip(window_quantities(chunk, polarity)))
                progress(f"magnet {polarity}: {n_read:,} candidates read")
        cache.parent.mkdir(parents=True, exist_ok=True)
        ak.to_parquet(ak.concatenate(parts), cache)
    return ak.from_parquet(cache)


def loose(window):
    """Candidates inside the loosest cuts the page offers."""
    return window[(window.min_prob_k > LOOSE_MIN_PROB_K) & (window.max_prob_pi < LOOSE_MAX_PROB_PI)]


def encode(candidates):
    """Pack candidates into bytes: six columns, one after the other.

    uint16 mass, uint16 m2_low, uint16 m2_high, uint8 k_code, uint8 pi_code,
    uint8 flags (1: B+, 2: magnet up, 4: a track is tagged as a muon), little-endian.
    """
    mass = np.floor((np.asarray(candidates.mass) - WINDOW[0]) / MASS_STEP).astype("<u2")
    m2_low = np.round(np.nan_to_num(np.asarray(candidates.m2_low)) * M2_SCALE)
    m2_high = np.round(np.nan_to_num(np.asarray(candidates.m2_high)) * M2_SCALE)
    # In float64: a float32 product could round onto an integer and flip a comparison.
    k_code = np.ceil(np.asarray(candidates.min_prob_k, dtype=np.float64) * PROB_SCALE) - 1
    pi_code = np.floor(np.asarray(candidates.max_prob_pi, dtype=np.float64) * PROB_SCALE) + 1
    flags = (
        (np.asarray(candidates.charge) > 0) * 1
        + np.asarray(candidates.polarity) * 2
        + np.asarray(candidates.any_muon) * 4
    )
    columns = [
        mass,
        np.clip(m2_low, 0, 65535).astype("<u2"),
        np.clip(m2_high, 0, 65535).astype("<u2"),
        np.clip(k_code, 0, PROB_SCALE).astype("u1"),
        np.clip(pi_code, 0, PROB_SCALE + 1).astype("u1"),
        flags.astype("u1"),
    ]
    return b"".join(column.tobytes() for column in columns)


def decode(data, n):
    """Inverse of encode, for tests. Masses come back as the lower edge of their step."""
    offsets = np.cumsum([0, 2 * n, 2 * n, 2 * n, n, n])
    u2 = [np.frombuffer(data, "<u2", n, offsets[i]) for i in range(3)]
    u1 = [np.frombuffer(data, "u1", n, offsets[i]) for i in range(3, 6)]
    return {
        "mass": WINDOW[0] + u2[0] * MASS_STEP,
        "m2_low": u2[1] / M2_SCALE,
        "m2_high": u2[2] / M2_SCALE,
        "k_code": u1[0].astype(int),
        "pi_code": u1[1].astype(int),
        "charge": np.where(u1[2] & 1, 1, -1),
        "polarity_up": (u1[2] & 2) > 0,
        "any_muon": (u1[2] & 4) > 0,
    }


def passes(decoded, min_prob_k=MIN_PROB_K, max_prob_pi=MAX_PROB_PI, muon_veto=True):
    """The page's selection on decoded candidates (the same test as data.js)."""
    mask = (decoded["k_code"] >= round(min_prob_k * PROB_SCALE)) & (
        decoded["pi_code"] <= round(max_prob_pi * PROB_SCALE)
    )
    if muon_veto:
        mask &= ~decoded["any_muon"]
    return mask


PEAK_HALF_WIDTH = 40.0  # MeV around the fitted mean: about 2.5 core widths
N_HERO = 60


def hero_candidates(sample, peak, n=N_HERO):
    """Selected candidates in the peak window from the committed sample, with momenta.

    The sample holds the first 20,000 entries of the magnet-down file, then the first
    20,000 of the magnet-up file, so each candidate's entry number is known.
    """
    n_per_file = len(sample) // 2
    mass = ak.to_numpy(b_candidate_p4(sample).mass)
    keep = np.flatnonzero(ak.to_numpy(kaon_selection(sample)) & (mass > peak[0]) & (mass < peak[1]))
    out = []
    for i in keep[:n]:
        event = sample[int(i)]
        out.append(
            {
                "file": "down" if i < n_per_file else "up",
                "entry": int(i % n_per_file),
                "tracks": [
                    [round(float(event[f"{t}_{c}"]), 2) for c in ("PX", "PY", "PZ")]
                    + [int(event[f"{t}_Charge"])]
                    for t in TRACKS
                ],
            }
        )
    return out


def facts(window, results, pdg):
    """Numbers for the margin notes, computed from the data and PDG values."""
    mu = results["fit"]["parameters"]["mu"]["value"]
    nominal = window[window.nominal]
    peak = nominal[np.abs(np.asarray(nominal.mass) - mu) < PEAK_HALF_WIDTH]
    p_b = float(np.mean(np.asarray(peak.p_b)))
    p_k = float(np.mean(np.asarray(peak.p_kaon_mean)))
    m_b, m_k = pdg["B+"]["mass"], pdg["K+"]["mass"]
    return {
        "n_peak_window": len(peak),
        "mean_p_b_mev": p_b,
        "mean_gamma_b": float(np.mean(np.sqrt(np.asarray(peak.p_b, float) ** 2 + m_b**2) / m_b)),
        "mean_flight_b_mm": p_b / m_b * pdg["B+"]["ctau_mm"],
        "mean_p_kaon_mev": p_k,
        "mean_decay_length_kaon_m": p_k / m_k * pdg["K+"]["ctau_mm"] / 1000,
        "lowest_mass_in_files_mev": float(np.min(np.asarray(window.mass))),
        "fitted_mean_minus_pdg_mev": mu - m_b,
        "selected_fraction": results["data"]["n_selected"] / results["data"]["n_candidates"],
    }


def pdg_values():
    """Masses (MeV) and lifetimes from the PDG tables in the particle package."""
    import particle
    from particle import Particle

    names = {"B+": 521, "K+": 321, "pi+": 211, "phi(1020)": 333, "D0": 421, "chi_c0": 10441}
    out = {"source": f"PDG, via particle {particle.__version__}"}
    for name, pdgid in names.items():
        p = Particle.from_pdgid(pdgid)
        out[name] = {"mass": p.mass, "ctau_mm": p.ctau}
    return out


def build(progress=print):
    """Write docs/data/candidates.bin and docs/data/site.json. Takes a few minutes."""
    import hist

    from skhep_examples import report

    results = report.load_results()
    pdg = pdg_values()
    window = load_window(progress=progress)
    candidates = loose(window)
    DOCS_DATA.mkdir(parents=True, exist_ok=True)
    (DOCS_DATA / "candidates.bin").write_bytes(encode(candidates))

    selected = io.load_selected(progress=progress)
    h = fit.make_hist(selected.mass, selected.charge)
    result = fit.fit_hist(h)
    progress("running 1000 pseudo-experiments")
    pulls, n_failed = fit.run_toys(result, report.N_TOYS, report.SEED)
    cut = h[hist.loc(fit.FIT_RANGE[0]) : hist.loc(fit.FIT_RANGE[1]), :]
    mu = results["fit"]["parameters"]["mu"]["value"]
    peak = [mu - PEAK_HALF_WIDTH, mu + PEAK_HALF_WIDTH]

    site = {
        "encoding": {
            "n": len(candidates),
            "window_mev": list(WINDOW),
            "mass_step_mev": MASS_STEP,
            "prob_scale": PROB_SCALE,
            "m2_max_gev2": M2_MAX,
            "loose": {"min_prob_k": LOOSE_MIN_PROB_K, "max_prob_pi": LOOSE_MAX_PROB_PI},
            "nominal": {"min_prob_k": MIN_PROB_K, "max_prob_pi": MAX_PROB_PI},
        },
        "data": results["data"],
        "n_nominal_window": int(np.asarray(window.nominal).sum()),
        "peak_window_mev": peak,
        "fit": {
            "edges": cut.axes["mass"].edges.tolist(),
            "counts_plus": cut[:, hist.loc(1)].values().astype(int).tolist(),
            "counts_minus": cut[:, hist.loc(-1)].values().astype(int).tolist(),
            **{k: results["fit"][k] for k in ("fval", "ndof", "p_value", "parameters")},
            "yields": {
                k: [results["fit"][k], results["fit"][k + "_err"]] for k in ("n_plus", "n_minus")
            },
        },
        "toys": {
            "n_toys": report.N_TOYS,
            "n_failed": n_failed,
            "pulls": {name: np.round(values, 4).tolist() for name, values in pulls.items()},
            "summary": results["toys"]["pulls"],
        },
        "variations": results["variations"],
        "published": results["published"],
        "hero": hero_candidates(io.read_sample(), peak),
        "pdg": pdg,
        "kaon_mass_used_mev": KAON_MASS,
        "facts": facts(window, results, pdg),
    }
    (DOCS_DATA / "site.json").write_text(json.dumps(site, separators=(",", ":")), encoding="utf-8")
    return site


if __name__ == "__main__":
    build()
