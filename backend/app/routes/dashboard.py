from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.dependencies.auth import get_current_admin
from app.models.dashboard_models import (
    CategorySalesResponse,
    DashboardDataResponse,
    DashboardFilters,
    DashboardSummary,
    ItemRecommendationsResponse,
    RecentSalesResponse,
    TimeSeriesResponse,
    TopProductsResponse,
)
from app.services import dashboard_service
from app.services.recommendation_service import (
    get_item_recommendations,
    get_recommendation_categories,
    get_recommendation_locations,
)

router = APIRouter(
    prefix="/api/dashboard",
    tags=["Dashboard"],
    dependencies=[Depends(get_current_admin)],
)


def _parse_filters(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    category: Optional[str] = None,
    product: Optional[str] = None,
    date_range: Optional[str] = None,
) -> DashboardFilters:
    parsed_start = datetime.fromisoformat(start_date) if start_date else None
    parsed_end = datetime.fromisoformat(end_date) if end_date else None
    resolved_start, resolved_end = dashboard_service.resolve_date_range(date_range, parsed_start, parsed_end)

    return DashboardFilters(
        start_date=resolved_start,
        end_date=resolved_end,
        category=category if category and category.lower() != "all" else None,
        product=product if product else None,
    )

@router.get("/data", response_model=DashboardDataResponse)
async def dashboard_data(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    product: Optional[str] = Query(None),
    date_range: Optional[str] = Query(None),
    top_limit: int = Query(10, ge=1, le=50),
    recent_limit: int = Query(10, ge=1, le=50),
):
    filters = _parse_filters(
        start_date=start_date,
        end_date=end_date,
        category=category,
        product=product,
        date_range=date_range,
    )

    return await dashboard_service.get_dashboard_data(
        filters,
        top_limit=top_limit,
        recent_limit=recent_limit,
    )


@router.get("/summary", response_model=DashboardSummary)
async def dashboard_summary(
    start_date: Optional[str] = Query(None, description="ISO date start filter"),
    end_date: Optional[str] = Query(None, description="ISO date end filter"),
    category: Optional[str] = Query(None, description="Category filter"),
    product: Optional[str] = Query(None, description="Product name filter"),
    date_range: Optional[str] = Query(None, description="Preset: last_7_days, last_30_days, last_3_months, last_6_months, last_12_months"),
):
    filters = _parse_filters(start_date, end_date, category, product, date_range)
    return await dashboard_service.get_summary(filters)


@router.get("/sales-over-time", response_model=TimeSeriesResponse)
async def sales_over_time(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    product: Optional[str] = Query(None),
    date_range: Optional[str] = Query(None),
):
    filters = _parse_filters(start_date, end_date, category, product, date_range)
    return await dashboard_service.get_sales_over_time(filters)


@router.get("/sales-by-category", response_model=CategorySalesResponse)
async def sales_by_category(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    product: Optional[str] = Query(None),
    date_range: Optional[str] = Query(None),
):
    filters = _parse_filters(start_date, end_date, category, product, date_range)
    return await dashboard_service.get_sales_by_category(filters)


@router.get("/sales-units-over-time", response_model=TimeSeriesResponse)
async def sales_units_over_time(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    product: Optional[str] = Query(None),
    date_range: Optional[str] = Query(None),
):
    filters = _parse_filters(start_date, end_date, category, product, date_range)
    return await dashboard_service.get_sales_units_over_time(filters)


@router.get("/revenue-by-category", response_model=CategorySalesResponse)
async def revenue_by_category(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    product: Optional[str] = Query(None),
    date_range: Optional[str] = Query(None),
):
    filters = _parse_filters(start_date, end_date, category, product, date_range)
    return await dashboard_service.get_sales_by_category(filters)


@router.get("/profit-over-time", response_model=TimeSeriesResponse)
async def profit_over_time(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    product: Optional[str] = Query(None),
    date_range: Optional[str] = Query(None),
):
    filters = _parse_filters(start_date, end_date, category, product, date_range)
    return await dashboard_service.get_sales_units_over_time(filters)


@router.get("/top-products", response_model=TopProductsResponse)
async def top_products(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    product: Optional[str] = Query(None),
    date_range: Optional[str] = Query(None),
    limit: int = Query(10, ge=1, le=50),
):
    filters = _parse_filters(start_date, end_date, category, product, date_range)
    return await dashboard_service.get_top_products(filters, limit=limit)


@router.get("/recent-sales", response_model=RecentSalesResponse)
async def recent_sales(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    product: Optional[str] = Query(None),
    date_range: Optional[str] = Query(None),
    limit: int = Query(10, ge=1, le=50),
):
    filters = _parse_filters(start_date, end_date, category, product, date_range)
    return await dashboard_service.get_recent_sales(filters, limit=limit)


@router.get("/categories")
async def list_categories():
    categories = await dashboard_service.get_available_categories()
    return {"categories": categories}

@router.get("/item-recommendations", response_model=ItemRecommendationsResponse)
async def item_recommendations(
    lookback_days: int = Query(30, ge=7, le=365),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    stock_cover_days: int = Query(30, ge=1, le=365),
    category: Optional[str] = Query(None),
    search: Optional[str] = Query(None, max_length=100),
    location: Optional[str] = Query(None, max_length=100),
    season: str = Query("all", pattern="^(all|hot|monsoon|cool)$"),
    festival: str = Query(
        "none",
        pattern="^(none|thingyan_new_year|thadingyut|tazaungdaing|christmas)$",
    ),
    page: int = Query(1, ge=1),
    page_size: int = Query(15, ge=1, le=50),
    discount_page: int = Query(1, ge=1),
    discount_page_size: int = Query(10, ge=1, le=25),
    refill_only: bool = Query(False),
):
    return await get_item_recommendations(
        lookback_days=lookback_days,
        start_date=datetime.fromisoformat(start_date) if start_date else None,
        end_date=datetime.fromisoformat(end_date) if end_date else None,
        stock_cover_days=stock_cover_days,
        category=category if category and category.lower() != "all" else None,
        search=search,
        location=location if location and location.lower() != "all" else None,
        season=season,
        festival=festival,
        refill_only=refill_only,
        page=page,
        page_size=page_size,
        discount_page=discount_page,
        discount_page_size=discount_page_size,
    )


@router.get("/recommendation-categories")
async def recommendation_categories():
    return {"categories": await get_recommendation_categories()}


@router.get("/recommendation-locations")
async def recommendation_locations():
    return {
        "location_level": "city",
        "locations": await get_recommendation_locations(),
    }
