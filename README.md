# Scikit-HEP contributions

Worked examples of the [Scikit-HEP](https://scikit-hep.org) Python stack on real LHCb
open data, and a log of my contributions to Scikit-HEP projects.

This is a personal repository. It is not an official Scikit-HEP repository.

**Interactive version:** [krish2248.github.io/scikit-hep-contributions](https://krish2248.github.io/scikit-hep-contributions/).
Move the selection cuts, try to beat the fit, replay the pseudo-experiments and explore the
Dalitz plot, all on the real data. New to particle physics? The
[plain-language guide](https://krish2248.github.io/scikit-hep-contributions/guide.html)
explains every step from scratch.

## Examples

Both examples use B± → K±K⁺K⁻ candidates recorded by LHCb in 2011 at 7 TeV.

### 1. Read, select, histogram

[`examples/01_read_select_histogram.ipynb`](examples/01_read_select_histogram.ipynb)

I read the ROOT files over HTTPS with uproot, a chunk at a time and only the branches I
need. With vector I add up the four-momenta of the three tracks, taking each one to be a
kaon, and get the invariant mass of the B candidate. The result goes into a hist histogram
with a mass axis and a charge axis.

The selection is the example preselection of the
[LHCb open-data project](https://github.com/lhcb/opendata-project): each track has
`ProbK > 0.5`, `ProbPi < 0.5` and is not tagged as a muon.

![Mass spectra of the selected B+ and B- candidates](reports/figures/spectrum.png)

### 2. Fit and raw charge asymmetry

[`examples/02_fit_charge_asymmetry.ipynb`](examples/02_fit_charge_asymmetry.ipynb)

I fit the B⁺ and B⁻ spectra at the same time with iminuit, using an extended binned
likelihood. The signal is a double Gaussian with the same shape for both charges. The
background is an exponential with its own yield and slope for each charge. The raw
asymmetry

A_raw = (N⁻ − N⁺) / (N⁻ + N⁺)

is a parameter of the fit, so its uncertainty includes the correlations.

![Fit to the B+ and B- mass spectra](reports/figures/fit.png)

<!-- results -->
| Quantity | Value (statistical uncertainty only) |
| --- | --- |
| Candidates read | 8,556,118 |
| Candidates selected | 23,895 |
| N(B⁺) | 8161 ± 106 |
| N(B⁻) | 7485 ± 99 |
| A_raw | -0.0433 ± 0.0085 |
| Goodness of fit | 188.0 for 190 degrees of freedom (p = 0.53) |
<!-- /results -->

**Is the fit unbiased?** I generated pseudo-experiments from the fitted model and fitted
each one again. The pull is (fitted − true) / uncertainty. It should have mean 0 and width 1.

![Pull distributions](reports/figures/pulls.png)

<!-- pulls -->
| Pull | Mean | Width |
| --- | --- | --- |
| N(B⁺) | 0.046 ± 0.032 | 1.001 ± 0.022 |
| N(B⁻) | 0.029 ± 0.032 | 1.006 ± 0.023 |
| A_raw | -0.014 ± 0.032 | 1.000 ± 0.022 |

1000 pseudo-experiments, of which 8 did not converge and are left out.
<!-- /pulls -->

**How much do my choices matter?** This is the same fit with one thing changed at a time.
It is a check, not a systematic uncertainty. I chose the double Gaussian because a single
one describes the data poorly (see its p-value). I left the background slopes separate because nothing
requires the backgrounds under B⁺ and B⁻ to have the same shape.

<!-- variations -->
| Fit | A_raw | p-value |
| --- | --- | --- |
| **Nominal** | -0.0433 ± 0.0085 | 0.53 |
| Single Gaussian signal | -0.0424 ± 0.0086 | 0.0027 |
| Same background slope for both charges | -0.0489 ± 0.0083 | 0.37 |
| Fit range 5220-5600 MeV | -0.0431 ± 0.0087 | 0.4 |
| Fit range 5200-5800 MeV | -0.0461 ± 0.0084 | 0.22 |
| Magnet down only | -0.0469 ± 0.0112 | 0.4 |
| Magnet up only | -0.0386 ± 0.0131 | 0.079 |
<!-- /variations -->

**This is not a measurement of CP violation.** A_raw also contains the difference in how
often B⁺ and B⁻ are produced in proton-proton collisions, and the difference in how well
the detector sees K⁺ and K⁻. I correct for neither. I also keep decays that go through a
charm meson, such as B⁺ → D̄⁰K⁺ with D̄⁰ → K⁺K⁻. The open-data project suggests removing
them but gives no mass window.

For comparison, LHCb published this value with the same year of data
([arXiv:1306.1246](https://arxiv.org/abs/1306.1246)):

<!-- published -->
A_CP = -0.043 ± 0.009 (stat) ± 0.003 (syst) ± 0.007 (J/ψK±)
<!-- /published -->

That number is corrected for production and detection asymmetries. Mine is not, and the
selections differ, so close agreement between the two does not confirm my result.

## Contributions log

Status is as of the date shown.

| Date | Repository | Pull request | What it does | Status |
|---|---|---|---|---|
| 2026-12-22 | scikit-hep/uproot | [branch](https://github.com/scikit-hep/uproot/compare/main...krish2248:uproot:krish2248/docs-853-histogram-errors) | Docs: how to write a histogram from existing values and uncertainties (issue 853) | branch ready, pull request not opened yet |
| 2026-12-22 | scikit-hep/uproot | [branch](https://github.com/scikit-hep/uproot/compare/main...krish2248:uproot:krish2248/docs-build-on-windows) | Docs: make the documentation build on Windows | branch ready, pull request not opened yet |

## Data

LHCb collaboration (2017). *Matter Antimatter Differences (B meson decays to three
hadrons) - Data Files*. CERN Open Data Portal, record
[4900](https://opendata.cern.ch/record/4900).
DOI: [10.7483/OPENDATA.LHCB.AOF7.JH09](https://doi.org/10.7483/OPENDATA.LHCB.AOF7.JH09)

The data are released under the
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) waiver. Neither the LHCb
experiment nor CERN endorses any works, scientific or otherwise, produced using these data.

The reference analysis is the LHCb open-data project, record
[4902](https://opendata.cern.ch/record/4902). I wrote my own code for it.

## Reproduce

You need [uv](https://docs.astral.sh/uv/).

```
git clone https://github.com/krish2248/scikit-hep-contributions.git
cd scikit-hep-contributions
uv sync
uv run pytest
uv run python -m skhep_examples.report
```

The tests use a small sample in [`data/sample`](data/sample). The last command reads the
branches it needs from the two full files over HTTPS, repeats the analysis and rewrites
the results, figures and tables on this page. It takes several minutes. The selected candidates are kept in `data/cache`, so a
second run does not read the files again.

The interactive page lives in [`docs/`](docs) and is plain HTML and JavaScript. Its data
come from `uv run python -m skhep_examples.site`, which streams the files once more to keep
every candidate near the B mass with its particle-identification values, packs them into
`docs/data/candidates.bin` (about 2 MB), and reruns the pseudo-experiments. To view it
locally, run `python -m http.server -d docs` and open http://localhost:8000.

The code is under the [MIT licence](LICENSE).
