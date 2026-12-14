import argparse
import asyncio
import csv
import os
from datetime import datetime
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ReplaceOne


PROJECT_DIR = Path(__file__).resolve().parents[2]
ROOT_ENV_FILE = PROJECT_DIR / ".env"
ENV_DIR_FILE = PROJECT_DIR / "env" / ".env"
load_dotenv(ROOT_ENV_FILE if ROOT_ENV_FILE.exists() else ENV_DIR_FILE)


def _env(name: str, default: str) -> str:
    return os.getenv(name, default)


def _parse_datetime(value: str) -> datetime | None:
    cleaned = (value or "").strip()
    if not cleaned:
        return None
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(cleaned, fmt)
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
    except ValueError:
        return None


def _to_int(value: Any) -> int:
    try:
        return int(float(str(value).strip() or 0))
    except (TypeError, ValueError):
        return 0


def _to_float(value: Any) -> float:
    try:
        return float(str(value).strip() or 0)
    except (TypeError, ValueError):
        return 0.0


def _read_csv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def _inventory_documents(rows: list[dict[str, str]]) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    documents: list[dict[str, Any]] = []
    by_product_id: dict[str, dict[str, Any]] = {}
    for row in rows:
        product_id = row["p_id"].strip()
        document = {
            "p_id": product_id,
            "product_id": product_id,
            "product_name": row["product_name"].strip(),
            "category": row["category"].strip(),
            "subcategory": row["subcategory"].strip(),
            "size": row["size"].strip(),
            "color": row["color"].strip(),
            "cost_price": _to_int(row["cost_price"]),
            "product_cost": _to_int(row["cost_price"]),
            "selling_price": _to_int(row["selling_price"]),
            "price": _to_int(row["selling_price"]),
            "current_stock": _to_int(row["current_stock"]),
            "stock_quantity": _to_int(row["current_stock"]),
            "reorder_level": _to_int(row["reorder_level"]),
        }
        documents.append(document)
        by_product_id[product_id] = document
    return documents, by_product_id


def _transaction_documents(rows: list[dict[str, str]], inventory_by_id: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    documents: list[dict[str, Any]] = []
    for row in rows:
        product_id = row["p_id"].strip()
        inventory = inventory_by_id.get(product_id, {})
        quantity = _to_int(row["quantity"])
        unit_price = _to_int(row["unit_price"])
        total_amount = _to_int(row["total_amount"])
        cost_price = _to_int(inventory.get("cost_price"))
        transaction_date = _parse_datetime(row["transaction_date"])
        document = {
            "transaction_id": row["transaction_id"].strip(),
            "order_id": row["transaction_id"].strip(),
            "transaction_date": transaction_date,
            "date": transaction_date,
            "p_id": product_id,
            "product_name": str(inventory.get("product_name", "")).strip(),
            "category": str(inventory.get("category", "")).strip(),
            "quantity": quantity,
            "unit_price": unit_price,
            "price": unit_price,
            "discount": _to_int(row["discount"]),
            "total_amount": total_amount,
            "revenue": total_amount,
            "cost": cost_price,
            "product_cost": cost_price,
            "city": row["city"].strip(),
            "sale_channel": row["sale_channel"].strip(),
            "payment_method": row["payment_method"].strip(),
        }
        documents.append(document)
    return documents


def _stock_movement_documents(rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    documents: list[dict[str, Any]] = []
    for row in rows:
        documents.append(
            {
                "movement_id": row["movement_id"].strip(),
                "movement_date": _parse_datetime(row["movement_date"]),
                "p_id": row["p_id"].strip(),
                "movement_type": row["movement_type"].strip(),
                "quantity_change": _to_int(row["quantity_change"]),
                "stock_before": _to_int(row["stock_before"]),
                "reference_id": row["reference_id"].strip(),
                "stock_after": _to_int(row["stock_after"]),
            }
        )
    return documents


def _trend_documents(rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    documents: list[dict[str, Any]] = []
    for row in rows:
        documents.append(
            {
                "trend_id": row["trend_id"].strip(),
                "product_name": row["product_name"].strip(),
                "date": _parse_datetime(row["date"]),
                "region": row["region"].strip(),
                "trend_score": _to_int(row["trend_score"]),
                "source": row["source"].strip(),
            }
        )
    return documents


async def _upsert_documents(collection, documents: list[dict[str, Any]], key_field: str) -> dict[str, int]:
    if not documents:
        return {"matched": 0, "modified": 0, "upserted": 0}
    operations = [ReplaceOne({key_field: document[key_field]}, document, upsert=True) for document in documents]
    result = await collection.bulk_write(operations, ordered=False)
    return {
        "matched": result.matched_count,
        "modified": result.modified_count,
        "upserted": len(result.upserted_ids),
    }


async def import_csv_files(
    *,
    inventory_csv: Path,
    transactions_csv: Path,
    stock_movements_csv: Path,
    trends_csv: Path,
) -> None:
    client = AsyncIOMotorClient(_env("MONGODB_URI", "mongodb://localhost:27017"))
    database = client[_env("MONGODB_DB", "fashion_warehouse_db")]
    try:
        inventory_docs, inventory_by_id = _inventory_documents(_read_csv(inventory_csv))
        transaction_docs = _transaction_documents(_read_csv(transactions_csv), inventory_by_id)
        stock_movement_docs = _stock_movement_documents(_read_csv(stock_movements_csv))
        trend_docs = _trend_documents(_read_csv(trends_csv))

        inventory_result = await _upsert_documents(
            database[_env("MONGODB_INVENTORY_COLLECTION", "inventory")],
            inventory_docs,
            "p_id",
        )
        transaction_result = await _upsert_documents(
            database[_env("MONGODB_COLLECTION", "transactions")],
            transaction_docs,
            "transaction_id",
        )
        stock_movement_result = await _upsert_documents(
            database[_env("MONGODB_STOCK_MOVEMENTS_COLLECTION", "stock_movements")],
            stock_movement_docs,
            "movement_id",
        )
        trend_result = await _upsert_documents(
            database[_env("MONGODB_TRENDS_COLLECTION", "product_trends")],
            trend_docs,
            "trend_id",
        )

        print(f"Inventory: {len(inventory_docs)} rows processed, {inventory_result['upserted']} inserted, {inventory_result['matched']} matched.")
        print(f"Transactions: {len(transaction_docs)} rows processed, {transaction_result['upserted']} inserted, {transaction_result['matched']} matched.")
        print(f"Stock movements: {len(stock_movement_docs)} rows processed, {stock_movement_result['upserted']} inserted, {stock_movement_result['matched']} matched.")
        print(f"Product trends: {len(trend_docs)} rows processed, {trend_result['upserted']} inserted, {trend_result['matched']} matched.")
    finally:
        client.close()


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Import fashion warehouse CSV files into MongoDB Atlas.")
    parser.add_argument("--inventory", required=True, type=Path, help="Path to the inventory CSV file.")
    parser.add_argument("--transactions", required=True, type=Path, help="Path to the transactions CSV file.")
    parser.add_argument("--stock-movements", required=True, type=Path, help="Path to the stock movements CSV file.")
    parser.add_argument("--trends", required=True, type=Path, help="Path to the product trends CSV file.")
    return parser


def main() -> None:
    args = _build_parser().parse_args()
    asyncio.run(
        import_csv_files(
            inventory_csv=args.inventory.expanduser().resolve(),
            transactions_csv=args.transactions.expanduser().resolve(),
            stock_movements_csv=args.stock_movements.expanduser().resolve(),
            trends_csv=args.trends.expanduser().resolve(),
        )
    )


if __name__ == "__main__":
    main()
