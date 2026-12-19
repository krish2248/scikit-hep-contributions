"""Run the whole analysis and write the results, the figures and the README tables.

uv run python -m skhep_examples.report            full analysis
uv run python -m skhep_examples.report --readme   only refresh the README tables
"""

import argparse
import json

import matplotlib
import numpy as np

from skhep_examples import fit, io, plots
from skhep_examples.physics import KAON_MASS, MAX_PROB_PI, MIN_PROB_K

RESULTS_FILE = io.REPO / "reports" / "results.json"
FIGURES = io.REPO / "reports" / "figures"
README = io.REPO / "README.md"
N_TOYS = 1000
SEED = 20261219

# Quoted from the abstract of arXiv:1306.1246, Phys. Rev. Lett. 111, 101801 (2013).
PUBLISHED = {
    "quantity": "A_CP(B+- -> K+-K+K-)",
    "value": -0.043,
    "stat": 0.009,
    "syst": 0.003,
    "reference_mode": 0.007,
    "source": "arXiv:1306.1246",
}


def describe_fit(result):
    """Numbers of one fit that are worth keeping."""
    fval, ndof, p_value = result.gof
    out = {
        "a_raw": result.values["a_raw"],
        "a_raw_err": result.errors["a_raw"],
        "fval": fval,
        "ndof": ndof,
        "p_value": p_value,
        "valid": result.ok,
    }
    for name, (value, error) in result.yields().items():
        out |= {name: value, f"{name}_err": error}
    return out


def variations(selected, h):
    """The same fit with other choices, to show how much they matter."""
    fits = {
        "Single Gaussian signal": fit.fit_hist(h, single=True),
        "Same background slope for both charges": fit.fit_hist(h, shared_slope=True),
        "Fit range 5220-5600 MeV": fit.fit_hist(h, (5220.0, 5600.0)),
        "Fit range 5200-5800 MeV": fit.fit_hist(h, (5200.0, 5800.0)),
    }
    for polarity in ("down", "up"):
        part = selected[selected["polarity"] == (polarity == "up")]
        fits[f"Magnet {polarity} only"] = fit.fit_hist(fit.make_hist(part.mass, part.charge))
    return {name: describe_fit(result) for name, result in fits.items()}


def run():
    """Full analysis: read, select, fit, validate, save."""
    selected = io.load_selected()
    h = fit.make_hist(selected.mass, selected.charge)
    result = fit.fit_hist(h)
    pulls, n_failed = fit.run_toys(result, N_TOYS, SEED)

    results = {
        "data": {
            "record": "CERN Open Data 4900",
            "doi": "10.7483/OPENDATA.LHCB.AOF7.JH09",
            "n_candidates": sum(io.open_tree(url).num_entries for url in io.REMOTE_FILES.values()),
            "n_selected": len(selected),
        },
        "selection": {
            "min_prob_k": MIN_PROB_K,
            "max_prob_pi": MAX_PROB_PI,
            "muon_veto": True,
            "kaon_mass_mev": KAON_MASS,
        },
        "fit": {
            "range_mev": list(fit.FIT_RANGE),
            "bin_width_mev": fit.BIN_WIDTH,
            **describe_fit(result),
            "parameters": {
                name: {"value": result.values[name], "error": result.errors[name]}
                for name in result.values
            },
        },
        "toys": {
            "n_toys": N_TOYS,
            "seed": SEED,
            "n_failed": n_failed,
            "pulls": {name: fit.pull_summary(values) for name, values in pulls.items()},
        },
        "variations": variations(selected, h),
        "published": PUBLISHED,
    }
    FIGURES.mkdir(parents=True, exist_ok=True)
    figures = {
        "spectrum": plots.plot_spectrum(h),
        "fit": plots.plot_fit(result),
        "pulls": plots.plot_pulls(pulls),
    }
    for name, figure in figures.items():
        figure.savefig(FIGURES / f"{name}.png", dpi=150, bbox_inches="tight")
    RESULTS_FILE.write_text(
        json.dumps(results, indent=2, default=np.generic.item) + "\n", encoding="utf-8"
    )
    return results


def load_results():
    return json.loads(RESULTS_FILE.read_text(encoding="utf-8"))


def table(header, rows):
    lines = [header, ["---"] * len(header), *rows]
    return "\n".join("| " + " | ".join(line) + " |" for line in lines)


def readme_tables(results):
    """Markdown for each generated block of the README, keyed by marker name."""
    data, main, toys = results["data"], results["fit"], results["toys"]
    published = results["published"]
    asymmetry = f"{main['a_raw']:.4f} ± {main['a_raw_err']:.4f}"
    return {
        "results": table(
            ["Quantity", "Value (statistical uncertainty only)"],
            [
                ["Candidates read", f"{data['n_candidates']:,}"],
                ["Candidates selected", f"{data['n_selected']:,}"],
                ["N(B⁺)", f"{main['n_plus']:.0f} ± {main['n_plus_err']:.0f}"],
                ["N(B⁻)", f"{main['n_minus']:.0f} ± {main['n_minus_err']:.0f}"],
                ["A_raw", asymmetry],
                [
                    "Goodness of fit",
                    f"{main['fval']:.1f} for {main['ndof']} degrees of freedom "
                    f"(p = {main['p_value']:.2f})",
                ],
            ],
        ),
        "pulls": table(
            ["Pull", "Mean", "Width"],
            [
                [
                    label,
                    f"{pull['mean']:.3f} ± {pull['mean_err']:.3f}",
                    f"{pull['width']:.3f} ± {pull['width_err']:.3f}",
                ]
                for label, pull in (
                    ("N(B⁺)", toys["pulls"]["n_plus"]),
                    ("N(B⁻)", toys["pulls"]["n_minus"]),
                    ("A_raw", toys["pulls"]["a_raw"]),
                )
            ],
        )
        + f"\n\n{toys['n_toys']} pseudo-experiments, of which {toys['n_failed']} did not "
        "converge and are left out.",
        "variations": table(
            ["Fit", "A_raw", "p-value"],
            [
                ["**Nominal**", asymmetry, f"{main['p_value']:.2g}"],
                *(
                    [name, f"{v['a_raw']:.4f} ± {v['a_raw_err']:.4f}", f"{v['p_value']:.2g}"]
                    for name, v in results["variations"].items()
                ),
            ],
        ),
        "published": f"A_CP = {published['value']} ± {published['stat']} (stat) "
        f"± {published['syst']} (syst) ± {published['reference_mode']} (J/ψK±)",
    }


def fill_readme(text, results):
    """Replace everything between <!-- name --> and <!-- /name --> markers."""
    for name, block in readme_tables(results).items():
        start, end = f"<!-- {name} -->", f"<!-- /{name} -->"
        before, rest = text.split(start)
        _, after = rest.split(end)
        text = f"{before}{start}\n{block}\n{end}{after}"
    return text


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--readme", action="store_true", help="only refresh the README tables")
    args = parser.parse_args()
    matplotlib.use("Agg")
    results = load_results() if args.readme else run()
    README.write_text(
        fill_readme(README.read_text(encoding="utf-8"), results), encoding="utf-8", newline="\n"
    )


if __name__ == "__main__":
    main()
