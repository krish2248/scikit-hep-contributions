"""The web page's data (docs/data) agrees with the analysis and decodes correctly."""

import html
import json
import re

import numpy as np
import pytest
from iminuit.util import describe

from skhep_examples import fit, io, report, site
from skhep_examples.physics import b_mass, kaon_selection

SITE_JSON = site.DOCS_DATA / "site.json"
CANDIDATES = site.DOCS_DATA / "candidates.bin"
INDEX = io.REPO / "docs" / "index.html"


@pytest.fixture(scope="module")
def page():
    return json.loads(SITE_JSON.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def decoded(page):
    return site.decode(CANDIDATES.read_bytes(), page["encoding"]["n"])


def test_encoding_is_exact_on_the_sample():
    sample = io.read_sample()
    window = site.window_quantities(sample, "down")
    data = site.encode(_records(window))
    back = site.decode(data, len(window["mass"]))
    assert len(data) == 9 * len(window["mass"])
    # The page's selection reproduces the analysis selection exactly.
    np.testing.assert_array_equal(site.passes(back), window["nominal"])
    # Every candidate lands in the same 4 MeV bin as in the analysis histogram.
    np.testing.assert_array_equal(
        np.floor((back["mass"] - 5000) / 4), np.floor((window["mass"] - 5000) / 4)
    )
    np.testing.assert_allclose(back["m2_low"], window["m2_low"], atol=1 / site.M2_SCALE)


@pytest.mark.parametrize("threshold", [round(0.05 * i, 2) for i in range(2, 19)])
def test_every_slider_threshold_is_exact(threshold):
    sample = io.read_sample()
    window = site.window_quantities(sample, "down")
    back = site.decode(site.encode(_records(window)), len(window["mass"]))
    k = np.asarray(window["min_prob_k"], dtype=np.float64)
    pi = np.asarray(window["max_prob_pi"], dtype=np.float64)
    np.testing.assert_array_equal(
        back["k_code"] >= round(threshold * site.PROB_SCALE), k > threshold
    )
    np.testing.assert_array_equal(
        back["pi_code"] <= round(threshold * site.PROB_SCALE), pi < threshold
    )


def test_window_quantities_agree_with_the_analysis():
    sample = io.read_sample()
    window = site.window_quantities(sample, "up")
    mass = np.asarray(b_mass(sample))
    inside = (mass > 5000) & (mass < 5800)
    np.testing.assert_allclose(window["mass"], mass[inside])
    np.testing.assert_array_equal(window["nominal"], np.asarray(kaon_selection(sample))[inside])
    # m^2 of the two opposite-charge pairs plus the same-charge pair = M^2 + 3 m_K^2.
    assert np.all(window["m2_low"] <= window["m2_high"])


def _records(quantities):
    import awkward as ak

    return ak.zip(quantities)


def test_candidates_file_has_the_declared_size(page):
    assert CANDIDATES.stat().st_size == 9 * page["encoding"]["n"]
    assert CANDIDATES.stat().st_size < 3_000_000


def test_nominal_selection_matches_the_fit_histogram(page, decoded):
    selected = site.passes(decoded)
    assert selected.sum() == page["n_nominal_window"]
    edges = np.array(page["fit"]["edges"])
    for charge, key in ((1, "counts_plus"), (-1, "counts_minus")):
        mass = decoded["mass"][selected & (decoded["charge"] == charge)]
        counts, _ = np.histogram(mass, edges)
        np.testing.assert_array_equal(counts, page["fit"][key])


def test_fit_counts_reproduce_the_fit_minimum(page):
    results = report.load_results()
    edges = np.array(page["fit"]["edges"])
    params = {k: v["value"] for k, v in results["fit"]["parameters"].items()}
    plus, minus = fit.integrals(edges[0], edges[-1])
    total = 0.0
    for model, key in ((plus, "counts_plus"), (minus, "counts_minus")):
        n = np.array(page["fit"][key], dtype=float)
        mu = np.diff(model(edges, *(params[k] for k in describe(model)[1:])))
        total += 2 * np.sum(mu - n + np.where(n > 0, n * np.log(np.where(n > 0, n, 1) / mu), 0))
    assert total == pytest.approx(results["fit"]["fval"], rel=1e-9)


def test_toy_pulls_match_the_results(page):
    results = report.load_results()
    assert page["toys"]["n_failed"] == results["toys"]["n_failed"]
    for name, values in page["toys"]["pulls"].items():
        summary = fit.pull_summary(np.array(values))
        expected = results["toys"]["pulls"][name]
        for key in ("mean", "width"):
            assert summary[key] == pytest.approx(expected[key], abs=1e-4)


def test_hero_candidates_are_selected_and_under_the_peak(page):
    low, high = page["peak_window_mev"]
    mk = page["kaon_mass_used_mev"]
    assert len(page["hero"]) >= 20
    for candidate in page["hero"]:
        tracks = np.array([t[:3] for t in candidate["tracks"]])
        energy = np.sqrt((tracks**2).sum(axis=1) + mk**2).sum()
        mass = np.sqrt(energy**2 - (tracks.sum(axis=0) ** 2).sum())
        assert low < mass < high
        assert abs(sum(t[3] for t in candidate["tracks"])) == 1


def test_every_number_on_the_page_has_a_source(page):
    paths = re.findall(r'data-value="([^"]+)"', INDEX.read_text(encoding="utf-8"))
    assert paths
    for path in paths:
        if path.startswith("derived."):
            continue
        node = page
        for key in path.split("."):
            node = node[int(key)] if isinstance(node, list) else node[key]
        assert node is not None, path


def test_page_numbers_agree_with_results(page):
    results = report.load_results()
    assert page["data"] == results["data"]
    assert page["fit"]["parameters"] == results["fit"]["parameters"]
    assert page["published"] == results["published"]


def test_guide_quotes_the_current_results():
    """docs/guide.html is written by hand: its key numbers must match results.json."""
    results = report.load_results()
    raw = (io.REPO / "docs" / "guide.html").read_text(encoding="utf-8")
    guide = html.unescape(raw).replace("\u00a0", " ")
    fit_ = results["fit"]
    expected = [
        f"{results['data']['n_candidates']:,}",
        f"{results['data']['n_selected']:,}",
        f"{round(fit_['n_plus']):,} ± {round(fit_['n_plus_err'])}",
        f"{round(fit_['n_minus']):,} ± {round(fit_['n_minus_err'])}",
        f"\u2212{abs(fit_['a_raw']):.4f} ± {fit_['a_raw_err']:.4f}",
        f"χ² = {fit_['fval']:.1f}",
        f"p = {fit_['p_value']:.2f}",
    ]
    for text in expected:
        assert text in guide, text
