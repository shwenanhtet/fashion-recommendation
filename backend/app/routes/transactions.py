import os
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from bson import ObjectId
from bson.errors import InvalidId
from pymongo import ReturnDocument

from app.database.mongodb import get_database
from app.dependencies.auth import get_current_admin
from app.services import dashboard_service


router = APIRouter(
    prefix="/api/transactions",
    tags=["Transactions"],
    dependencies=[Depends(get_current_admin)],
)


def _collection(env_name: str, default: str):
    return get_database()[os.getenv(env_name, default)]


def _transactions_collection():
    return _collection("MONGODB_COLLECTION", "transactions")


def _inventory_collection():
    return _collection("MONGODB_INVENTORY_COLLECTION", "inventory")


def _stock_movements_collection():
    return _collection("MONGODB_STOCK_MOVEMENTS_COLLECTION", "stock_movements")


def _counters_collection():
    return _collection("MONGODB_COUNTERS_COLLECTION", "counters")


async def _next_transaction_id() -> str:
    # Only numeric IDs in the established TXN-2000 format participate in the
    # sequence; older random hexadecimal IDs are intentionally ignored.
    latest = await _transactions_collection().aggregate(
        [
            {"$match": {"transaction_id": {"$regex": r"^TXN-[0-9]+$"}}},
            {
                "$project": {
                    "sequence": {
                        "$convert": {
                            "input": {
                                "$replaceOne": {
                                    "input": "$transaction_id",
                                    "find": "TXN-",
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
        {"_id": "transaction_id"},
        {"$max": {"sequence": latest_number}},
        upsert=True,
    )
    counter = await counters.find_one_and_update(
        {"_id": "transaction_id"},
        {"$inc": {"sequence": 1}},
        return_document=ReturnDocument.AFTER,
    )
    return f"TXN-{int(counter['sequence'])}"


class TransactionCreate(BaseModel):
    p_id: str = Field(min_length=1)
    inventory_id: str | None = None
    quantity: int = Field(ge=1)
    city: str = Field(min_length=1, max_length=100)
    sale_channel: Literal["Online", "Store"]
    payment_method: Literal[
        "Cash on Delivery",
        "KBZPay",
        "WavePay",
        "AYA Pay",
        "CB Pay",
    ]


def _money(value: Decimal) -> float:
    return float(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


@router.get("/catalog")
async def transaction_catalog():
    inventory = _inventory_collection()
    transactions = _transactions_collection()
    products = await inventory.find(
        {"category": {"$ne": "bottom"}},
        {
            "_id": 1,
            "p_id": 1,
            "product_id": 1,
            "product_name": 1,
            "category": 1,
            "subcategory": 1,
            "size": 1,
            "color": 1,
            "selling_price": 1,
            "price": 1,
            "current_stock": 1,
            "stock_quantity": 1,
        },
    ).sort("product_name", 1).to_list(length=None)
    for product in products:
        product["inventory_id"] = str(product.pop("_id"))
    cities = sorted(
        {str(city).strip() for city in await transactions.distinct("city") if str(city).strip()},
        key=str.casefold,
    )
    return {"products": products, "cities": cities}


@router.get("")
async def transaction_history(limit: int = Query(100, ge=1, le=500)):
    transactions = await _transactions_collection().find(
        {}, {"_id": 0}
    ).sort("transaction_date", -1).limit(limit).to_list(length=limit)
    product_ids = {row.get("p_id") for row in transactions if row.get("p_id")}
    products = await _inventory_collection().find(
        {"p_id": {"$in": list(product_ids)}},
        {"_id": 0, "p_id": 1, "product_name": 1, "size": 1, "color": 1},
    ).to_list(length=None)
    products_by_id = {product.get("p_id"): product for product in products}

    for transaction in transactions:
        product = products_by_id.get(transaction.get("p_id"), {})
        transaction["product_name"] = product.get("product_name", "")
        transaction["size"] = product.get("size", "")
        transaction["color"] = product.get("color", "")
    return transactions


@router.post("")
async def add_transaction(payload: TransactionCreate):
    inventory = _inventory_collection()
    transactions = _transactions_collection()
    stock_movements = _stock_movements_collection()
    city = payload.city.strip()
    if not city:
        raise HTTPException(status_code=422, detail="City is required.")

    if payload.inventory_id:
        try:
            product_identity = {
                "_id": ObjectId(payload.inventory_id),
                "$or": [{"p_id": payload.p_id}, {"product_id": payload.p_id}],
            }
        except InvalidId as exc:
            raise HTTPException(status_code=422, detail="Invalid product selection.") from exc
    else:
        product_identity = {
            "$or": [{"p_id": payload.p_id}, {"product_id": payload.p_id}]
        }

    # Decrementing with the stock condition in the same operation prevents two
    # simultaneous sales from both consuming the same remaining units.
    product = await inventory.find_one_and_update(
        {**product_identity, "current_stock": {"$gte": payload.quantity}},
        {"$inc": {"current_stock": -payload.quantity, "stock_quantity": -payload.quantity}},
        return_document=ReturnDocument.BEFORE,
    )
    if not product:
        exists = await inventory.find_one(
            product_identity,
            {"_id": 1, "current_stock": 1},
        )
        if not exists:
            raise HTTPException(status_code=404, detail="Selected product was not found.")
        raise HTTPException(status_code=409, detail="Insufficient stock for this transaction.")

    unit_price = Decimal(str(product.get("selling_price", product.get("price", 0)) or 0))
    total_amount = _money(unit_price * payload.quantity)
    transaction_id = await _next_transaction_id()
    transaction_date = datetime.now(timezone.utc)
    document = {
        "transaction_id": transaction_id,
        "transaction_date": transaction_date,
        "p_id": product.get("p_id", payload.p_id),
        "product_id": product.get("product_id", product.get("p_id", payload.p_id)),
        "product_name": product.get("product_name", ""),
        "category": product.get("category", ""),
        "subcategory": product.get("subcategory", ""),
        "size": product.get("size", ""),
        "color": product.get("color", ""),
        "quantity": payload.quantity,
        "unit_price": _money(unit_price),
        "total_amount": total_amount,
        "city": city,
        "sale_channel": payload.sale_channel,
        "payment_method": payload.payment_method,
    }

    try:
        await transactions.insert_one(document)
        dashboard_service.invalidate_dashboard_cache()
    except Exception:
        await inventory.update_one(
            {"_id": product["_id"]},
            {"$inc": {"current_stock": payload.quantity, "stock_quantity": payload.quantity}},
        )
        raise

    stock_after = int(product.get("current_stock", 0)) - payload.quantity
    await stock_movements.insert_one(
        {
            "movement_id": f"SM-{transaction_id}",
            "movement_date": transaction_date,
            "p_id": document["p_id"],
            "movement_type": "SALE",
            "quantity_change": -payload.quantity,
            "stock_before": int(product.get("current_stock", 0)),
            "stock_after": stock_after,
            "reference_id": transaction_id,
        }
    )

    return {
        "message": "Transaction saved successfully.",
        "transaction_id": transaction_id,
        "transaction_date": transaction_date,
        "unit_price": document["unit_price"],
        "total_amount": total_amount,
    }
