import os

os.environ["USE_MOCK_DATA"] = "true"

from fastapi.testclient import TestClient

from app.dependencies.auth import get_current_admin
from app.main import app
from app.models.auth_models import AdminUser


async def _admin() -> AdminUser:
    return AdminUser(username="test-admin")


app.dependency_overrides[get_current_admin] = _admin
client = TestClient(app)


def test_best_and_worst_selling_are_ranked_and_limited():
    best = client.get("/api/product-analysis/best-selling?limit=3").json()
    worst = client.get("/api/product-analysis/worst-selling?limit=3").json()

    assert [item["rank"] for item in best] == [1, 2, 3]
    assert [item["rank"] for item in worst] == [1, 2, 3]
    assert [item["quantitySold"] for item in best] == sorted(
        [item["quantitySold"] for item in best], reverse=True
    )
    assert [item["quantitySold"] for item in worst] == sorted(
        [item["quantitySold"] for item in worst]
    )
    assert {"productId", "productName", "revenue", "profit"} <= best[0].keys()


def test_category_filter_is_case_insensitive():
    response = client.get(
        "/api/product-analysis/category-analysis", params={"category": "tops"}
    )

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["category"] == "Tops"


def test_stock_analysis_classifies_and_filters_inventory():
    response = client.get(
        "/api/product-analysis/stock-analysis", params={"status": "OUT_OF_STOCK"}
    )

    assert response.status_code == 200
    items = response.json()
    assert len(items) == 3
    assert all(item["stockQuantity"] == 0 for item in items)
    assert all(item["stockStatus"] == "OUT_OF_STOCK" for item in items)
    assert all(item["inventoryValue"] == 0 for item in items)


def test_limit_validation_matches_original_contract():
    assert client.get("/api/product-analysis/best-selling?limit=0").status_code == 422
    assert client.get("/api/product-analysis/best-selling?limit=101").status_code == 422
