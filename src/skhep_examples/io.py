"""Read the LHCb open data with uproot and write small parquet extracts."""

from pathlib import Path

import awkward as ak
import uproot

from skhep_examples.physics import TRACKS, b_charge, b_mass, kaon_selection

# Public HTTPS mirror of CERN Open Data record 4900
# (DOI 10.7483/OPENDATA.LHCB.AOF7.JH09).
REMOTE_FILES = {
    "down": "https://root.cern/files/LHCb/lhcb_B2HHH_MagnetDown.root",
    "up": "https://root.cern/files/LHCb/lhcb_B2HHH_MagnetUp.root",
}
TREE = "DecayTree"

# The only branches the analysis needs: 7 per track, 21 of the 26 in the tree.
BRANCHES = [
    f"{track}_{name}"
    for track in TRACKS
    for name in ("PX", "PY", "PZ", "ProbK", "ProbPi", "Charge", "isMuon")
]

REPO = Path(__file__).resolve().parents[2]
CACHE_FILE = REPO / "data" / "cache" / "selected.parquet"
SAMPLE_FILE = REPO / "data" / "sample" / "b2hhh_sample.parquet"


def open_tree(path, tree=TREE):
    """Open a TTree. This reads only metadata, not the event data."""
    return uproot.open(path)[tree]


def read_branches(path, branches=BRANCHES, tree=TREE, entry_start=None, entry_stop=None):
    """Read selected branches of a local or remote TTree into an awkward array."""
    return open_tree(path, tree).arrays(
        branches, entry_start=entry_start, entry_stop=entry_stop, library="ak"
    )


def iterate_selected(path, step_size=500_000):
    """Yield (candidates read, selected candidates) chunk by chunk.

    Only one chunk is in memory at a time, so the size of the file doesn't matter.
    Each selected candidate is reduced to its B mass and charge.
    """
    for chunk in uproot.iterate({path: TREE}, BRANCHES, step_size=step_size, library="ak"):
        selected = chunk[kaon_selection(chunk)]
        yield (
            len(chunk),
            ak.zip({"mass": b_mass(selected), "charge": b_charge(selected)}),
        )


def load_selected(cache=CACHE_FILE, progress=print):
    """Selected candidates from both files, with fields mass, charge and polarity.

    The first call streams both files; later calls read the local cache.
    """
    cache = Path(cache)
    if not cache.exists():
        parts = []
        for polarity, url in REMOTE_FILES.items():
            n_read = 0
            for n_chunk, selected in iterate_selected(url):
                n_read += n_chunk
                selected["polarity"] = ak.full_like(selected["charge"], polarity == "up")
                parts.append(selected)
                progress(f"magnet {polarity}: {n_read:,} candidates read")
        cache.parent.mkdir(parents=True, exist_ok=True)
        ak.to_parquet(ak.concatenate(parts), cache)
    return ak.from_parquet(cache)


def write_sample(path=SAMPLE_FILE, n_per_file=20_000):
    """Write the first candidates of each file, unselected, for tests and CI."""
    parts = [read_branches(url, entry_stop=n_per_file) for url in REMOTE_FILES.values()]
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    ak.to_parquet(ak.concatenate(parts), path, compression="zstd")
    return path


def read_sample(path=SAMPLE_FILE):
    """Read the committed sample."""
    return ak.from_parquet(path)
