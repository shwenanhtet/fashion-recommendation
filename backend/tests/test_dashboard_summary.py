import asyncio

from app.models.dashboard_models import DashboardFilters
from app.services import dashboard_service


def test_dashboard_summary_excludes_financial_metrics() -> None:
    summary = asyncio.run(dashboard_service.get_summary(DashboardFilters()))
    payload = summary.model_dump()

    assert payload["total_sales"] >= 0
    assert payload["total_orders"] >= 0
    assert payload["total_stocks"] >= 0
    assert "total_revenue" not in payload
    assert "total_profit" not in payload
    assert "avg_order_value" not in payload
    assert "profit_margin" not in payload


def test_dashboard_sales_charts_use_units() -> None:
    over_time = asyncio.run(dashboard_service.get_sales_units_over_time(DashboardFilters()))
    by_category = asyncio.run(dashboard_service.get_sales_by_category(DashboardFilters()))

    assert len(over_time.labels) >= 1
    assert len(over_time.values) == len(over_time.labels)
    assert len(by_category.categories) == len(by_category.sales_units)
    assert sum(by_category.sales_units) >= 0
