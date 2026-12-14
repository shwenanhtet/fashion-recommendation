from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.dependencies.auth import get_current_admin
from app.services import inventory_filter_service

router = APIRouter(
    prefix="/api/inventory",
    tags=["Inventory"],
    dependencies=[Depends(get_current_admin)],
)


@router.get("/filters")
async def inventory_filters(
    date_range: Optional[str] = Query(None, description="Accepted for dashboard filter compatibility"),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    product: Optional[str] = Query(None),
):
    return await inventory_filter_service.get_inventory_filters(
        category=category,
        product=product,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
    )
