import os
from typing import Any

from app.database.mongodb import get_database
from app.models.product_analysis_models import (
    CategoryAnalysis,
    ProductSalesAnalysis,
    StockAnalysis,
    StockMovement,
    StockStatus,
)


def _money(value: float) -> float:
    return round(value + 1e-12, 2)


def _stock_status(quantity: int) -> StockStatus:
    if quantity <= 0:
        return StockStatus.OUT_OF_STOCK

    if quantity <= 10:
        return StockStatus.LOW_STOCK

    return StockStatus.NORMAL


def _transactions_collection():
    database = get_database()
    return database[
        os.getenv("MONGODB_COLLECTION", "transactions")
    ]


def _inventory_collection():
    database = get_database()
    return database[
        os.getenv("MONGODB_INVENTORY_COLLECTION", "inventory")
    ]


async def get_ranked_products(
    *,
    descending: bool,
    limit: int,
    category: str | None,
) -> list[ProductSalesAnalysis]:
    match: dict[str, Any] = {}

    if category:
        match["category"] = category

    pipeline: list[dict[str, Any]] = []

    if match:
        pipeline.append({"$match": match})

    pipeline.extend(
        [
            {
                "$group": {
                    "_id": {
                        "p_id": "$p_id",
                        "product_name": "$product_name",
                        "category": "$category",
                    },
                    "quantity_sold": {
                        "$sum": {
                            "$convert": {
                                "input": "$quantity",
                                "to": "int",
                                "onError": 0,
                                "onNull": 0,
                            }
                        }
                    },
                    "revenue": {
                        "$sum": {
                            "$convert": {
                                "input": {
                                    "$ifNull": [
                                        "$total_amount",
                                        {
                                            "$multiply": [
                                                {
                                                    "$convert": {
                                                        "input": "$quantity",
                                                        "to": "double",
                                                        "onError": 0,
                                                        "onNull": 0,
                                                    }
                                                },
                                                {
                                                    "$convert": {
                                                        "input": "$unit_price",
                                                        "to": "double",
                                                        "onError": 0,
                                                        "onNull": 0,
                                                    }
                                                },
                                            ]
                                        },
                                    ]
                                },
                                "to": "double",
                                "onError": 0,
                                "onNull": 0,
                            }
                        }
                    },
                    "profit": {
                        "$sum": {
                            "$convert": {
                                "input": {
                                    "$ifNull": [
                                        "$profit",
                                        {
                                            "$subtract": [
                                                {
                                                    "$ifNull": [
                                                        "$total_amount",
                                                        0,
                                                    ]
                                                },
                                                {
                                                    "$multiply": [
                                                        {
                                                            "$ifNull": [
                                                                "$quantity",
                                                                0,
                                                            ]
                                                        },
                                                        {
                                                            "$ifNull": [
                                                                "$cost_price",
                                                                0,
                                                            ]
                                                        },
                                                    ]
                                                },
                                            ]
                                        },
                                    ]
                                },
                                "to": "double",
                                "onError": 0,
                                "onNull": 0,
                            }
                        }
                    },
                }
            },
            {
                "$sort": {
                    "quantity_sold": -1 if descending else 1,
                    "_id.product_name": 1,
                }
            },
            {"$limit": limit},
        ]
    )

    documents = await _transactions_collection().aggregate(
        pipeline
    ).to_list(length=limit)

    return [
        ProductSalesAnalysis(
            rank=index,
            product_id=str(
                document["_id"].get("p_id")
                or index
            ),
            product_name=str(
                document["_id"].get("product_name")
                or "Unknown"
            ),
            category=str(
                document["_id"].get("category")
                or "Uncategorized"
            ),
            quantity_sold=int(
                document.get("quantity_sold", 0)
            ),
            revenue=_money(
                float(document.get("revenue", 0))
            ),
            profit=_money(
                float(document.get("profit", 0))
            ),
        )
        for index, document in enumerate(documents, start=1)
    ]


async def get_category_analysis(
    category: str | None,
) -> list[CategoryAnalysis]:
    match: dict[str, Any] = {}

    if category:
        match["category"] = category

    pipeline: list[dict[str, Any]] = []

    if match:
        pipeline.append({"$match": match})

    pipeline.extend(
        [
            {
                "$group": {
                    "_id": {
                        "category": "$category",
                        "product_name": "$product_name",
                    },
                    "quantity_sold": {
                        "$sum": {
                            "$convert": {
                                "input": "$quantity",
                                "to": "int",
                                "onError": 0,
                                "onNull": 0,
                            }
                        }
                    },
                    "revenue": {
                        "$sum": {
                            "$convert": {
                                "input": {
                                    "$ifNull": ["$total_amount", 0]
                                },
                                "to": "double",
                                "onError": 0,
                                "onNull": 0,
                            }
                        }
                    },
                    "profit": {
                        "$sum": {
                            "$convert": {
                                "input": {
                                    "$ifNull": ["$profit", 0]
                                },
                                "to": "double",
                                "onError": 0,
                                "onNull": 0,
                            }
                        }
                    },
                    "average_price": {
                        "$avg": {
                            "$convert": {
                                "input": {
                                    "$ifNull": [
                                        "$unit_price",
                                        "$price",
                                    ]
                                },
                                "to": "double",
                                "onError": 0,
                                "onNull": 0,
                            }
                        }
                    },
                }
            },
            {
                "$sort": {
                    "_id.category": 1,
                    "quantity_sold": -1,
                }
            },
            {
                "$group": {
                    "_id": "$_id.category",
                    "total_products": {"$sum": 1},
                    "total_quantity_sold": {
                        "$sum": "$quantity_sold"
                    },
                    "total_revenue": {"$sum": "$revenue"},
                    "total_profit": {"$sum": "$profit"},
                    "average_selling_price": {
                        "$avg": "$average_price"
                    },
                    "top_product_name": {
                        "$first": "$_id.product_name"
                    },
                    "top_product_quantity_sold": {
                        "$first": "$quantity_sold"
                    },
                }
            },
            {"$sort": {"total_revenue": -1}},
        ]
    )

    documents = await _transactions_collection().aggregate(
        pipeline
    ).to_list(length=None)

    return [
        CategoryAnalysis(
            category=str(
                document.get("_id") or "Uncategorized"
            ),
            total_products=int(
                document.get("total_products", 0)
            ),
            total_quantity_sold=int(
                document.get("total_quantity_sold", 0)
            ),
            total_revenue=_money(
                float(document.get("total_revenue", 0))
            ),
            total_profit=_money(
                float(document.get("total_profit", 0))
            ),
            average_selling_price=_money(
                float(
                    document.get(
                        "average_selling_price",
                        0,
                    )
                    or 0
                )
            ),
            top_product_name=str(
                document.get("top_product_name")
                or "Unknown"
            ),
            top_product_quantity_sold=int(
                document.get(
                    "top_product_quantity_sold",
                    0,
                )
            ),
        )
        for document in documents
    ]


async def _inventory_products(
    category: str | None = None,
    product: str | None = None,
) -> list[dict[str, Any]]:
    query: dict[str, Any] = {}

    if category:
        query["category"] = category

    if product:
        query["product_name"] = product

    projection = {
        "_id": 0,
        "p_id": 1,
        "product_id": 1,
        "product_name": 1,
        "name": 1,
        "category": 1,
        "current_stock": 1,
        "stock_quantity": 1,
        "selling_price": 1,
        "price": 1,
    }

    return await _inventory_collection().find(
        query,
        projection,
    ).to_list(length=None)


async def get_stock_analysis(
    category: str | None,
    status: StockStatus | None,
) -> list[StockAnalysis]:
    match: dict[str, Any] = {}
    if category:
        match["category"] = category

    pipeline: list[dict[str, Any]] = []
    if match:
        pipeline.append({"$match": match})
    pipeline.extend([
        {
            "$group": {
                "_id": {
                    "product_name": "$product_name",
                    "category": "$category",
                },
                "product_id": {"$first": {"$ifNull": ["$product_id", "$p_id"]}},
                "stock_quantity": {
                    "$sum": {
                        "$convert": {
                            "input": {"$ifNull": ["$stock_quantity", "$current_stock"]},
                            "to": "int",
                            "onError": 0,
                            "onNull": 0,
                        }
                    }
                },
                "selling_price": {
                    "$avg": {
                        "$convert": {
                            "input": {"$ifNull": ["$price", "$selling_price"]},
                            "to": "double",
                            "onError": 0,
                            "onNull": 0,
                        }
                    }
                },
            }
        },
        {
            "$addFields": {
                "stock_status": {
                    "$switch": {
                        "branches": [
                            {"case": {"$lte": ["$stock_quantity", 0]}, "then": "OUT_OF_STOCK"},
                            {"case": {"$lte": ["$stock_quantity", 10]}, "then": "LOW_STOCK"},
                        ],
                        "default": "NORMAL",
                    }
                }
            }
        },
    ])
    if status:
        pipeline.append({"$match": {"stock_status": status.value}})
    pipeline.append({"$sort": {"stock_quantity": 1, "product_id": 1}})

    documents = await _inventory_collection().aggregate(pipeline).to_list(length=None)
    return [
        StockAnalysis(
            product_id=str(document.get("product_id") or index),
            product_name=str(document.get("_id", {}).get("product_name") or "Unknown"),
            category=str(document.get("_id", {}).get("category") or "Uncategorized"),
            stock_quantity=int(document.get("stock_quantity", 0)),
            stock_status=StockStatus(document["stock_status"]),
            selling_price=_money(float(document.get("selling_price", 0) or 0)),
            inventory_value=_money(
                float(document.get("selling_price", 0) or 0)
                * int(document.get("stock_quantity", 0))
            ),
        )
        for index, document in enumerate(documents, start=1)
    ]


async def get_stock_movements(
    limit: int = 10,
) -> list[StockMovement]:
    collection = get_database()[
        os.getenv(
            "MONGODB_STOCK_MOVEMENTS_COLLECTION",
            "stock_movements",
        )
    ]

    pipeline = [
        {"$sort": {"movement_date": -1}},
        {"$limit": limit},
        {
            "$lookup": {
                "from": os.getenv(
                    "MONGODB_INVENTORY_COLLECTION",
                    "inventory",
                ),
                "localField": "p_id",
                "foreignField": "p_id",
                "as": "product",
            }
        },
        {
            "$unwind": {
                "path": "$product",
                "preserveNullAndEmptyArrays": True,
            }
        },
        {
            "$project": {
                "_id": 0,
                "movement_date": 1,
                "movement_type": 1,
                "quantity_change": 1,
                "stock_after": 1,
                "p_id": 1,
                "product_name": {
                    "$ifNull": [
                        "$product.product_name",
                        "$p_id",
                    ]
                },
            }
        },
    ]

    documents = await collection.aggregate(
        pipeline
    ).to_list(length=limit)

    return [
        StockMovement(
            date=(
                document["movement_date"].isoformat()
                if hasattr(
                    document.get("movement_date"),
                    "isoformat",
                )
                else str(
                    document.get("movement_date", "")
                )
            ),
            product_name=str(
                document.get("product_name", "Unknown")
            ),
            movement_type=str(
                document.get("movement_type", "Unknown")
            ),
            quantity_change=int(
                document.get("quantity_change", 0)
            ),
            stock_after=int(
                document.get("stock_after", 0)
            ),
        )
        for document in documents
    ]
