import asyncio
import os

os.environ["USE_MOCK_DATA"] = "true"

from app.services.inventory_filter_service import get_inventory_filters


def test_category_cascades_products_and_stock_statuses():
    filters = asyncio.run(get_inventory_filters(category="Tops"))

    assert filters["products"]
    assert "Silk Blouse" in filters["products"]
    assert "Ankle Boots" not in filters["products"]
    assert set(filters["stock_statuses"]) <= {
        "NORMAL",
        "LOW_STOCK",
        "OUT_OF_STOCK",
    }


def test_product_cascades_to_its_available_status():
    filters = asyncio.run(
        get_inventory_filters(category="Tops", product="Silk Blouse")
    )

    assert filters["products"]
    assert filters["stock_statuses"] == ["NORMAL"]
    assert filters["selected_product_status"] == "NORMAL"
