# Sample data

`b2hhh_sample.parquet` holds 40,000 candidates: the first 20,000 entries of each of

- `B2HHH_MagnetDown.root`
- `B2HHH_MagnetUp.root`

from CERN Open Data record [4900](https://opendata.cern.ch/record/4900), read from the
mirror at `https://root.cern/files/LHCb/`. No selection is applied. Of the 26 branches
I kept the 21 that the analysis uses and changed no values.

It is for tests and CI only. It is too small to measure anything.

To make it again:

```
uv run python -c "from skhep_examples.io import write_sample; write_sample()"
```

**Citation:** LHCb collaboration (2017). *Matter Antimatter Differences (B meson decays to
three hadrons) - Data Files*. CERN Open Data Portal.
DOI: [10.7483/OPENDATA.LHCB.AOF7.JH09](https://doi.org/10.7483/OPENDATA.LHCB.AOF7.JH09)

**Licence:** [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Neither the
LHCb experiment nor CERN endorses any works, scientific or otherwise, produced using
these data.
