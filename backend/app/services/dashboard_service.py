import asyncio
import os
import time
from datetime import datetime, timedelta
from typing import Any, Optional

from app.database.mongodb import get_database, get_sales_collection
from app.models.dashboard_models import (
    CategorySalesItem,
    CategorySalesResponse,
    DashboardDataResponse,
    DashboardFilters,
    DashboardSummary,
    RecentSaleItem,
    RecentSalesResponse,
    TimeSeriesResponse,
    TopProductItem,
    TopProductsResponse,
)

# ── Dashboard result cache ──────────────────────────────────────────
DASHBOARD_CACHE_SECONDS = 120.0
MAX_DASHBOARD_CACHE_ENTRIES = 20
_dashboard_data_cache: dict[str, tuple[float, Any]] = {}


def invalidate_dashboard_cache() -> None:
    """Discard cached dashboard results after sales data changes."""
    _dashboard_data_cache.clear()


def _dashboard_cache_key(
    filters: DashboardFilters, top_limit: int, recent_limit: int,
) -> str:
    """Build a string key from the request parameters for cache lookup."""
    parts = [
        filters.start_date.isoformat() if filters.start_date else "",
        filters.end_date.isoformat() if filters.end_date else "",
        filters.category or "",
        filters.product or "",
        str(top_limit),
        str(recent_limit),
    ]
    return "|".join(parts)


def _parse_date(value: Any) -> Optional[datetime]:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value
    if isinstance(value, str):
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00").split("+")[0])
        except ValueError:
            return None
    return None


def _get_field(record: dict[str, Any], *keys: str, default: Any = None) -> Any:
    for key in keys:
        if key in record and record[key] is not None:
            return record[key]
    return default


def _normalize_record(record: dict[str, Any]) -> dict[str, Any]:
    quantity = float(_get_field(record, "quantity", "qty", "units", default=0) or 0)
    price = float(_get_field(record, "price", "unit_price", "selling_price", default=0) or 0)
    cost = float(_get_field(record, "cost", "unit_cost", "product_cost", "cost_price", default=0) or 0)

    revenue = _get_field(record, "revenue", "total_revenue", "sales_amount", "total_amount")
    if revenue is None:
        revenue = quantity * price
    else:
        revenue = float(revenue)

    product_name = _get_field(record, "product_name", "product", "item_name", "name", default="Unknown")
    category = _get_field(record, "category", "product_category", "cat", default="Uncategorized")
    order_id = str(_get_field(record, "order_id", "orderId", "order", "transaction_id", default="N/A"))
    date_value = _get_field(record, "date", "order_date", "created_at", "timestamp", "sale_date")
    parsed_date = _parse_date(date_value)
    date_str = parsed_date.isoformat() if parsed_date else (str(date_value) if date_value else "")

    return {
        "order_id": order_id,
        "date": date_str,
        "_parsed_date": parsed_date,
        "product_name": str(product_name),
        "product": str(product_name),
        "category": str(category),
        "quantity": int(quantity),
        "price": price,
        "cost": cost,
        "revenue": round(revenue, 2),
    }


def _build_match_stage(filters: DashboardFilters) -> dict[str, Any]:
    match: dict[str, Any] = {}

    if filters.category:
        match["_category"] = {"$regex": f"^{filters.category}$", "$options": "i"}

    if filters.product:
        product_regex = {"$regex": filters.product, "$options": "i"}
        match["_product_name"] = product_regex

    date_conditions: list[dict[str, Any]] = []
    if filters.start_date:
        date_conditions.append({"$gte": ["$_parsed_date", filters.start_date]})
    if filters.end_date:
        end = filters.end_date.replace(hour=23, minute=59, second=59)
        date_conditions.append({"$lte": ["$_parsed_date", end]})

    return match


def _mongo_add_fields_stage() -> dict[str, Any]:
    return {
        "$addFields": {
            "_quantity": {
                "$toDouble": {
                    "$ifNull": ["$quantity", {"$ifNull": ["$qty", {"$ifNull": ["$units", 0]}]}]
                }
            },
            "_price": {
                "$toDouble": {
                    "$ifNull": [
                        "$price",
                        {
                            "$ifNull": [
                                "$unit_price",
                                {"$ifNull": ["$selling_price", {"$ifNull": ["$_inventory.selling_price", 0]}]},
                            ]
                        },
                    ]
                }
            },
            "_cost": {
                "$toDouble": {
                    "$ifNull": [
                        "$cost",
                        {
                            "$ifNull": [
                                "$unit_cost",
                                {
                                    "$ifNull": [
                                        "$product_cost",
                                        {"$ifNull": ["$cost_price", {"$ifNull": ["$_inventory.cost_price", 0]}]},
                                    ]
                                },
                            ]
                        },
                    ]
                }
            },
            "_product_name": {
                "$ifNull": [
                    "$product_name",
                    {
                        "$ifNull": [
                            "$product",
                            {
                                "$ifNull": [
                                    "$item_name",
                                    {"$ifNull": ["$name", {"$ifNull": ["$_inventory.product_name", "Unknown"]}]},
                                ]
                            },
                        ]
                    },
                ]
            },
            "_category": {
                "$ifNull": [
                    "$category",
                    {
                        "$ifNull": [
                            "$product_category",
                            {"$ifNull": ["$cat", {"$ifNull": ["$_inventory.category", "Uncategorized"]}]},
                        ]
                    },
                ]
            },
            "_order_id": {
                "$toString": {
                    "$ifNull": [
                        "$order_id",
                        {"$ifNull": ["$orderId", {"$ifNull": ["$order", {"$ifNull": ["$transaction_id", "N/A"]}]}]},
                    ]
                }
            },
            "_raw_date": {
                "$ifNull": [
                    "$date",
                    {
                        "$ifNull": [
                            "$order_date",
                            {
                                "$ifNull": [
                                    "$created_at",
                                    {"$ifNull": ["$timestamp", {"$ifNull": ["$sale_date", "$transaction_date"]}]},
                                ]
                            },
                        ]
                    },
                ]
            },
        }
    }


def _mongo_parsed_date_stage() -> dict[str, Any]:
    return {
        "$addFields": {
            "_parsed_date": {
                "$switch": {
                    "branches": [
                        {"case": {"$eq": [{"$type": "$_raw_date"}, "date"]}, "then": "$_raw_date"},
                        {
                            "case": {"$eq": [{"$type": "$_raw_date"}, "string"]},
                            "then": {"$dateFromString": {"dateString": "$_raw_date", "onError": None, "onNull": None}},
                        },
                    ],
                    "default": None,
                }
            }
        }
    }


def _mongo_revenue_profit_stage() -> dict[str, Any]:
    return {
        "$addFields": {
            "_revenue": {
                "$round": [
                    {
                        "$ifNull": [
                            {
                                "$toDouble": {
                                    "$ifNull": [
                                        "$revenue",
                                        {"$ifNull": ["$total_revenue", {"$ifNull": ["$total_amount", None]}]},
                                    ]
                                }
                            },
                            {"$multiply": ["$_quantity", "$_price"]},
                        ]
                    },
                    2,
                ]
            },
            "_profit": {
                "$round": [
                    {
                        "$ifNull": [
                            {"$toDouble": {"$ifNull": ["$profit", {"$ifNull": ["$net_profit", None]}]}},
                            {
                                "$subtract": [
                                    {"$multiply": ["$_quantity", "$_price"]},
                                    {"$multiply": ["$_quantity", "$_cost"]},
                                ]
                            },
                        ]
                    },
                    2,
                ]
            },
        }
    }


async def _fetch_mongo_records(filters: DashboardFilters) -> list[dict[str, Any]]:
    collection = get_sales_collection()
    pipeline: list[dict[str, Any]] = [
        {
            "$lookup": {
                "from": os.getenv("MONGODB_INVENTORY_COLLECTION", "inventory"),
                "localField": "p_id",
                "foreignField": "p_id",
                "as": "_inventory",
            }
        },
        {"$unwind": {"path": "$_inventory", "preserveNullAndEmptyArrays": True}},
        _mongo_add_fields_stage(),
        _mongo_parsed_date_stage(),
        _mongo_revenue_profit_stage(),
    ]

    match = _build_match_stage(filters)
    if match:
        pipeline.append({"$match": match})

    if filters.start_date or filters.end_date:
        date_match: dict[str, Any] = {"_parsed_date": {"$ne": None}}
        if filters.start_date:
            date_match["_parsed_date"]["$gte"] = filters.start_date
        if filters.end_date:
            date_match["_parsed_date"]["$lte"] = filters.end_date.replace(hour=23, minute=59, second=59)
        pipeline.append({"$match": date_match})

    cursor = collection.aggregate(pipeline)
    results: list[dict[str, Any]] = []
    async for doc in cursor:
        results.append(
            {
                "order_id": doc.get("_order_id", "N/A"),
                "date": doc.get("_parsed_date").isoformat() if doc.get("_parsed_date") else str(doc.get("_raw_date", "")),
                "_parsed_date": doc.get("_parsed_date"),
                "product_name": doc.get("_product_name", "Unknown"),
                "product": doc.get("_product_name", "Unknown"),
                "category": doc.get("_category", "Uncategorized"),
                "quantity": int(doc.get("_quantity", 0)),
                "price": float(doc.get("_price", 0)),
                "cost": float(doc.get("_cost", 0)),
                "revenue": float(doc.get("_revenue", 0)),
                "profit": float(doc.get("_profit", 0)),
            }
        )
    return results


async def _get_filtered_records(
    filters: DashboardFilters,
) -> list[dict[str, Any]]:
    return await _fetch_mongo_records(filters)


async def get_summary(filters: DashboardFilters) -> DashboardSummary:
    records = await _get_filtered_records(filters)

    total_sales = sum(r["quantity"] for r in records)
    order_ids = {r["order_id"] for r in records}
    total_orders = len(order_ids)
    inventory = get_database()[os.getenv("MONGODB_INVENTORY_COLLECTION", "inventory")]
    inventory_match: dict[str, Any] = {}
    if filters.category:
        inventory_match["category"] = {"$regex": f"^{filters.category}$", "$options": "i"}
    if filters.product:
        inventory_match["product_name"] = {"$regex": filters.product, "$options": "i"}

        pipeline: list[dict[str, Any]] = []
        if inventory_match:
            pipeline.append({"$match": inventory_match})
        pipeline.extend(
            [
                {"$group": {"_id": None, "total": {"$sum": {"$toInt": {"$ifNull": ["$current_stock", 0]}}}}},
            ]
        )
        stock_totals = await inventory.aggregate(pipeline).to_list(length=1)
        total_stocks = int(stock_totals[0]["total"]) if stock_totals else 0

    return DashboardSummary(
        total_sales=total_sales,
        total_orders=total_orders,
        total_stocks=total_stocks,
    )


async def get_sales_over_time(filters: DashboardFilters) -> TimeSeriesResponse:
    records = await _get_filtered_records(filters)
    daily_units: dict[str, int] = {}

    for r in records:
        parsed = r.get("_parsed_date") or _parse_date(r.get("date"))
        if not parsed:
            continue
        label = parsed.strftime("%Y-%m-%d")
        daily_units[label] = daily_units.get(label, 0) + int(r["quantity"])

    labels = sorted(daily_units.keys())
    values = [daily_units[label] for label in labels]
    return TimeSeriesResponse(labels=labels, values=values)


async def get_sales_by_category(filters: DashboardFilters) -> CategorySalesResponse:
    records = await _get_filtered_records(filters)
    category_totals: dict[str, int] = {}

    for r in records:
        cat = r["category"]
        category_totals[cat] = category_totals.get(cat, 0) + int(r["quantity"])

    sorted_items = sorted(category_totals.items(), key=lambda x: x[1], reverse=True)
    categories = [item[0] for item in sorted_items]
    sales_units = [int(item[1]) for item in sorted_items]

    items = [CategorySalesItem(category=c, sales_units=units) for c, units in zip(categories, sales_units)]
    return CategorySalesResponse(categories=categories, sales_units=sales_units, items=items)


async def get_sales_units_over_time(filters: DashboardFilters) -> TimeSeriesResponse:
    records = await _get_filtered_records(filters)
    daily_units: dict[str, int] = {}

    for r in records:
        parsed = r.get("_parsed_date") or _parse_date(r.get("date"))
        if not parsed:
            continue
        label = parsed.strftime("%Y-%m-%d")
        daily_units[label] = daily_units.get(label, 0) + int(r["quantity"])

    labels = sorted(daily_units.keys())
    values = [daily_units[label] for label in labels]
    return TimeSeriesResponse(labels=labels, values=values)


async def get_top_products(filters: DashboardFilters, limit: int = 10) -> TopProductsResponse:
    records = await _get_filtered_records(filters)
    product_stats: dict[str, dict[str, Any]] = {}

    for r in records:
        key = r["product_name"]
        if key not in product_stats:
            product_stats[key] = {
                "product_name": key,
                "category": r["category"],
                "quantity_sold": 0,
            }
        product_stats[key]["quantity_sold"] += r["quantity"]

    sorted_products = sorted(product_stats.values(), key=lambda x: x["quantity_sold"], reverse=True)[:limit]
    products = [
        TopProductItem(
            product_name=p["product_name"],
            category=p["category"],
            quantity_sold=p["quantity_sold"],
        )
        for p in sorted_products
    ]
    return TopProductsResponse(products=products)


async def get_recent_sales(filters: DashboardFilters, limit: int = 10) -> RecentSalesResponse:
    records = await _get_filtered_records(filters)

    def sort_key(r: dict[str, Any]) -> datetime:
        parsed = r.get("_parsed_date") or _parse_date(r.get("date"))
        return parsed or datetime.min

    sorted_records = sorted(records, key=sort_key, reverse=True)[:limit]
    sales = [
        RecentSaleItem(
            order_id=r["order_id"],
            date=r["date"],
            product=r["product_name"],
            category=r["category"],
            quantity=r["quantity"],
        )
        for r in sorted_records
    ]
    return RecentSalesResponse(sales=sales)


async def get_available_categories() -> list[str]:
    inventory = get_database()[
        os.getenv("MONGODB_INVENTORY_COLLECTION", "inventory")
    ]

    values = await inventory.distinct(
        "category",
        {"category": {"$nin": [None, ""]}},
    )

    return sorted(
        {
            str(value).strip()
            for value in values
            if str(value).strip()
        },
        key=str.casefold,
    )

def resolve_date_range(preset: Optional[str], start_date: Optional[datetime], end_date: Optional[datetime]) -> tuple[Optional[datetime], Optional[datetime]]:
    now = datetime.utcnow().replace(hour=23, minute=59, second=59, microsecond=0)

    if preset:
        preset = preset.lower().replace(" ", "_")
        days_map = {
            "last_7_days": 7,
            "7d": 7,
            "last_30_days": 30,
            "30d": 30,
            "last_3_months": 90,
            "3m": 90,
            "last_6_months": 180,
            "6m": 180,
            "last_12_months": 365,
            "12m": 365,
            "1y": 365,
        }
        if preset in days_map:
            start = (now - timedelta(days=days_map[preset] - 1)).replace(hour=0, minute=0, second=0, microsecond=0)
            return start, now

    return start_date, end_date


def _dashboard_direct_match(filters: DashboardFilters) -> dict[str, Any]:
    """
    Build an index-friendly query for documents created by
    import_csv_to_mongo.py.
    """
    match: dict[str, Any] = {}

    if filters.start_date or filters.end_date:
        date_filter: dict[str, datetime] = {}

        if filters.start_date:
            date_filter["$gte"] = filters.start_date

        if filters.end_date:
            date_filter["$lte"] = filters.end_date.replace(
                hour=23,
                minute=59,
                second=59,
                microsecond=999999,
            )

        match["transaction_date"] = date_filter

    if filters.category:
        # The dashboard selector supplies an exact category value.
        match["category"] = filters.category

    if filters.product:
        # The dashboard selector supplies an exact product value.
        match["product_name"] = filters.product

    return match


async def _get_total_stock(filters: DashboardFilters) -> int:
    inventory = get_database()[
        os.getenv("MONGODB_INVENTORY_COLLECTION", "inventory")
    ]

    match: dict[str, Any] = {}

    if filters.category:
        match["category"] = filters.category

    if filters.product:
        match["product_name"] = filters.product

    pipeline: list[dict[str, Any]] = []

    if match:
        pipeline.append({"$match": match})

    pipeline.extend(
        [
            {
                "$group": {
                    "_id": None,
                    "total": {
                        "$sum": {
                            "$convert": {
                                "input": {
                                    "$ifNull": [
                                        "$current_stock",
                                        "$stock_quantity",
                                    ]
                                },
                                "to": "int",
                                "onError": 0,
                                "onNull": 0,
                            }
                        }
                    },
                }
            }
        ]
    )

    result = await inventory.aggregate(pipeline).to_list(length=1)
    return int(result[0]["total"]) if result else 0


async def get_dashboard_data(
    filters: DashboardFilters,
    top_limit: int = 10,
    recent_limit: int = 10,
) -> DashboardDataResponse:
    # ── Check cache ─────────────────────────────────────────────────
    cache_key = _dashboard_cache_key(filters, top_limit, recent_limit)
    now = time.monotonic()
    cached = _dashboard_data_cache.get(cache_key)
    if cached and now - cached[0] < DASHBOARD_CACHE_SECONDS:
        return cached[1]

    collection = get_sales_collection()
    match = _dashboard_direct_match(filters)

    pipeline: list[dict[str, Any]] = []

    # This match happens first, allowing MongoDB to use the new indexes.
    if match:
        pipeline.append({"$match": match})

    pipeline.extend(
        [
            {
                "$project": {
                    "_id": 0,
                    "order_id": {
                        "$toString": {
                            "$ifNull": [
                                "$order_id",
                                "$transaction_id",
                            ]
                        }
                    },
                    "transaction_date": 1,
                    "product_name": {
                        "$ifNull": ["$product_name", "Unknown"]
                    },
                    "category": {
                        "$ifNull": ["$category", "Uncategorized"]
                    },
                    "quantity": {
                        "$convert": {
                            "input": {"$ifNull": ["$quantity", 0]},
                            "to": "int",
                            "onError": 0,
                            "onNull": 0,
                        }
                    },
                }
            },
            {
                "$facet": {
                    "summary": [
                        {
                            "$group": {
                                "_id": None,
                                "total_sales": {"$sum": "$quantity"},
                                "order_ids": {"$addToSet": "$order_id"},
                            }
                        },
                        {
                            "$project": {
                                "_id": 0,
                                "total_sales": 1,
                                "total_orders": {"$size": "$order_ids"},
                            }
                        },
                    ],
                    "sales_over_time": [
                        {
                            "$group": {
                                "_id": {
                                    "$dateToString": {
                                        "format": "%Y-%m-%d",
                                        "date": "$transaction_date",
                                    }
                                },
                                "value": {"$sum": "$quantity"},
                            }
                        },
                        {"$sort": {"_id": 1}},
                    ],
                    "sales_by_category": [
                        {
                            "$group": {
                                "_id": "$category",
                                "value": {"$sum": "$quantity"},
                            }
                        },
                        {"$sort": {"value": -1, "_id": 1}},
                    ],
                    "top_products": [
                        {
                            "$group": {
                                "_id": {
                                    "product_name": "$product_name",
                                    "category": "$category",
                                },
                                "quantity_sold": {"$sum": "$quantity"},
                            }
                        },
                        {
                            "$sort": {
                                "quantity_sold": -1,
                                "_id.product_name": 1,
                            }
                        },
                        {"$limit": top_limit},
                    ],
                    "recent_sales": [
                        {"$sort": {"transaction_date": -1}},
                        {"$limit": recent_limit},
                    ],
                }
            },
        ]
    )

    aggregation_task = collection.aggregate(pipeline).to_list(length=1)
    stock_task = _get_total_stock(filters)

    aggregation_result, total_stock = await asyncio.gather(
        aggregation_task,
        stock_task,
    )

    data = aggregation_result[0] if aggregation_result else {}

    summary_rows = data.get("summary", [])
    summary_row = summary_rows[0] if summary_rows else {}

    time_rows = data.get("sales_over_time", [])
    category_rows = data.get("sales_by_category", [])
    top_rows = data.get("top_products", [])
    recent_rows = data.get("recent_sales", [])

    result = DashboardDataResponse(
        summary=DashboardSummary(
            total_sales=int(summary_row.get("total_sales", 0)),
            total_orders=int(summary_row.get("total_orders", 0)),
            total_stocks=total_stock,
        ),
        sales_over_time=TimeSeriesResponse(
            labels=[str(row["_id"]) for row in time_rows],
            values=[float(row["value"]) for row in time_rows],
        ),
        sales_by_category=CategorySalesResponse(
            categories=[str(row["_id"]) for row in category_rows],
            sales_units=[int(row["value"]) for row in category_rows],
            items=[
                CategorySalesItem(
                    category=str(row["_id"]),
                    sales_units=int(row["value"]),
                )
                for row in category_rows
            ],
        ),
        top_products=TopProductsResponse(
            products=[
                TopProductItem(
                    product_name=str(row["_id"]["product_name"]),
                    category=str(row["_id"]["category"]),
                    quantity_sold=int(row["quantity_sold"]),
                )
                for row in top_rows
            ]
        ),
        recent_sales=RecentSalesResponse(
            sales=[
                RecentSaleItem(
                    order_id=str(row.get("order_id", "N/A")),
                    date=(
                        row["transaction_date"].isoformat()
                        if hasattr(
                            row.get("transaction_date"),
                            "isoformat",
                        )
                        else str(row.get("transaction_date", ""))
                    ),
                    product=str(row.get("product_name", "Unknown")),
                    category=str(
                        row.get("category", "Uncategorized")
                    ),
                    quantity=int(row.get("quantity", 0)),
                )
                for row in recent_rows
            ]
        ),
    )

    # ── Store in cache ──────────────────────────────────────────────
    if len(_dashboard_data_cache) >= MAX_DASHBOARD_CACHE_ENTRIES:
        oldest = min(_dashboard_data_cache, key=lambda k: _dashboard_data_cache[k][0])
        del _dashboard_data_cache[oldest]
    _dashboard_data_cache[cache_key] = (time.monotonic(), result)

    return result
