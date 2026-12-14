import asyncio
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from app.services import recommendation_service as service


def test_recommendations_use_mongodb_documents():
    inventory = [
        {
            "p_id": "P-1",
            "product_name": "Linen Shirt",
            "category": "Tops",
            "subcategory": "Shirts",
            "size": "M",
            "color": "White",
            "current_stock": 2,
            "reorder_level": 5,
        }
    ]
    transactions = [
        {"p_id": "P-1", "transaction_date": datetime(2026, 8, 20), "quantity": 4, "city": "Yangon"},
        {"p_id": "P-1", "transaction_date": datetime(2026, 7, 20), "quantity": 2, "city": "Yangon"},
    ]
    trends = [
        {"product_name": "Linen Shirt", "date": datetime(2026, 8, 1), "region": "Yangon", "trend_score": 80}
    ]
    movements = [
        {"p_id": "P-1", "movement_date": datetime(2026, 8, 19), "stock_after": 2}
    ]

    with patch.object(
        service,
        "_load_recommendation_data",
        new=AsyncMock(return_value=(inventory, transactions, trends, movements)),
    ):
        result = asyncio.run(service.get_item_recommendations(lookback_days=30))

    assert result.total_items == 1
    assert result.recommendations[0].product_id == "P-1"
    assert result.recommendations[0].units_sold == 4
    assert result.recommendations[0].current_stock == 2
    assert result.data_source.startswith("MongoDB")


def test_transaction_date_accepts_mongodb_datetime():
    value = datetime(2026, 8, 20, 12, 30)
    assert service._transaction_date(value) == value


def test_low_demand_weak_trend_products_are_suggested_for_discount():
    inventory = [
        {
            "p_id": "P-SLOW",
            "product_name": "Slow Skirt",
            "category": "Bottoms",
            "size": "M",
            "color": "Brown",
            "current_stock": 20,
        },
        {
            "p_id": "P-STRONG",
            "product_name": "Popular Dress",
            "category": "Dresses",
            "size": "S",
            "color": "Red",
            "current_stock": 20,
        },
    ]
    transactions = [
        {"p_id": "P-SLOW", "transaction_date": datetime(2026, 8, 20), "quantity": 1, "city": "Yangon"},
        {"p_id": "P-STRONG", "transaction_date": datetime(2026, 8, 20), "quantity": 1, "city": "Yangon"},
    ]
    trends = [
        {"product_name": "Slow Skirt", "date": datetime(2026, 8, 1), "trend_score": 15},
        {"product_name": "Popular Dress", "date": datetime(2026, 8, 1), "trend_score": 85},
    ]

    service._recommendation_response_cache.clear()
    with patch.object(
        service,
        "_load_recommendation_data",
        new=AsyncMock(return_value=(inventory, transactions, trends, [])),
    ):
        result = asyncio.run(service.get_item_recommendations(lookback_days=31))

    assert [item.product_id for item in result.discount_suggestions] == ["P-SLOW"]
    assert result.discount_candidate_count == 1
    assert result.discount_suggestions[0].suggested_discount_percent == 25
    assert result.discount_suggestions[0].trend_score == 15


def test_deep_discount_requires_long_history_and_severe_evidence():
    severe_candidate = SimpleNamespace(
        target_stock=0,
        current_stock=50,
        units_sold=0,
        trend_score=10,
    )
    cautious_candidate = SimpleNamespace(
        target_stock=4,
        current_stock=5,
        units_sold=2,
        trend_score=35,
    )

    assert service._discount_offer(severe_candidate, lookback_days=7)[0] == 25
    assert service._discount_offer(severe_candidate, lookback_days=30)[0] == 30
    assert service._discount_offer(cautious_candidate, lookback_days=30)[0] == 20


def test_all_discount_candidates_are_available_through_pagination():
    inventory = [
        {
            "p_id": f"P-SLOW-{index}",
            "product_name": f"Slow Product {index}",
            "category": "Tops",
            "size": "M",
            "color": "Black",
            "current_stock": 20,
        }
        for index in range(9)
    ]
    transactions = [
        {
            "p_id": f"P-SLOW-{index}",
            "transaction_date": datetime(2026, 8, 20),
            "quantity": 0,
            "city": "Yangon",
        }
        for index in range(9)
    ]
    trends = [
        {
            "product_name": f"Slow Product {index}",
            "date": datetime(2026, 8, 1),
            "trend_score": 15,
        }
        for index in range(9)
    ]

    service._recommendation_response_cache.clear()
    with patch.object(
        service,
        "_load_recommendation_data",
        new=AsyncMock(return_value=(inventory, transactions, trends, [])),
    ):
        first_page = asyncio.run(
            service.get_item_recommendations(lookback_days=31, discount_page_size=8)
        )
        second_page = asyncio.run(
            service.get_item_recommendations(
                lookback_days=31,
                discount_page=2,
                discount_page_size=8,
            )
        )

    assert first_page.discount_candidate_count == 9
    assert first_page.discount_total_pages == 2
    assert len(first_page.discount_suggestions) == 8
    assert second_page.discount_page == 2
    assert len(second_page.discount_suggestions) == 1


def test_season_and_festival_context_change_product_forecast():
    inventory = [{
        "p_id": "P-JACKET",
        "product_name": "Classic Bomber Jacket",
        "subcategory": "Outerwear",
        "category": "Jackets",
        "current_stock": 0,
    }]
    transactions = [
        {"p_id": "P-JACKET", "transaction_date": datetime(2026, 8, 20), "quantity": 10, "city": "Yangon"},
        {"p_id": "P-JACKET", "transaction_date": datetime(2026, 1, 15), "quantity": 10, "city": "Yangon"},
    ]

    service._recommendation_response_cache.clear()
    with patch.object(
        service,
        "_load_recommendation_data",
        new=AsyncMock(return_value=(inventory, transactions, [], [])),
    ):
        overall = asyncio.run(service.get_item_recommendations(lookback_days=90, stock_cover_days=30))
        cool = asyncio.run(service.get_item_recommendations(lookback_days=90, stock_cover_days=30, season="cool"))
        christmas = asyncio.run(service.get_item_recommendations(lookback_days=90, stock_cover_days=30, festival="christmas"))

    overall_item = overall.recommendations[0]
    cool_item = cool.recommendations[0]
    christmas_item = christmas.recommendations[0]
    assert cool_item.fashion_profile == "outerwear/jacket"
    assert cool_item.seasonal_multiplier > 1.0
    assert cool_item.expected_units_for_stock_period > overall_item.expected_units_for_stock_period
    assert christmas_item.festival_multiplier == 1.4
    assert christmas_item.expected_units_for_stock_period > cool_item.expected_units_for_stock_period


def test_city_context_prefers_matching_regional_trend():
    inventory = [{
        "p_id": "P-CITY",
        "product_name": "City Linen Shirt",
        "category": "Tops",
        "current_stock": 0,
    }]
    transactions = [
        {"p_id": "P-CITY", "transaction_date": datetime(2026, 8, 20), "quantity": 5, "city": "Yangon"},
        {"p_id": "P-CITY", "transaction_date": datetime(2026, 8, 20), "quantity": 9, "city": "Mandalay"},
    ]
    trends = [
        {"product_name": "City Linen Shirt", "date": datetime(2026, 8, 20), "region": "Yangon", "trend_score": 85},
        {"product_name": "City Linen Shirt", "date": datetime(2026, 8, 20), "region": "Mandalay", "trend_score": 25},
    ]

    service._recommendation_response_cache.clear()
    with patch.object(
        service,
        "_load_recommendation_data",
        new=AsyncMock(return_value=(inventory, transactions, trends, [])),
    ):
        result = asyncio.run(service.get_item_recommendations(lookback_days=30, location="Yangon"))

    item = result.recommendations[0]
    assert item.units_sold == 5
    assert item.trend_score == 85
