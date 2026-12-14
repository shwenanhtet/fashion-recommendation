from datetime import datetime, timedelta
from typing import Any
import random

CATEGORIES = [
    "Dresses",
    "Tops",
    "Bottoms",
    "Outerwear",
    "Accessories",
    "Footwear",
]

PRODUCTS: list[dict[str, Any]] = [
    {"product_name": "Floral Midi Dress", "category": "Dresses", "price": 89.99, "cost": 42.0},
    {"product_name": "Silk Blouse", "category": "Tops", "price": 59.99, "cost": 28.0},
    {"product_name": "High-Waist Jeans", "category": "Bottoms", "price": 79.99, "cost": 35.0},
    {"product_name": "Wool Trench Coat", "category": "Outerwear", "price": 199.99, "cost": 95.0},
    {"product_name": "Leather Handbag", "category": "Accessories", "price": 129.99, "cost": 55.0},
    {"product_name": "Ankle Boots", "category": "Footwear", "price": 149.99, "cost": 68.0},
    {"product_name": "Cashmere Sweater", "category": "Tops", "price": 119.99, "cost": 52.0},
    {"product_name": "Pleated Skirt", "category": "Bottoms", "price": 69.99, "cost": 30.0},
    {"product_name": "Statement Necklace", "category": "Accessories", "price": 39.99, "cost": 12.0},
    {"product_name": "Evening Gown", "category": "Dresses", "price": 249.99, "cost": 110.0},
    {"product_name": "Denim Jacket", "category": "Outerwear", "price": 99.99, "cost": 45.0},
    {"product_name": "Sneakers", "category": "Footwear", "price": 89.99, "cost": 40.0},
    {"product_name": "Linen Shirt", "category": "Tops", "price": 49.99, "cost": 22.0},
    {"product_name": "Wide-Leg Trousers", "category": "Bottoms", "price": 74.99, "cost": 32.0},
    {"product_name": "Silk Scarf", "category": "Accessories", "price": 34.99, "cost": 10.0},
]

# Inventory metadata shared by the dashboard and product-analysis APIs. Keeping it
# on the existing catalog avoids maintaining a second, competing product dataset.
_STOCK_QUANTITIES = [45, 28, 5, 0, 12, 20, 8, 3, 0, 15, 60, 2, 10, 35, 0]
for product_id, (product, stock_quantity) in enumerate(
    zip(PRODUCTS, _STOCK_QUANTITIES), start=1
):
    product["product_id"] = product_id
    product["stock_quantity"] = stock_quantity


def _generate_mock_sales() -> list[dict[str, Any]]:
    random.seed(42)
    sales: list[dict[str, Any]] = []
    base_date = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    order_counter = 1000

    for day_offset in range(365, -1, -1):
        date = base_date - timedelta(days=day_offset)
        daily_orders = random.randint(8, 25)

        for _ in range(daily_orders):
            order_counter += 1
            order_id = f"ORD-{order_counter}"
            items_in_order = random.randint(1, 4)

            for _ in range(items_in_order):
                product = random.choice(PRODUCTS)
                quantity = random.randint(1, 3)
                price = product["price"]
                cost = product["cost"]
                revenue = round(quantity * price, 2)
                profit = round(revenue - quantity * cost, 2)

                sales.append(
                    {
                        "order_id": order_id,
                        "date": date.isoformat(),
                        "product_name": product["product_name"],
                        "product": product["product_name"],
                        "category": product["category"],
                        "quantity": quantity,
                        "price": price,
                        "cost": cost,
                        "revenue": revenue,
                        "profit": profit,
                    }
                )

    return sales


MOCK_SALES: list[dict[str, Any]] = _generate_mock_sales()
