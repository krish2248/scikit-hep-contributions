import awkward as ak
import numpy as np
import pytest

from skhep_examples.io import read_sample
from skhep_examples.physics import KAON_MASS, b_charge, b_mass, kaon_selection


def event(**overrides):
    """One candidate with three kaon-like tracks of 1000 MeV along x, y and z."""
    fields = {}
    for i, track in enumerate(("H1", "H2", "H3")):
        for j, axis in enumerate("XYZ"):
            fields[f"{track}_P{axis}"] = 1000.0 if i == j else 0.0
        fields |= {f"{track}_ProbK": 0.9, f"{track}_ProbPi": 0.1, f"{track}_isMuon": 0}
    fields |= {"H1_Charge": 1, "H2_Charge": 1, "H3_Charge": -1}
    return ak.Array([fields | overrides])


def test_mass_matches_hand_calculation():
    # E = 3 sqrt(p^2 + m^2) and |sum p|^2 = 3 p^2 for three perpendicular momenta.
    expected = np.sqrt(9 * (1000**2 + KAON_MASS**2) - 3 * 1000**2)
    assert b_mass(event())[0] == pytest.approx(expected, rel=1e-12)


def test_mass_of_tracks_at_rest_is_three_kaon_masses():
    at_rest = event(H1_PX=0.0, H2_PY=0.0, H3_PZ=0.0)
    assert b_mass(at_rest)[0] == pytest.approx(3 * KAON_MASS)


def test_charge_is_the_sum_of_track_charges():
    assert b_charge(event())[0] == 1
    assert b_charge(event(H1_Charge=-1))[0] == -1


def test_selection_accepts_three_kaons():
    assert kaon_selection(event())[0]


@pytest.mark.parametrize("cut", [{"H1_ProbK": 0.5}, {"H2_ProbPi": 0.5}, {"H3_isMuon": 1}])
def test_selection_rejects_if_any_track_fails(cut):
    assert not kaon_selection(event(**cut))[0]


def test_selection_counts_on_the_sample_are_stable():
    sample = read_sample()
    selected = sample[kaon_selection(sample)]
    assert len(sample) == 40_000
    assert len(selected) == 121
    assert set(b_charge(selected).to_list()) == {-1, 1}
