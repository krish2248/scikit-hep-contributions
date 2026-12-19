import numpy as np
import pytest

from skhep_examples import fit

TRUTH = {
    "n_sig": 15_000.0,
    "a_raw": -0.05,
    "mu": 5284.0,
    "sigma": 16.0,
    "f_core": 0.75,
    "width_ratio": 1.8,
    "n_bkg_plus": 1_300.0,
    "slope_plus": 2.0,
    "n_bkg_minus": 1_100.0,
    "slope_minus": 1.0,
}


def toy_candidates(rng):
    """Unbinned masses and charges, drawn without using the fit model's code."""
    low, high = fit.FIT_RANGE
    masses, charges = [], []
    for charge, name, sign in ((1, "plus", -1), (-1, "minus", 1)):
        n_sig = rng.poisson(TRUTH["n_sig"] * (1 + sign * TRUTH["a_raw"]) / 2)
        core = rng.random(n_sig) < TRUTH["f_core"]
        width = TRUTH["sigma"] * np.where(core, 1.0, TRUTH["width_ratio"])
        signal = rng.normal(TRUTH["mu"], width)
        # Exponential background by inverting its cumulative distribution.
        slope = TRUTH[f"slope_{name}"] / 1000
        u = rng.random(rng.poisson(TRUTH[f"n_bkg_{name}"]))
        background = low - np.log(1 - u * (1 - np.exp(-slope * (high - low)))) / slope
        masses.append(np.concatenate([signal, background]))
        charges.append(np.full(len(masses[-1]), charge))
    return np.concatenate(masses), np.concatenate(charges)


@pytest.fixture(scope="module")
def result():
    return fit.fit_hist(fit.make_hist(*toy_candidates(np.random.default_rng(1))))


def test_fit_recovers_known_parameters(result):
    assert result.ok
    for name, true_value in TRUTH.items():
        assert abs(result.values[name] - true_value) < 4 * result.errors[name], name


def test_fit_describes_its_own_model(result):
    assert result.gof[2] > 0.001


def test_yields_agree_with_total_and_asymmetry(result):
    yields = result.yields()
    plus, minus = yields["n_plus"][0], yields["n_minus"][0]
    assert plus + minus == pytest.approx(result.values["n_sig"])
    assert (minus - plus) / (minus + plus) == pytest.approx(result.values["a_raw"])


def test_asymmetry_error_is_within_its_bounds(result):
    # Lower bound: counting the signal candidates with no background.
    # Upper bound: the two yields treated as independent. They share the signal shape,
    # so they are positively correlated, and part of their error cancels in the ratio.
    (plus, plus_err), (minus, minus_err) = result.yields().values()
    a_raw, total = result.values["a_raw"], plus + minus
    counting = np.sqrt((1 - a_raw**2) / total)
    independent = 2 * np.hypot(minus * plus_err, plus * minus_err) / total**2
    assert counting < result.errors["a_raw"] < independent


def test_expected_counts_sum_to_the_yields(result):
    plus, minus = result.expected()
    assert plus.sum() == pytest.approx(result.yields()["n_plus"][0] + result.values["n_bkg_plus"])
    assert minus.sum() == pytest.approx(
        result.yields()["n_minus"][0] + result.values["n_bkg_minus"]
    )


def test_background_is_continuous_at_zero_slope():
    x = np.linspace(5200, 5600, 5)
    np.testing.assert_allclose(
        fit.background_cdf(x, 0.0, 5200, 5600), fit.background_cdf(x, 1e-5, 5200, 5600), atol=1e-5
    )


def test_toys_are_reproducible(result):
    first, _ = fit.run_toys(result, n_toys=3, seed=7)
    second, _ = fit.run_toys(result, n_toys=3, seed=7)
    np.testing.assert_array_equal(first["a_raw"], second["a_raw"])
