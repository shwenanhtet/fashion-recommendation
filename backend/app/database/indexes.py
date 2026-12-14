import os

from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING, IndexModel


async def ensure_indexes(database: AsyncIOMotorDatabase) -> None:
    transactions = database[
        os.getenv("MONGODB_COLLECTION", "transactions")
    ]
    inventory = database[
        os.getenv("MONGODB_INVENTORY_COLLECTION", "inventory")
    ]
    trends = database[
        os.getenv("MONGODB_TRENDS_COLLECTION", "product_trends")
    ]
    stock_movements = database[
        os.getenv(
            "MONGODB_STOCK_MOVEMENTS_COLLECTION",
            "stock_movements",
        )
    ]

    # This legacy index made the name alone unique. Product variants now use
    # name + size + color, so remove it before creating the compound index.
    inventory_indexes = await inventory.index_information()
    if "inventory_product_name_key_unique" in inventory_indexes:
        await inventory.drop_index("inventory_product_name_key_unique")

    await transactions.create_indexes(
        [
            IndexModel(
                [("transaction_date", DESCENDING)],
                name="transaction_date_desc",
            ),
            IndexModel(
                [
                    ("category", ASCENDING),
                    ("transaction_date", DESCENDING),
                ],
                name="category_transaction_date",
            ),
            IndexModel(
                [
                    ("product_name", ASCENDING),
                    ("transaction_date", DESCENDING),
                ],
                name="product_transaction_date",
            ),
            IndexModel(
                [
                    ("p_id", ASCENDING),
                    ("transaction_date", DESCENDING),
                ],
                name="product_id_transaction_date",
            ),
            IndexModel(
                [
                    ("city", ASCENDING),
                    ("transaction_date", DESCENDING),
                ],
                name="city_transaction_date",
            ),
        ]
    )

    await inventory.create_indexes(
        [
            IndexModel(
                [("p_id", ASCENDING)],
                name="inventory_product_id",
            ),
            IndexModel(
                [
                    ("category", ASCENDING),
                    ("product_name", ASCENDING),
                ],
                name="inventory_category_product",
            ),
            IndexModel(
                [
                    ("product_name_key", ASCENDING),
                    ("size_key", ASCENDING),
                    ("color_key", ASCENDING),
                ],
                name="inventory_product_variant_unique",
                unique=True,
                partialFilterExpression={
                    "product_name_key": {"$type": "string"},
                    "size_key": {"$type": "string"},
                    "color_key": {"$type": "string"},
                },
            ),
        ]
    )

    await trends.create_indexes(
        [
            IndexModel(
                [
                    ("product_name", ASCENDING),
                    ("date", DESCENDING),
                ],
                name="trend_product_date",
            ),
            IndexModel(
                [
                    ("region", ASCENDING),
                    ("date", DESCENDING),
                ],
                name="trend_region_date",
            ),
        ]
    )

    await stock_movements.create_indexes(
        [
            IndexModel(
                [("movement_date", DESCENDING)],
                name="movement_date_desc",
            ),
            IndexModel(
                [
                    ("p_id", ASCENDING),
                    ("movement_date", DESCENDING),
                ],
                name="movement_product_date",
            ),
        ]
    )
