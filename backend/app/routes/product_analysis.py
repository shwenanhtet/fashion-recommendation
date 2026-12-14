from fastapi import APIRouter, Depends, Query

from app.dependencies.auth import get_current_admin
from app.models.product_analysis_models import CategoryAnalysis, ProductSalesAnalysis, StockAnalysis, StockMovement, StockStatus
from app.services import product_analysis_service

router = APIRouter(prefix="/api/product-analysis", tags=["Product Analysis"], dependencies=[Depends(get_current_admin)])


@router.get("/best-selling", response_model=list[ProductSalesAnalysis], response_model_by_alias=True)
async def best_selling(limit: int = Query(10, ge=1, le=100), category: str | None = None):
    return await product_analysis_service.get_ranked_products(descending=True, limit=limit, category=category)


@router.get("/worst-selling", response_model=list[ProductSalesAnalysis], response_model_by_alias=True)
async def worst_selling(limit: int = Query(10, ge=1, le=100), category: str | None = None):
    return await product_analysis_service.get_ranked_products(descending=False, limit=limit, category=category)


@router.get("/category-analysis", response_model=list[CategoryAnalysis], response_model_by_alias=True)
async def category_analysis(category: str | None = None):
    return await product_analysis_service.get_category_analysis(category)


@router.get("/stock-analysis", response_model=list[StockAnalysis], response_model_by_alias=True)
async def stock_analysis(category: str | None = None, status: StockStatus | None = None):
    return await product_analysis_service.get_stock_analysis(category, status)


@router.get("/stock-movements", response_model=list[StockMovement], response_model_by_alias=True)
async def stock_movements(limit: int = Query(10, ge=1, le=100)):
    return await product_analysis_service.get_stock_movements(limit)
