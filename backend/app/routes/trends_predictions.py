from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.dependencies.auth import get_current_admin
from app.models.dashboard_models import DashboardFilters
from app.models.trend_prediction_models import DemandPredictionResponse, ProductTrendsResponse
from app.services import dashboard_service, trend_prediction_service

router = APIRouter(prefix="/api", dependencies=[Depends(get_current_admin)])


def _filters(date_range: Optional[str], start_date: Optional[str], end_date: Optional[str], category: Optional[str], product: Optional[str]) -> DashboardFilters:
    try:
        start = datetime.fromisoformat(start_date) if start_date else None
        end = datetime.fromisoformat(end_date) if end_date else None
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Dates must use ISO format.") from exc
    start, end = dashboard_service.resolve_date_range(date_range, start, end)
    return DashboardFilters(start_date=start, end_date=end, category=category or None, product=product or None)


@router.get("/predictions", response_model=DemandPredictionResponse, tags=["Prediction"])
async def prediction(product: str = Query(..., min_length=1), periods: int = Query(1, ge=1, le=60), date_range: Optional[str] = None, start_date: Optional[str] = None, end_date: Optional[str] = None, category: Optional[str] = None):
    return await trend_prediction_service.get_prediction(_filters(date_range, start_date, end_date, category, product), product, periods)


@router.get("/trends", response_model=ProductTrendsResponse, tags=["Product Trends"])
async def trends(limit: int = Query(10, ge=1, le=100), date_range: Optional[str] = None, start_date: Optional[str] = None, end_date: Optional[str] = None, category: Optional[str] = None, product: Optional[str] = None):
    return await trend_prediction_service.get_product_trends(_filters(date_range, start_date, end_date, category, product), limit)
