import numpy as np
import pytest

from posthoc_pairwise_v3 import cliffs_delta, holm, magnitude


def test_cliffs_delta_extremes_and_symmetry():
    assert cliffs_delta([3, 4], [1, 2]) == 1.0
    assert cliffs_delta([1, 2], [3, 4]) == -1.0
    assert cliffs_delta([1, 2], [1, 2]) == 0.0
    a, b = [0.2, 0.5, 1.0], [0.5, 0.5, 0.2]
    assert cliffs_delta(a, b) == pytest.approx(-cliffs_delta(b, a))


def test_magnitude_thresholds():
    assert [magnitude(d) for d in (0.1, -0.2, 0.4, -0.9)] == ["negligible", "small", "medium", "large"]


def test_holm_matches_hand_computation():
    # sorted p: 0.01*3=0.03, 0.02*2=0.04, 0.04*1=0.04 (monotone), returned in input order
    assert np.allclose(holm([0.04, 0.01, 0.02]), [0.04, 0.03, 0.04])
    assert holm([0.6, 0.9]) == [1.0, 1.0]
