import asyncio
from unittest.mock import patch

from app.models.dashboard_models import DashboardFilters
from app.models.trend_prediction_models import HistoricalDemandPoint
from app.services import trend_prediction_service as service


def _series(values: list[int]) -> list[HistoricalDemandPoint]:
    return [
        HistoricalDemandPoint(
            period=f"2026-{index + 1:02d}", quantity=value, transaction_count=1
        )
        for index, value in enumerate(values)
    ]


def test_linear_regression_increasing_decreasing_and_stable():
    increasing = service._regression([10, 20, 30, 40])
    decreasing = service._regression([40, 30, 20, 10])
    stable = service._regression([20, 20, 20, 20])

    assert increasing.slope == 10
    assert decreasing.slope == -10
    assert stable.slope == 0
    assert service._direction(increasing.slope, 25) == "Increasing"
    assert service._direction(decreasing.slope, 25) == "Decreasing"
    assert service._direction(stable.slope, 20) == "Stable"


def test_growth_handles_zero_previous_average():
    recent, previous, growth = service._demand_comparison([0, 0, 5, 10])

    assert recent == 7.5
    assert previous == 0
    assert growth is None


def test_prediction_is_chronological_and_explainable():
    history = {"Test Product": _series([10, 20, 30, 40])}
    with patch.object(service, "_historical_by_product", return_value=history):
        result = asyncio.run(
            service.get_prediction(DashboardFilters(), "Test Product", periods=2)
        )

    assert result.available is True
    assert result.regression.slope == 10
    assert result.regression.intercept == 10
    assert result.predicted_period == "2026-05"
    assert result.predicted_demand == 50
    assert [point.period for point in result.forecast] == ["2026-05", "2026-06"]
    assert any("increasing" in reason for reason in result.reasons)


def test_prediction_rejects_insufficient_history():
    history = {"New Product": _series([4, 6])}
    with patch.object(service, "_historical_by_product", return_value=history):
        result = asyncio.run(
            service.get_prediction(DashboardFilters(), "New Product")
        )

    assert result.available is False
    assert result.predicted_demand is None
    assert "Insufficient historical data" in result.message


def test_trend_without_external_data_does_not_invent_score_or_source():
    history = {"No Trend Product": _series([5, 5, 5, 5])}
    with (
        patch.object(service, "_historical_by_product", return_value=history),
        patch.object(service.dashboard_service, "use_mock_data", return_value=True),
    ):
        result = asyncio.run(service.get_product_trends(DashboardFilters(), limit=10))

    item = result.items[0]
    assert item.trend_score is None
    assert item.trend_status is None
    assert item.region is None
    assert item.source is None
    assert not any("external trend score" in reason for reason in item.reasons)
