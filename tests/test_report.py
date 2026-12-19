from skhep_examples import report


def test_readme_matches_results():
    text = report.README.read_text(encoding="utf-8")
    assert report.fill_readme(text, report.load_results()) == text


def test_results_are_consistent():
    results = report.load_results()
    fit = results["fit"]
    plus, minus = fit["n_plus"], fit["n_minus"]
    assert fit["valid"]
    assert abs((minus - plus) / (minus + plus) - fit["a_raw"]) < 1e-9
    assert results["toys"]["n_toys"] >= 500
