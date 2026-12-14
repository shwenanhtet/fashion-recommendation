import os
import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError
from pymongo import ReturnDocument

from app.database.mongodb import get_database
from app.dependencies.auth import get_current_admin


router = APIRouter(
    prefix="/api/products",
    tags=["Products"],
    dependencies=[Depends(get_current_admin)],
)


def _inventory_collection():
    return get_database()[
        os.getenv("MONGODB_INVENTORY_COLLECTION", "inventory")
    ]


def _stock_movements_collection():
    return get_database()[
        os.getenv(
            "MONGODB_STOCK_MOVEMENTS_COLLECTION",
            "stock_movements",
        )
    ]


def _counters_collection():
    return get_database()[os.getenv("MONGODB_COUNTERS_COLLECTION", "counters")]


def _clean_text(value: str | None) -> str:
    return (value or "").strip()


def _normalize_product_name(value: str) -> str:
    return " ".join(_clean_text(value).split())


def _product_name_key(value: str) -> str:
    """Return a canonical, case-insensitive product identity component."""
    return _normalize_product_name(value).casefold()


def _variant_key(value: str | None) -> str:
    return " ".join(_clean_text(value).split()).casefold()


def _duplicate_variant_query(product_name: str, size: str, color: str) -> dict:
    return {
        "product_name": {
            "$regex": f"^{re.escape(product_name)}$",
            "$options": "i",
        },
        "size": {"$regex": f"^{re.escape(size)}$", "$options": "i"},
        "color": {"$regex": f"^{re.escape(color)}$", "$options": "i"},
    }


async def _next_product_id() -> str:
    inventory = _inventory_collection()
    latest = await inventory.aggregate(
        [
            {"$match": {"p_id": {"$regex": r"^P-[0-9]+$"}}},
            {
                "$project": {
                    "sequence": {
                        "$convert": {
                            "input": {
                                "$replaceOne": {
                                    "input": "$p_id",
                                    "find": "P-",
                                    "replacement": "",
                                }
                            },
                            "to": "long",
                            "onError": 0,
                            "onNull": 0,
                        }
                    }
                }
            },
            {"$sort": {"sequence": -1}},
            {"$limit": 1},
        ]
    ).to_list(length=1)
    latest_number = int(latest[0]["sequence"]) if latest else 0
    counters = _counters_collection()
    await counters.update_one(
        {"_id": "product_id"},
        {"$max": {"sequence": latest_number}},
        upsert=True,
    )
    counter = await counters.find_one_and_update(
        {"_id": "product_id"},
        {"$inc": {"sequence": 1}},
        return_document=ReturnDocument.AFTER,
    )
    return f"P-{int(counter['sequence']):04d}"


class ProductWrite(BaseModel):
    product_name: str = Field(min_length=1)
    selling_price: float = Field(ge=0)
    cost_price: float = Field(ge=0)
    current_stock: int = Field(ge=0)
    reorder_level: int = Field(ge=0)
    category: str = Field(min_length=1)
    subcategory: str = Field(min_length=1)
    size: str = ""
    color: str = ""


ProductCreate = ProductWrite


async def _validated_values(product: ProductWrite) -> dict:
    inventory = _inventory_collection()
    product_name = _normalize_product_name(product.product_name)
    category = _clean_text(product.category)
    subcategory = _clean_text(product.subcategory)

    if not product_name:
        raise HTTPException(status_code=422, detail="Product name is required.")
    if not category:
        raise HTTPException(status_code=422, detail="Category is required.")
    if not subcategory:
        raise HTTPException(status_code=422, detail="Subcategory is required.")

    if not await inventory.find_one({"category": category}, {"_id": 1}):
        raise HTTPException(
            status_code=400,
            detail="Selected category does not exist in the database.",
        )
    if not await inventory.find_one(
        {"category": category, "subcategory": subcategory}, {"_id": 1}
    ):
        raise HTTPException(
            status_code=400,
            detail="Selected subcategory does not exist for this category.",
        )

    return {
        "product_name": product_name,
        "product_name_key": _product_name_key(product_name),
        "category": category,
        "subcategory": subcategory,
        "size": _clean_text(product.size),
        "color": _clean_text(product.color),
        "size_key": _variant_key(product.size),
        "color_key": _variant_key(product.color),
        "cost_price": product.cost_price,
        "product_cost": product.cost_price,
        "selling_price": product.selling_price,
        "price": product.selling_price,
        "current_stock": product.current_stock,
        "stock_quantity": product.current_stock,
        "reorder_level": product.reorder_level,
    }


@router.get("")
async def get_products():
    inventory = _inventory_collection()
    products = await inventory.find({}, {"_id": 0}).sort("product_name", 1).to_list(length=None)
    return products


@router.get("/catalog")
async def get_product_catalog():
    inventory = _inventory_collection()
    categories = await inventory.distinct("category")
    cleaned_categories = sorted(
        {_clean_text(category) for category in categories if _clean_text(category)},
        key=str.casefold,
    )

    category_map: dict[str, list[str]] = {}
    for category in cleaned_categories:
        subcategories = await inventory.distinct(
            "subcategory",
            {"category": category},
        )
        category_map[category] = sorted(
            {
                _clean_text(subcategory)
                for subcategory in subcategories
                if _clean_text(subcategory)
            },
            key=str.casefold,
        )

    return {
        "categories": cleaned_categories,
        "subcategories_by_category": category_map,
    }


@router.get("/{product_id}")
async def get_product(product_id: str):
    product = await _inventory_collection().find_one(
        {"$or": [{"p_id": product_id}, {"product_id": product_id}]},
        {"_id": 0},
    )
    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")
    return product


@router.post("")
@router.post("/add")
async def add_product(product: ProductWrite):
    inventory = _inventory_collection()
    stock_movements = _stock_movements_collection()

    values = await _validated_values(product)
    product_name = values["product_name"]

    existing = await inventory.find_one(
        _duplicate_variant_query(product_name, values["size"], values["color"]),
        {"_id": 1, "p_id": 1},
    )
    if existing:
        raise HTTPException(
            status_code=409,
            detail="A product with the same name, size, and color already exists.",
        )

    p_id = await _next_product_id()
    now = datetime.now(timezone.utc)
    document = {
        "p_id": p_id,
        "product_id": p_id,
        **values,
        "created_at": now,
        "updated_at": now,
    }
    try:
        await inventory.insert_one(document)
    except DuplicateKeyError as exc:
        # The unique index closes the race between the lookup above and insert.
        raise HTTPException(
            status_code=409,
            detail="A product with the same name, size, and color already exists.",
        ) from exc

    await stock_movements.insert_one(
        {
            "movement_id": f"SM-{p_id}",
            "movement_date": now,
            "p_id": p_id,
            "movement_type": "INITIAL STOCK",
            "quantity_change": product.current_stock,
            "stock_before": 0,
            "stock_after": product.current_stock,
            "reference_id": p_id,
        }
    )

    return {
        "message": "Product added successfully.",
        "p_id": p_id,
    }


@router.put("/{product_id}")
async def update_product(product_id: str, product: ProductWrite):
    inventory = _inventory_collection()
    stock_movements = _stock_movements_collection()
    lookup = {"$or": [{"p_id": product_id}, {"product_id": product_id}]}
    current = await inventory.find_one(lookup)
    if not current:
        raise HTTPException(status_code=404, detail="Product not found.")

    values = await _validated_values(product)
    duplicate_query = _duplicate_variant_query(
        values["product_name"], values["size"], values["color"]
    )
    duplicate_query["_id"] = {"$ne": current["_id"]}
    duplicate = await inventory.find_one(duplicate_query, {"_id": 1})
    if duplicate:
        raise HTTPException(
            status_code=409,
            detail="A product with the same name, size, and color already exists.",
        )

    now = datetime.now(timezone.utc)
    values["updated_at"] = now
    try:
        await inventory.update_one({"_id": current["_id"]}, {"$set": values})
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=409,
            detail="A product with the same name, size, and color already exists.",
        ) from exc

    old_stock = int(current.get("current_stock", current.get("stock_quantity", 0)) or 0)
    if old_stock != product.current_stock:
        await stock_movements.insert_one(
            {
                "movement_id": f"SM-EDIT-{product_id}-{now.timestamp():.6f}",
                "movement_date": now,
                "p_id": current.get("p_id", product_id),
                "movement_type": "STOCK ADJUSTMENT",
                "quantity_change": product.current_stock - old_stock,
                "stock_before": old_stock,
                "stock_after": product.current_stock,
                "reference_id": product_id,
            }
        )

    return {"message": "Product updated successfully.", "p_id": product_id}
