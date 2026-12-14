from enum import Enum

from pydantic import BaseModel, ConfigDict, Field


class ApiModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)


class ProductSalesAnalysis(ApiModel):
    rank: int
    product_id: str = Field(serialization_alias="productId")
    product_name: str = Field(serialization_alias="productName")
    category: str
    quantity_sold: int = Field(serialization_alias="quantitySold")
    revenue: float
    profit: float


class CategoryAnalysis(ApiModel):
    category: str
    total_products: int = Field(serialization_alias="totalProducts")
    total_quantity_sold: int = Field(serialization_alias="totalQuantitySold")
    total_revenue: float = Field(serialization_alias="totalRevenue")
    total_profit: float = Field(serialization_alias="totalProfit")
    average_selling_price: float = Field(serialization_alias="averageSellingPrice")
    top_product_name: str = Field(serialization_alias="topProductName")
    top_product_quantity_sold: int = Field(serialization_alias="topProductQuantitySold")


class StockStatus(str, Enum):
    OUT_OF_STOCK = "OUT_OF_STOCK"
    LOW_STOCK = "LOW_STOCK"
    NORMAL = "NORMAL"


class StockAnalysis(ApiModel):
    product_id: str = Field(serialization_alias="productId")
    product_name: str = Field(serialization_alias="productName")
    category: str
    stock_quantity: int = Field(serialization_alias="stockQuantity")
    stock_status: StockStatus = Field(serialization_alias="stockStatus")
    selling_price: float = Field(serialization_alias="sellingPrice")
    inventory_value: float = Field(serialization_alias="inventoryValue")


class StockMovement(ApiModel):
    date: str
    product_name: str = Field(serialization_alias="productName")
    movement_type: str = Field(serialization_alias="movementType")
    quantity_change: int = Field(serialization_alias="quantityChange")
    stock_after: int = Field(serialization_alias="stockAfter")
