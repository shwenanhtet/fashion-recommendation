from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class DashboardSummary(BaseModel):
    total_sales: int
    total_orders: int
    total_stocks: int


class TimeSeriesResponse(BaseModel):
    labels: list[str]
    values: list[float]


class CategorySalesItem(BaseModel):
    category: str
    sales_units: int


class CategorySalesResponse(BaseModel):
    categories: list[str]
    sales_units: list[int]
    items: list[CategorySalesItem] = Field(default_factory=list)


class TopProductItem(BaseModel):
    product_name: str
    category: str
    quantity_sold: int


class TopProductsResponse(BaseModel):
    products: list[TopProductItem]


class RecentSaleItem(BaseModel):
    order_id: str
    date: str
    product: str
    category: str
    quantity: int


class RecentSalesResponse(BaseModel):
    sales: list[RecentSaleItem]

class DashboardDataResponse(BaseModel):
    summary: DashboardSummary
    sales_over_time: TimeSeriesResponse
    sales_by_category: CategorySalesResponse
    top_products: TopProductsResponse
    recent_sales: RecentSalesResponse

class ItemRecommendation(BaseModel):
    product_id: str
    product_name: str
    category: str
    size: str
    color: str
    action: str
    demand_level: str
    units_sold: int
    previous_units_sold: int
    average_daily_sales: float
    sales_trend_percent: float
    expected_units_for_stock_period: int
    fashion_profile: str
    location_multiplier: float
    seasonal_multiplier: float
    festival_multiplier: float
    adjusted_expected_units: int
    safety_stock_units: int
    current_stock: int
    reorder_level: int
    target_stock: int
    recommended_refill_units: int
    # NEW FIELDS:
    priority_score: float
    stock_coverage_days: float
    stock_coverage_status: str
    trend_score: float
    trend_status: str
    revenue: float
    profit: float
    margin: float
    overstock_action: Optional[str] = None
    reason: str


class DiscountSuggestion(BaseModel):
    product_id: str
    product_name: str
    category: str
    size: str
    color: str
    current_stock: int
    units_sold: int
    average_daily_sales: float
    trend_score: float
    trend_status: str
    suggested_discount_percent: int
    reason: str


class ItemRecommendationsResponse(BaseModel):
    lookback_days: int
    stock_cover_days: int
    generated_from: str
    generated_to: str
    method: str
    data_source: str
    location: str
    location_level: str
    season: str
    festival: Optional[str] = None
    page: int
    page_size: int
    total_items: int
    total_pages: int
    action_counts: dict[str, int] = Field(default_factory=dict)
    recommendations: list[ItemRecommendation]
    discount_candidate_count: int = 0
    discount_page: int = 1
    discount_page_size: int = 10
    discount_total_pages: int = 1
    discount_suggestions: list[DiscountSuggestion] = Field(default_factory=list)

class DashboardFilters(BaseModel):
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    category: Optional[str] = None
    product: Optional[str] = None
