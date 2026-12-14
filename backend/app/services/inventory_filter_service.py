import asyncio
import os
import time
from typing import Any, Optional

from app.database.mongodb import get_database
from app.models.product_analysis_models import StockStatus
from app.services.product_analysis_service import _stock_status

STATUS_ORDER = [
    StockStatus.NORMAL,
    StockStatus.LOW_STOCK,
    StockStatus.OUT_OF_STOCK,
]
FILTER_CACHE_SECONDS = 300.0
_filter_cache: dict[tuple[str, str], tuple[float, dict[str, Any]]] = {}
_filter_cache_lock = asyncio.Lock()


async def get_inventory_filters(
    *,
    category: Optional[str] = None,
    product: Optional[str] = None,
    date_range: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
) -> dict[str, Any]:
    del date_range, start_date, end_date

    cache_key = ((category or "").casefold(), (product or "").casefold())
    cached = _filter_cache.get(cache_key)
    if cached and time.monotonic() - cached[0] < FILTER_CACHE_SECONDS:
        return cached[1]

    async with _filter_cache_lock:
        cached = _filter_cache.get(cache_key)
        if cached and time.monotonic() - cached[0] < FILTER_CACHE_SECONDS:
            return cached[1]

        collection = get_database()[
            os.getenv("MONGODB_INVENTORY_COLLECTION", "inventory")
        ]

        product_query: dict[str, Any] = {}

        if category:
            product_query["category"] = category

        selected_query = dict(product_query)

        if product:
            selected_query["product_name"] = product

        categories_task = collection.distinct(
            "category", {"category": {"$nin": [None, ""]}}
        )
        products_task = collection.distinct("product_name", product_query)
        stock_task = collection.aggregate(
            [
                {"$match": selected_query},
                {
                    "$group": {
                        "_id": "$product_name",
                        "stock_quantity": {
                            "$sum": {
                                "$convert": {
                                    "input": {
                                        "$ifNull": ["$stock_quantity", "$current_stock"]
                                    },
                                    "to": "int",
                                    "onError": 0,
                                    "onNull": 0,
                                }
                            }
                        }
                    }
                },
            ]
        ).to_list(length=None)

        category_values, product_values, inventory = await asyncio.gather(
            categories_task, products_task, stock_task
        )
        categories = sorted(
            {str(value).strip() for value in category_values if str(value).strip()},
            key=str.casefold,
        )
        products = sorted(
            {str(value).strip() for value in product_values if str(value).strip()},
            key=str.casefold,
        )

        available_statuses = {
            _stock_status(
                int(
                    item.get(
                        "stock_quantity",
                        item.get("current_stock", 0),
                    )
                    or 0
                )
            )
            for item in inventory
        }

        selected_product_status = None

        if product:
            total_stock = sum(
                int(
                    item.get(
                        "stock_quantity",
                        item.get("current_stock", 0),
                    )
                    or 0
                )
                for item in inventory
            )
            selected_product_status = _stock_status(total_stock).value

        result = {
            "categories": categories,
            "products": products,
            "stock_statuses": [
                status.value
                for status in STATUS_ORDER
                if status in available_statuses
            ],
            "selected_product_status": selected_product_status,
        }
        _filter_cache[cache_key] = (time.monotonic(), result)
        return result
