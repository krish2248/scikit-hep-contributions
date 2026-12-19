"""Figures. Each function returns a matplotlib figure and writes nothing to disk."""

import hist
import matplotlib.pyplot as plt
import mplhep
import numpy as np
from scipy.stats import norm

from skhep_examples.fit import background_cdf, pull_summary

DATA_LABEL = "LHCb open data, 2011, 7 TeV"

INK = "#191919"
MUTED = "#666666"
COLORS = {1: "#257de0", -1: "#f47230"}  # B+, B-
NAMES = {1: r"$B^+ \to K^+K^+K^-$", -1: r"$B^- \to K^-K^-K^+$"}

STYLE = {
    "font.size": 11,
    "axes.edgecolor": MUTED,
    "axes.labelcolor": INK,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "xtick.color": MUTED,
    "ytick.color": MUTED,
    "legend.frameon": False,
}


def plot_spectrum(h):
    """B+ and B- mass spectra of the selected candidates."""
    coarse = h[:: hist.rebin(2), :]
    width = coarse.axes["mass"].widths[0]
    with plt.rc_context(STYLE):
        fig, ax = plt.subplots(figsize=(7.5, 4.6))
        for charge in (1, -1):
            mplhep.histplot(
                coarse[:, hist.loc(charge)],
                ax=ax,
                yerr=False,
                flow="none",
                color=COLORS[charge],
                linewidth=1.8,
                label=NAMES[charge],
            )
        ax.set_xlabel(r"$m(KKK)$ [MeV]")
        ax.set_ylabel(f"Candidates / ({width:.0f} MeV)")
        ax.set_xlim(h.axes["mass"].edges[0], h.axes["mass"].edges[-1])
        ax.set_ylim(0, None)
        ax.set_title(DATA_LABEL, loc="left", fontsize=10, color=MUTED)
        ax.legend()
    return fig


def plot_fit(result):
    """Data, fitted model and normalised residuals, one column for each charge."""
    edges = result.edges
    centres = (edges[:-1] + edges[1:]) / 2
    values = result.values
    data = {1: result.counts_plus, -1: result.counts_minus}
    model = dict(zip((1, -1), result.expected(), strict=True))
    suffix = {1: "plus", -1: "minus"}

    with plt.rc_context(STYLE):
        fig, axes = plt.subplots(
            2,
            2,
            figsize=(11, 5.6),
            sharex=True,
            sharey="row",
            height_ratios=(3.5, 1),
            gridspec_kw={"hspace": 0.08, "wspace": 0.06},
        )
        for column, charge in enumerate((1, -1)):
            top, bottom = axes[:, column]
            slope = values.get(f"slope_{suffix[charge]}", values["slope_plus"])
            background = values[f"n_bkg_{suffix[charge]}"] * np.diff(
                background_cdf(edges, slope, edges[0], edges[-1])
            )
            mplhep.histplot(
                data[charge],
                edges,
                ax=top,
                histtype="errorbar",
                yerr=np.sqrt(data[charge]),
                flow="none",
                color=INK,
                markersize=4,
                linewidth=0.9,
                label="Data",
            )
            top.plot(centres, model[charge], color=COLORS[charge], lw=2, label="Fit")
            top.plot(centres, background, color=MUTED, lw=1.6, ls="--", label="Background")
            top.set_title(NAMES[charge], fontsize=12)
            top.set_ylim(0, None)
            top.legend()

            residual = (data[charge] - model[charge]) / np.sqrt(model[charge])
            bottom.bar(centres, residual, width=np.diff(edges) * 0.8, color=COLORS[charge])
            bottom.axhline(0, color=MUTED, lw=0.8)
            bottom.set_ylim(-4.5, 4.5)
            bottom.set_xlabel(r"$m(KKK)$ [MeV]")
        axes[0, 0].set_ylabel(f"Candidates / ({edges[1] - edges[0]:.0f} MeV)")
        axes[1, 0].set_ylabel(r"$(n-\nu)/\sqrt{\nu}$")
        fig.text(0.125, 0.955, DATA_LABEL, fontsize=10, color=MUTED)
    return fig


def plot_pulls(pulls):
    """Pull distributions from pseudo-experiments, with a unit Gaussian for reference."""
    titles = {"n_plus": "$N(B^+)$", "n_minus": "$N(B^-)$", "a_raw": r"$A_\mathrm{raw}$"}
    edges = np.linspace(-4, 4, 33)
    x = np.linspace(-4, 4, 200)
    with plt.rc_context(STYLE):
        fig, axes = plt.subplots(1, 3, figsize=(11, 3.6), sharey=True)
        for ax, (name, title) in zip(axes, titles.items(), strict=True):
            values = pulls[name]
            counts = np.histogram(values, edges)[0]
            mplhep.histplot(
                counts, edges, ax=ax, histtype="fill", color="#84b9f3", label="Pseudo-experiments"
            )
            scale = len(values) * (edges[1] - edges[0])
            ax.plot(x, norm.pdf(x) * scale, color=INK, lw=1.6, label="Unit Gaussian")
            s = pull_summary(values)
            ax.text(
                0.03,
                0.95,
                f"mean {s['mean']:.3f} ± {s['mean_err']:.3f}\n"
                f"width {s['width']:.3f} ± {s['width_err']:.3f}",
                transform=ax.transAxes,
                va="top",
                fontsize=9,
                color=INK,
            )
            ax.set_title(title)
            ax.set_xlabel("(fitted - true) / uncertainty")
            ax.set_ylim(0, scale * 0.58)
        axes[0].set_ylabel("Pseudo-experiments")
        handles, labels = axes[0].get_legend_handles_labels()
        fig.legend(handles, labels, loc="lower center", ncols=2, bbox_to_anchor=(0.5, -0.1))
    return fig
