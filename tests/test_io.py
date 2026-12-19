import awkward as ak
import pytest
from skhep_testdata import data_path

from skhep_examples import io


def test_read_branches_of_a_root_file():
    path = data_path("uproot-Zmumu.root")
    events = io.read_branches(path, ["px1", "M"], tree="events", entry_stop=100)
    assert events.fields == ["px1", "M"]
    assert len(events) == 100
    # First event of the file, as shown in the uproot documentation.
    assert events.px1[0] == pytest.approx(-41.1952876442)
    assert events.M[0] == pytest.approx(82.4626915551)


def test_open_tree_counts_entries():
    assert io.open_tree(data_path("uproot-Zmumu.root"), "events").num_entries == 2304


def test_sample_has_the_branches_of_the_analysis():
    sample = io.read_sample()
    assert sample.fields == io.BRANCHES
    assert not any(ak.any(ak.is_none(sample[name])) for name in sample.fields)


def test_sample_is_small_enough_for_git():
    assert io.SAMPLE_FILE.stat().st_size < 5_000_000
