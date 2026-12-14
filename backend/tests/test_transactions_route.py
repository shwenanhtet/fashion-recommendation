import asyncio
from datetime import datetime, timezone

from fastapi import HTTPException

from app.routes import transactions as transactions_route


class FakeInventory:
    def __init__(self, product=None, existing=None):
        self.product = product
        self.existing = existing
        self.update_query = None
        self.update_operation = None

    async def find_one_and_update(self, query, operation, return_document=None):
        self.update_query = query
        self.update_operation = operation
        return self.product

    async def find_one(self, query, projection=None):
        return self.existing

    async def update_one(self, query, operation):
        self.rollback = (query, operation)


class FakeInsertCollection:
    def __init__(self):
        self.documents = []

    async def insert_one(self, document):
        self.documents.append(document)
        return {"inserted_id": len(self.documents)}


def payload(**changes):
    values = {
        "p_id": "P-0042",
        "inventory_id": "64f000000000000000000042",
        "quantity": 3,
        "city": "Yangon",
        "sale_channel": "Online",
        "payment_method": "KBZPay",
    }
    values.update(changes)
    return transactions_route.TransactionCreate(**values)


def test_transaction_uses_current_time_price_and_calculated_total(monkeypatch):
    inventory = FakeInventory(
        product={
            "_id": "mongo-id",
            "p_id": "P-0042",
            "selling_price": 12500,
            "current_stock": 20,
        }
    )
    transactions = FakeInsertCollection()
    movements = FakeInsertCollection()
    monkeypatch.setattr(transactions_route, "_inventory_collection", lambda: inventory)
    monkeypatch.setattr(transactions_route, "_transactions_collection", lambda: transactions)
    monkeypatch.setattr(transactions_route, "_stock_movements_collection", lambda: movements)
    async def next_transaction_id():
        return "TXN-2001"
    monkeypatch.setattr(transactions_route, "_next_transaction_id", next_transaction_id)
    before = datetime.now(timezone.utc)

    result = asyncio.run(transactions_route.add_transaction(payload()))
    after = datetime.now(timezone.utc)

    document = transactions.documents[0]
    assert before <= document["transaction_date"] <= after
    assert document["p_id"] == "P-0042"
    assert document["quantity"] == 3
    assert document["unit_price"] == 12500
    assert "discount" not in document
    assert document["total_amount"] == 37500
    assert document["city"] == "Yangon"
    assert document["sale_channel"] == "Online"
    assert document["payment_method"] == "KBZPay"
    assert result["transaction_id"] == "TXN-2001"
    assert result["total_amount"] == 37500

    assert str(inventory.update_query["_id"]) == "64f000000000000000000042"
    assert inventory.update_query["current_stock"] == {"$gte": 3}
    assert inventory.update_operation == {
        "$inc": {"current_stock": -3, "stock_quantity": -3}
    }
    movement = movements.documents[0]
    assert movement["movement_type"] == "SALE"
    assert movement["stock_before"] == 20
    assert movement["stock_after"] == 17
    assert movement["quantity_change"] == -3


def test_transaction_rejects_insufficient_stock(monkeypatch):
    inventory = FakeInventory(product=None, existing={"_id": "mongo-id", "current_stock": 2})
    transactions = FakeInsertCollection()
    movements = FakeInsertCollection()
    monkeypatch.setattr(transactions_route, "_inventory_collection", lambda: inventory)
    monkeypatch.setattr(transactions_route, "_transactions_collection", lambda: transactions)
    monkeypatch.setattr(transactions_route, "_stock_movements_collection", lambda: movements)

    try:
        asyncio.run(transactions_route.add_transaction(payload(quantity=3)))
        assert False, "Expected insufficient stock validation to fail."
    except HTTPException as exc:
        assert exc.status_code == 409
        assert "Insufficient stock" in exc.detail

    assert transactions.documents == []
    assert movements.documents == []
