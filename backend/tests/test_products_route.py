import asyncio

from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError

from app.routes import products as products_route


class FakeInventoryCollection:
    def __init__(self, *, existing_product=None, current_product=None, category_exists=True, subcategory_exists=True, insert_error=None):
        self.existing_product = existing_product
        self.current_product = current_product
        self.category_exists = category_exists
        self.subcategory_exists = subcategory_exists
        self.insert_error = insert_error
        self.inserted_documents = []
        self.updated_documents = []

    async def find_one(self, query, _projection=None):
        if "$or" in query:
            return self.current_product

        if "product_name" in query:
            return self.existing_product(query) if callable(self.existing_product) else self.existing_product

        if "subcategory" in query:
            return {"_id": 1} if self.subcategory_exists else None

        if "category" in query:
            return {"_id": 1} if self.category_exists else None

        return None

    async def count_documents(self, _query):
        return 7

    async def insert_one(self, document):
        if self.insert_error:
            raise self.insert_error
        self.inserted_documents.append(document)
        return {"inserted_id": document["p_id"]}

    async def update_one(self, query, update):
        self.updated_documents.append((query, update))
        return {"matched_count": 1, "modified_count": 1}


class FakeStockMovementsCollection:
    def __init__(self):
        self.inserted_documents = []

    async def insert_one(self, document):
        self.inserted_documents.append(document)
        return {"inserted_id": document["movement_id"]}


def test_add_product_rejects_duplicate_name_case_insensitively(monkeypatch):
    inventory = FakeInventoryCollection(existing_product={"p_id": "P-0001"})
    stock_movements = FakeStockMovementsCollection()

    monkeypatch.setattr(products_route, "_inventory_collection", lambda: inventory)
    monkeypatch.setattr(products_route, "_stock_movements_collection", lambda: stock_movements)

    async def run_test():
        try:
            await products_route.add_product(
                products_route.ProductCreate(
                    product_name="silk blouse",
                    selling_price=45000,
                    cost_price=30000,
                    current_stock=5,
                    reorder_level=2,
                    category="Tops",
                    subcategory="Shirt",
                    size="M",
                    color="Black",
                )
            )
            assert False, "Expected duplicate-name validation to raise HTTPException."
        except HTTPException as exc:
            assert exc.status_code == 409
            assert "already exists" in exc.detail

    asyncio.run(run_test())
    assert inventory.inserted_documents == []
    assert stock_movements.inserted_documents == []


def test_add_product_inserts_inventory_and_initial_stock_movement(monkeypatch):
    inventory = FakeInventoryCollection(existing_product=None)
    stock_movements = FakeStockMovementsCollection()

    monkeypatch.setattr(products_route, "_inventory_collection", lambda: inventory)
    monkeypatch.setattr(products_route, "_stock_movements_collection", lambda: stock_movements)
    async def next_product_id():
        return "P-0008"
    monkeypatch.setattr(products_route, "_next_product_id", next_product_id)

    async def run_test():
        response = await products_route.add_product(
            products_route.ProductCreate(
                product_name="  New Linen Shirt  ",
                selling_price=62000,
                cost_price=41000,
                current_stock=18,
                reorder_level=5,
                category="Tops",
                subcategory="Shirt",
                size="L",
                color="White",
            )
        )

        assert response["message"] == "Product added successfully."
        assert response["p_id"] == "P-0008"

    asyncio.run(run_test())

    assert len(inventory.inserted_documents) == 1
    inserted = inventory.inserted_documents[0]
    assert inserted["product_name"] == "New Linen Shirt"
    assert inserted["product_name_key"] == "new linen shirt"
    assert inserted["selling_price"] == 62000
    assert inserted["cost_price"] == 41000
    assert inserted["current_stock"] == 18
    assert inserted["stock_quantity"] == 18
    assert inserted["category"] == "Tops"
    assert inserted["subcategory"] == "Shirt"
    assert inserted["size"] == "L"
    assert inserted["color"] == "White"
    assert inserted["size_key"] == "l"
    assert inserted["color_key"] == "white"
    assert inserted["reorder_level"] == 5

    assert len(stock_movements.inserted_documents) == 1
    movement = stock_movements.inserted_documents[0]
    assert movement["p_id"] == "P-0008"
    assert movement["movement_type"] == "INITIAL STOCK"
    assert movement["quantity_change"] == 18
    assert movement["stock_before"] == 0
    assert movement["stock_after"] == 18


def test_add_product_handles_concurrent_duplicate_insert(monkeypatch):
    inventory = FakeInventoryCollection(
        existing_product=None,
        insert_error=DuplicateKeyError("duplicate product_name_key"),
    )
    stock_movements = FakeStockMovementsCollection()

    monkeypatch.setattr(products_route, "_inventory_collection", lambda: inventory)
    monkeypatch.setattr(products_route, "_stock_movements_collection", lambda: stock_movements)
    async def next_product_id():
        return "P-0008"
    monkeypatch.setattr(products_route, "_next_product_id", next_product_id)

    async def run_test():
        try:
            await products_route.add_product(
                products_route.ProductCreate(
                    product_name="Linen Shirt",
                    selling_price=62000,
                    cost_price=41000,
                    current_stock=18,
                    reorder_level=5,
                    category="Tops",
                    subcategory="Shirt",
                    size="L",
                    color="White",
                )
            )
            assert False, "Expected a concurrent duplicate insert to be rejected."
        except HTTPException as exc:
            assert exc.status_code == 409
            assert "already exists" in exc.detail

    asyncio.run(run_test())
    assert stock_movements.inserted_documents == []


def test_add_product_allows_same_name_with_different_size(monkeypatch):
    def find_matching_variant(query):
        # Simulate an existing Linen Shirt in size M. The requested size L
        # must therefore not be treated as a duplicate.
        return {"p_id": "P-0001"} if query["size"]["$regex"] == "^M$" else None

    inventory = FakeInventoryCollection(existing_product=find_matching_variant)
    stock_movements = FakeStockMovementsCollection()
    monkeypatch.setattr(products_route, "_inventory_collection", lambda: inventory)
    monkeypatch.setattr(products_route, "_stock_movements_collection", lambda: stock_movements)
    async def next_product_id():
        return "P-0008"
    monkeypatch.setattr(products_route, "_next_product_id", next_product_id)

    async def run_test():
        response = await products_route.add_product(
            products_route.ProductWrite(
                product_name="Linen Shirt",
                selling_price=62000,
                cost_price=41000,
                current_stock=18,
                reorder_level=5,
                category="Tops",
                subcategory="Shirt",
                size="L",
                color="White",
            )
        )
        assert response["message"] == "Product added successfully."

    asyncio.run(run_test())
    assert len(inventory.inserted_documents) == 1


def test_update_product_saves_all_fields_and_stock_adjustment(monkeypatch):
    current = {
        "_id": "mongo-id",
        "p_id": "P-0004",
        "product_name": "Old Shirt",
        "current_stock": 10,
    }
    inventory = FakeInventoryCollection(current_product=current)
    stock_movements = FakeStockMovementsCollection()
    monkeypatch.setattr(products_route, "_inventory_collection", lambda: inventory)
    monkeypatch.setattr(products_route, "_stock_movements_collection", lambda: stock_movements)

    async def run_test():
        response = await products_route.update_product(
            "P-0004",
            products_route.ProductWrite(
                product_name="Updated Shirt",
                selling_price=70000,
                cost_price=44000,
                current_stock=14,
                reorder_level=4,
                category="Tops",
                subcategory="Shirt",
                size="XL",
                color="Navy",
            ),
        )
        assert response["message"] == "Product updated successfully."

    asyncio.run(run_test())
    values = inventory.updated_documents[0][1]["$set"]
    assert values["product_name"] == "Updated Shirt"
    assert values["product_name_key"] == "updated shirt"
    assert values["selling_price"] == 70000
    assert values["cost_price"] == 44000
    assert values["size"] == "XL"
    assert values["color"] == "Navy"
    assert values["size_key"] == "xl"
    assert values["color_key"] == "navy"
    assert values["current_stock"] == 14
    assert values["stock_quantity"] == 14
    assert values["reorder_level"] == 4

    movement = stock_movements.inserted_documents[0]
    assert movement["movement_type"] == "STOCK ADJUSTMENT"
    assert movement["stock_before"] == 10
    assert movement["stock_after"] == 14
    assert movement["quantity_change"] == 4


def test_update_product_rejects_another_products_name(monkeypatch):
    inventory = FakeInventoryCollection(
        current_product={"_id": "current-id", "p_id": "P-0004", "current_stock": 10},
        existing_product={"_id": "other-id", "p_id": "P-0002"},
    )
    stock_movements = FakeStockMovementsCollection()
    monkeypatch.setattr(products_route, "_inventory_collection", lambda: inventory)
    monkeypatch.setattr(products_route, "_stock_movements_collection", lambda: stock_movements)

    async def run_test():
        try:
            await products_route.update_product(
                "P-0004",
                products_route.ProductWrite(
                    product_name="Existing Shirt",
                    selling_price=70000,
                    cost_price=44000,
                    current_stock=10,
                    reorder_level=4,
                    category="Tops",
                    subcategory="Shirt",
                    size="M",
                    color="Black",
                ),
            )
            assert False, "Expected duplicate-name validation to fail."
        except HTTPException as exc:
            assert exc.status_code == 409

    asyncio.run(run_test())
    assert inventory.updated_documents == []
