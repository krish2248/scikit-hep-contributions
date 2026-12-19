"""Four-vectors, invariant mass and the kaon selection.

All momenta and masses are in MeV (natural units, c = 1), as in the data files.
"""

import awkward as ak
import numpy as np
import vector

vector.register_awkward()

# Charged-kaon mass, PDG (https://pdg.lbl.gov).
KAON_MASS = 493.677

TRACKS = ("H1", "H2", "H3")

# Example preselection published in the LHCb open-data project notebook
# (https://github.com/lhcb/opendata-project, LHCb_Open_Data_Project.ipynb):
# every track must have ProbK > 0.5, ProbPi < 0.5 and not be tagged as a muon.
MIN_PROB_K = 0.5
MAX_PROB_PI = 0.5


def track_p4(events, track, mass=KAON_MASS):
    """Four-momentum of one track under a mass hypothesis (default: kaon)."""
    return ak.zip(
        {
            "px": events[f"{track}_PX"],
            "py": events[f"{track}_PY"],
            "pz": events[f"{track}_PZ"],
            "mass": ak.full_like(events[f"{track}_PX"], mass),
        },
        with_name="Momentum4D",
    )


def b_candidate_p4(events, mass=KAON_MASS):
    """Four-momentum of the B candidate: the sum of its three tracks."""
    h1, h2, h3 = (track_p4(events, track, mass) for track in TRACKS)
    return h1 + h2 + h3


def b_mass(events, mass=KAON_MASS):
    """Invariant mass of the three-track system in MeV."""
    return b_candidate_p4(events, mass).mass


def b_charge(events):
    """Charge of the B candidate, which is the sum of the track charges."""
    return events["H1_Charge"] + events["H2_Charge"] + events["H3_Charge"]


def kaon_selection(events):
    """Boolean mask: all three tracks are kaon-like and none is a muon."""
    mask = np.ones(len(events), dtype=bool)
    for track in TRACKS:
        mask = (
            mask
            & (events[f"{track}_ProbK"] > MIN_PROB_K)
            & (events[f"{track}_ProbPi"] < MAX_PROB_PI)
            & (events[f"{track}_isMuon"] == 0)
        )
    return mask
