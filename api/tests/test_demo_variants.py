import pytest

from api.demo_variants import run_variant


@pytest.mark.parametrize("name", ["v1", "v2", "v3", "v4", "v5"])
def test_recorded_fixture_demo_variants_exercise_real_services_without_live_calls(
    name: str,
) -> None:
    result = run_variant(name)
    assert result["passed"] is True
    assert result["synthetic"] is True and result["live_model"] is False
    assert result["connected_ui"] is False
    assert result["allocations"] <= result["verified"]
    assert result["audit_events"] > 0


def test_unknown_variant_is_not_silently_treated_as_golden() -> None:
    with pytest.raises(ValueError):
        run_variant("unknown")
