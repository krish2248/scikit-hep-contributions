"""Simultaneous fit of the B+ and B- mass spectra, and its validation with toys.

Model, for each charge:

    signal      a double Gaussian with a common mean, shared by B+ and B-
    background  an exponential, with its own yield and slope for each charge

Both charges are fitted at once with iminuit's extended binned likelihood. The
signal yields are written in terms of their total and the raw asymmetry,

    N+ = n_sig * (1 - a_raw) / 2        N- = n_sig * (1 + a_raw) / 2

so a_raw = (N- - N+) / (N- + N+) is a fit parameter and gets its uncertainty,
including all correlations, directly from the fit.
"""

from dataclasses import dataclass

import hist
import numpy as np
from iminuit import Minuit
from iminuit.cost import ExtendedBinnedNLL
from iminuit.util import describe
from scipy.stats import chi2, norm

BIN_WIDTH = 4.0  # MeV
FIT_RANGE = (5200.0, 5600.0)  # MeV; starts above most partially reconstructed decays

START = {
    "n_sig": 15_000.0,
    "a_raw": 0.0,
    "mu": 5280.0,
    "sigma": 16.0,
    "f_core": 0.75,
    "width_ratio": 1.8,
    "n_bkg_plus": 1_300.0,
    "slope_plus": 1.5,
    "n_bkg_minus": 1_300.0,
    "slope_minus": 1.5,
}
LIMITS = {
    "n_sig": (0, None),
    "a_raw": (-1, 1),
    "sigma": (5, 60),
    "f_core": (0, 1),
    "width_ratio": (1, 6),
    "n_bkg_plus": (0, None),
    "n_bkg_minus": (0, None),
}


def make_hist(mass, charge, low=5000.0, high=5800.0):
    """Histogram with a regular mass axis and a charge category axis."""
    h = hist.Hist(
        hist.axis.Regular(
            round((high - low) / BIN_WIDTH), low, high, name="mass", label="$m(KKK)$ [MeV]"
        ),
        hist.axis.IntCategory([1, -1], name="charge", label="B charge"),
        storage=hist.storage.Double(),
    )
    h.fill(mass=mass, charge=charge)
    return h


def signal_cdf(x, mu, sigma, f_core, width_ratio):
    """Double Gaussian: a core of width sigma and a wider one of sigma * width_ratio."""
    core = norm.cdf(x, mu, sigma)
    wide = norm.cdf(x, mu, sigma * width_ratio)
    return f_core * core + (1 - f_core) * wide


def background_cdf(x, slope, low, high):
    """Exponential exp(-slope * x / GeV), normalised to 1 between low and high."""
    if abs(slope) < 1e-6:  # the limit of a flat background
        return (x - low) / (high - low)
    return np.expm1(-slope * (x - low) / 1000) / np.expm1(-slope * (high - low) / 1000)


def integral_one_charge(x, n_sig, n_bkg, mu, sigma, f_core, width_ratio, slope, low, high):
    """Expected number of candidates between low and x for one charge."""
    shape = (mu, sigma, f_core, width_ratio)
    sig_low, sig_high = signal_cdf(np.array([low, high]), *shape)
    signal = (signal_cdf(x, *shape) - sig_low) / (sig_high - sig_low)
    return n_sig * signal + n_bkg * background_cdf(x, slope, low, high)


def integrals(low, high, shared_slope=False):
    """The two cost-function models. iminuit matches parameters by argument name."""

    def plus(x, n_sig, a_raw, mu, sigma, f_core, width_ratio, n_bkg_plus, slope_plus):
        n = n_sig * (1 - a_raw) / 2
        return integral_one_charge(
            x, n, n_bkg_plus, mu, sigma, f_core, width_ratio, slope_plus, low, high
        )

    def minus(x, n_sig, a_raw, mu, sigma, f_core, width_ratio, n_bkg_minus, slope_minus):
        n = n_sig * (1 + a_raw) / 2
        return integral_one_charge(
            x, n, n_bkg_minus, mu, sigma, f_core, width_ratio, slope_minus, low, high
        )

    def minus_shared(x, n_sig, a_raw, mu, sigma, f_core, width_ratio, n_bkg_minus, slope_plus):
        return minus(x, n_sig, a_raw, mu, sigma, f_core, width_ratio, n_bkg_minus, slope_plus)

    return plus, (minus_shared if shared_slope else minus)


@dataclass
class FitResult:
    minuit: Minuit
    edges: np.ndarray
    counts_plus: np.ndarray
    counts_minus: np.ndarray
    plus: object
    minus: object

    @property
    def values(self):
        return self.minuit.values.to_dict()

    @property
    def errors(self):
        return self.minuit.errors.to_dict()

    @property
    def ok(self):
        """The minimum is valid and HESSE gave an accurate covariance matrix."""
        return bool(self.minuit.valid and self.minuit.accurate)

    @property
    def gof(self):
        """Goodness of fit: (fval, ndof, p-value).

        iminuit's binned likelihood is built against the saturated model, so its
        minimum approximately follows a chi2 distribution.
        """
        ndof = 2 * len(self.counts_plus) - self.minuit.nfit
        return self.minuit.fval, ndof, float(chi2.sf(self.minuit.fval, ndof))

    def yields(self):
        """(value, uncertainty) for N+ and N-, with linear error propagation."""
        n, a = self.minuit.values["n_sig", "a_raw"]
        names = ("n_sig", "a_raw")
        cov = np.array([[self.minuit.covariance[i, j] for j in names] for i in names])
        out = {}
        for name, sign in (("n_plus", -1), ("n_minus", 1)):
            jac = np.array([(1 + sign * a) / 2, sign * n / 2])
            out[name] = (n * (1 + sign * a) / 2, float(np.sqrt(jac @ cov @ jac)))
        return out

    def expected(self):
        """Expected counts per bin for B+ and B- at the fitted parameters."""
        return tuple(
            np.diff(model(self.edges, *(self.values[name] for name in describe(model)[1:])))
            for model in (self.plus, self.minus)
        )


def fit_counts(counts_plus, counts_minus, edges, start=None, *, single=False, shared_slope=False):
    """Fit binned B+ and B- counts. `single` uses one Gaussian for the signal."""
    plus, minus = integrals(edges[0], edges[-1], shared_slope)
    cost = ExtendedBinnedNLL(counts_plus, edges, plus) + ExtendedBinnedNLL(
        counts_minus, edges, minus
    )
    start = {**START, **(start or {})}
    minuit = Minuit(cost, **{name: start[name] for name in describe(cost)})
    for name in minuit.parameters:
        if name in LIMITS:
            minuit.limits[name] = LIMITS[name]
    if single:
        minuit.values["f_core"] = 1.0
        minuit.values["width_ratio"] = 1.0
        minuit.fixed["f_core", "width_ratio"] = True
    minuit.migrad()
    minuit.hesse()
    return FitResult(minuit, edges, counts_plus, counts_minus, plus, minus)


def fit_hist(h, fit_range=FIT_RANGE, **kwargs):
    """Fit a histogram made by make_hist inside fit_range."""
    low, high = fit_range
    cut = h[hist.loc(low) : hist.loc(high), :]
    return fit_counts(
        cut[:, hist.loc(1)].values(),
        cut[:, hist.loc(-1)].values(),
        cut.axes["mass"].edges,
        **kwargs,
    )


def run_toys(result, n_toys=1000, seed=20261219):
    """Generate pseudo-experiments from a fitted model, refit them, return pulls.

    Every bin is drawn from a Poisson distribution with the fitted expectation, which
    is the same as drawing a Poisson number of candidates and binning them.
    pull = (fitted - true) / uncertainty; a good fit gives mean 0 and width 1.
    """
    rng = np.random.default_rng(seed)
    expected_plus, expected_minus = result.expected()
    truth = {"a_raw": result.values["a_raw"]}
    truth |= {name: value for name, (value, _) in result.yields().items()}

    pulls = {name: [] for name in truth}
    n_failed = 0
    for _ in range(n_toys):
        toy = fit_counts(
            rng.poisson(expected_plus),
            rng.poisson(expected_minus),
            result.edges,
            start=result.values,
        )
        if not toy.ok:
            n_failed += 1
            continue
        fitted = {"a_raw": (toy.values["a_raw"], toy.errors["a_raw"]), **toy.yields()}
        for name, (value, error) in fitted.items():
            pulls[name].append((value - truth[name]) / error)
    return {name: np.array(values) for name, values in pulls.items()}, n_failed


def pull_summary(pulls):
    """Mean and width of a pull distribution with their statistical uncertainties."""
    n = len(pulls)
    width = float(np.std(pulls, ddof=1))
    return {
        "mean": float(np.mean(pulls)),
        "mean_err": width / np.sqrt(n),
        "width": width,
        "width_err": width / np.sqrt(2 * (n - 1)),
    }
