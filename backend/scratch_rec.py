import asyncio
import math
import os
import time
from datetime import datetime, timedelta
from typing import Any, Optional
from app.services.trend_prediction_service import get_product_trends
from app.models.dashboard_models import DashboardFilters


from app.database.mongodb import get_database
from app.models.dashboard_models import ItemRecommendation, ItemRecommendationsResponse

RECOMMENDATION_CACHE_SECONDS = 300.0
_recommendation_cache: tuple[
    float,
    tuple[
        list[dict[str, Any]],
        list[dict[str, Any]],
        list[dict[str, Any]],
        list[dict[str, Any]],
    ],
] | None = None
_recommendation_cache_lock = asyncio.Lock()

CITY_TO_TREND_REGION = {
    "Yangon": "Yangon",
    "Mandalay": "Mandalay",
    "Naypyidaw": "Naypyidaw",
    "Mawlamyine": "Mon State (Mawlamyine)",
    "Monywa": "Sagaing (Monywa)",
    "Taunggyi": "Shan State (Taunggyi / Pyin Oo Lwin)",
    "Pyin Oo Lwin": "Shan State (Taunggyi / Pyin Oo Lwin)",
    "Bago": "Bago",
}

SEASON_MONTHS = {
    "all": set(range(1, 13)),
    "hot": {3, 4, 5},
    "monsoon": {5, 6, 7, 8, 9, 10},
    "cool": {11, 12, 1, 2},
}

FESTIVAL_LABELS = {
    "none": None,
    "thingyan_new_year": "Tagu — Thingyan & Myanmar New Year",
    "thadingyut": "Thadingyut — Festival of Lights",
    "tazaungdaing": "Tazaungmon — Tazaungdaing Festival",
    "christmas": "Christmas",
}

FESTIVAL_SEASONS = {
    "thingyan_new_year": "hot",
    "thadingyut": "monsoon",
    "tazaungdaing": "cool",
    "christmas": "cool",
}


def _integer(value: Any) -> int:
    try:
        return int(float(value or 0))
    except (TypeError, ValueError):
        return 0


def _transaction_date(value: Any) -> Optional[datetime]:
    if isinstance(value, datetime):
        return value.replace(tzinfo=None) if value.tzinfo else value
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).replace(tzinfo=None)
    except (TypeError, ValueError):
        return None


def _collection_name(env_name: str, default: str) -> str:
    return os.getenv(env_name, default)


async def _load_recommendation_data() -> tuple[
    list[dict[str, Any]],
    list[dict[str, Any]],
    list[dict[str, Any]],
    list[dict[str, Any]],
]:
    global _recommendation_cache

    now = time.monotonic()
    if _recommendation_cache and now - _recommendation_cache[0] < RECOMMENDATION_CACHE_SECONDS:
        return _recommendation_cache[1]

    async with _recommendation_cache_lock:
        now = time.monotonic()
        if _recommendation_cache and now - _recommendation_cache[0] < RECOMMENDATION_CACHE_SECONDS:
            return _recommendation_cache[1]

        database = get_database()
        inventory_collection = database[_collection_name("MONGODB_INVENTORY_COLLECTION", "inventory")]
        transaction_collection = database[_collection_name("MONGODB_COLLECTION", "transactions")]
        trend_collection = database[_collection_name("MONGODB_TRENDS_COLLECTION", "product_trends")]
        movement_collection = database[_collection_name("MONGODB_STOCK_MOVEMENTS_COLLECTION", "stock_movements")]

        # Only fetch data from the last 730 days (max lookback 365 * 2 for
        # comparison period) instead of downloading entire collections from Atlas.
        date_cutoff = datetime.now() - timedelta(days=730)

        inventory_task = inventory_collection.find({}, {
            "_id": 0, "p_id": 1, "product_name": 1, "category": 1,
            "subcategory": 1, "size": 1, "color": 1,
            "current_stock": 1, "reorder_level": 1,
        }).to_list(length=None)
        transactions_task = transaction_collection.find(
            {"transaction_date": {"$gte": date_cutoff}},
            {"_id": 0, "p_id": 1, "transaction_date": 1, "quantity": 1, "city": 1},
        ).to_list(length=None)
        trends_task = trend_collection.find({}, {
            "_id": 0, "product_name": 1, "date": 1,
            "region": 1, "trend_score": 1,
        }).to_list(length=None)
        movements_task = movement_collection.find(
            {"movement_date": {"$gte": date_cutoff}},
            {"_id": 0, "p_id": 1, "movement_date": 1, "stock_after": 1},
        ).to_list(length=None)

        data = await asyncio.gather(
            inventory_task,
            transactions_task,
            trends_task,
            movements_task,
        )
        result = (data[0], data[1], data[2], data[3])
        _recommendation_cache = (time.monotonic(), result)
        return result


async def get_recommendation_categories() -> list[str]:
    database = get_database()
    values = await database[_collection_name("MONGODB_INVENTORY_COLLECTION", "inventory")].distinct("category")
    return sorted({str(value).strip() for value in values if value}, key=str.casefold)


async def get_recommendation_locations() -> list[str]:
    database = get_database()
    values = await database[_collection_name("MONGODB_COLLECTION", "transactions")].distinct("city")
    return sorted({str(value).strip() for value in values if value}, key=str.casefold)


def _is_in_season(date: datetime, season: str) -> bool:
    if season == "all":
        return True
    if season == "hot":
        return date.month in (3, 4) or (date.month == 5 and date.day <= 15)
    if season == "monsoon":
        return (date.month == 5 and date.day >= 16) or date.month in (6, 7, 8, 9, 10)
    return date.month in (11, 12, 1, 2)


def _relative_demand_multiplier(
    product_units: int,
    segment_product_units: int,
    total_units: int,
    segment_total_units: int,
) -> float:
    """Bayesian-smoothed product affinity for a city or season."""
    if not product_units or not total_units or not segment_total_units:
        return 1.0
    segment_share = segment_total_units / total_units
    prior_units = 8
    expected_segment_product = product_units * segment_share
    ratio = (segment_product_units + prior_units * segment_share) / (expected_segment_product + prior_units * segment_share)
    return min(1.30, max(0.75, ratio))


def _fashion_profile(product: dict[str, Any]) -> tuple[str, dict[str, float]]:
    """Return an explainable garment profile and Myanmar season suitability."""
    text = f"{product.get('product_name', '')} {product.get('subcategory', '')}".lower()
    if "hoodie" in text or "fleece" in text:
        return "warm hoodie/fleece", {"hot": 0.25, "monsoon": 0.75, "cool": 1.60}
    if "jacket" in text or "blazer" in text or "bomber" in text:
        return "outerwear/jacket", {"hot": 0.40, "monsoon": 0.95, "cool": 1.50}
    if "linen" in text or "resort" in text:
        return "breathable linen/resort wear", {"hot": 1.40, "monsoon": 0.90, "cool": 0.70}
    if "crop top" in text or "baby tee" in text or "tank" in text:
        return "lightweight cropped top", {"hot": 1.35, "monsoon": 0.90, "cool": 0.65}
    if "t-shirt" in text or "tee" in text:
        return "casual lightweight tee", {"hot": 1.25, "monsoon": 0.95, "cool": 0.75}
    if "short dress" in text or "mini slip" in text or "sundress" in text:
        return "lightweight short dress", {"hot": 1.30, "monsoon": 0.90, "cool": 0.75}
    if "satin" in text or "blouse" in text or "long dress" in text or "maxi" in text:
        return "elegant/festival wear", {"hot": 0.90, "monsoon": 1.00, "cool": 1.15}
    if "mini skirt" in text or "tennis" in text:
        return "short skirt", {"hot": 1.20, "monsoon": 0.90, "cool": 0.80}
    if "jeans" in text or "denim" in text:
        return "denim", {"hot": 0.80, "monsoon": 0.95, "cool": 1.15}
    if "cargo" in text or "trousers" in text or "pants" in text:
        return "pants/trousers", {"hot": 0.95, "monsoon": 1.00, "cool": 1.05}
    if "shirt" in text:
        return "shirt", {"hot": 1.10, "monsoon": 1.00, "cool": 0.95}
    if "long skirt" in text or "maxi skirt" in text:
        return "long skirt", {"hot": 0.95, "monsoon": 1.00, "cool": 1.10}
    return "all-season fashion", {"hot": 1.00, "monsoon": 1.00, "cool": 1.00}


def _festival_fashion_multiplier(profile: str, festival: str) -> float:
    """Product-specific suitability for major Myanmar festival shopping."""
    if festival == "none":
        return 1.0
    if festival == "thingyan_new_year":
        if profile in {"warm hoodie/fleece", "outerwear/jacket"}:
            return 0.35
        if profile in {"breathable linen/resort wear", "lightweight cropped top", "casual lightweight tee", "lightweight short dress", "short skirt"}:
            return 1.35
        if profile == "elegant/festival wear":
            return 0.75
        return 1.05
    if festival == "thadingyut":
        if profile in {"elegant/festival wear", "long skirt", "shirt"}:
            return 1.35
        if profile in {"casual lightweight tee", "lightweight cropped top"}:
            return 0.90
        return 1.05
    if festival == "tazaungdaing":
        if profile in {"elegant/festival wear", "long skirt"}:
            return 1.35
        if profile in {"warm hoodie/fleece", "outerwear/jacket"}:
            return 1.20
        if profile == "lightweight cropped top":
            return 0.80
        return 1.05
    if festival == "christmas":
        if profile in {"warm hoodie/fleece", "outerwear/jacket"}:
            return 1.40
        if profile == "elegant/festival wear":
            return 1.25
        if profile in {"lightweight cropped top", "lightweight short dress"}:
            return 0.80
        return 1.05
    return 1.0


async def get_item_recommendations(
    lookback_days: int = 30,
    stock_cover_days: int = 30,
    category: Optional[str] = None,
    search: Optional[str] = None,
    location: Optional[str] = None,
    season: str = "all",
    festival: str = "none",
    refill_only: bool = False,
    page: int = 1,
    page_size: int = 15,
    sim_demand_growth_percent: float = 0.0,
    sim_safety_stock_percent: float = 0.15,
) -> ItemRecommendationsResponse:
    inventory, transactions, trends, stock_movements = await _load_recommendation_data()
    
    # Fetch trend module intelligence (so we don't recalculate it here)
    end_date = datetime.now()
    start_date = end_date - timedelta(days=lookback_days)
    filters = DashboardFilters(start_date=start_date, end_date=end_date, category=category, product=search)
    product_trends_resp = await get_product_trends(filters, limit=10000)
    # Map trend data by product name
    trend_map = {item.product: item for item in product_trends_resp.items}
    
    parsed_transactions = [
        (row, _transaction_date(row.get("transaction_date", ""))) for row in transactions
    ]
    parsed_transactions = [(row, date) for row, date in parsed_transactions if date is not None]
    anchor = max((date for _, date in parsed_transactions), default=datetime.now())
    
    latest_stock: dict[str, tuple[datetime, int]] = {}
    for movement in stock_movements:
        movement_date = _transaction_date(movement.get("movement_date", ""))
        product_id = str(movement.get("p_id", "")).strip()
        if not movement_date or not product_id:
            continue
        if product_id not in latest_stock or movement_date > latest_stock[product_id][0]:
            latest_stock[product_id] = (movement_date, max(_integer(movement.get("stock_after")), 0))
            
    selected_festival = festival if festival in FESTIVAL_LABELS else "none"
    selected_season = FESTIVAL_SEASONS.get(
        selected_festival,
        season if season in SEASON_MONTHS else "all",
    )
    festival_label = FESTIVAL_LABELS[selected_festival]
    
    current_start = anchor.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=lookback_days - 1)
    previous_start = current_start - timedelta(days=lookback_days)
    anchor_end = anchor.replace(hour=23, minute=59, second=59, microsecond=999999)

    sales: dict[str, dict[str, int]] = {}
    product_names = {str(row.get("p_id", "")).strip(): str(row.get("product_name", "")) for row in inventory}
    product_total: dict[str, int] = {}
    location_product: dict[str, int] = {}
    season_product: dict[str, int] = {}
    total_units = location_total = season_total = 0
    target_months = SEASON_MONTHS[selected_season]

    for transaction, sale_date in parsed_transactions:
        quantity = _integer(transaction.get("quantity"))
        product_name = product_names.get(str(transaction.get("p_id", "")).strip(), "")
        if not product_name:
            continue
        total_units += quantity
        product_total[product_name] = product_total.get(product_name, 0) + quantity
        if location and str(transaction.get("city", "")).strip().lower() == location.lower():
            location_total += quantity
            location_product[product_name] = location_product.get(product_name, 0) + quantity
        if _is_in_season(sale_date, selected_season):
            season_total += quantity
            season_product[product_name] = season_product.get(product_name, 0) + quantity

    for transaction, sale_date in parsed_transactions:
        if sale_date < previous_start or sale_date > anchor_end:
            continue
        if location and str(transaction.get("city", "")).strip().lower() != location.lower():
            continue
        product_id = str(transaction.get("p_id", "")).strip()
        if not product_id:
            continue
        periods = sales.setdefault(product_id, {"current": 0, "previous": 0})
        period = "current" if sale_date >= current_start else "previous"
        periods[period] += _integer(transaction.get("quantity"))

    catalog = [
        row for row in inventory
        if not category or str(row.get("category", "")).strip().lower() == category.lower()
    ]
    if search and search.strip():
        query = search.strip().lower()
        searchable_fields = ("p_id", "product_name", "category", "subcategory", "size", "color")
        catalog = [
            row for row in catalog
            if any(query in str(row.get(field, "")).lower() for field in searchable_fields)
        ]
        
    recommendations = []
    
    for product in catalog:
        product_id = str(product.get("p_id", "")).strip()
        product_name = product.get("product_name", "Unknown")
        
        # 1. Historical Data
        current_units = sales.get(product_id, {}).get("current", 0)
        previous_units = sales.get(product_id, {}).get("previous", 0)
        
        # 2. Demand Forecast (Average Daily Demand)
        avg_daily_demand = current_units / lookback_days if lookback_days > 0 else 0.0
        
        # Trend / Predict Data Integration
        trend_info = trend_map.get(product_name)
        trend_score = trend_info.trend_score if trend_info and trend_info.trend_score is not None else 50.0
        trend_status = trend_info.trend_status if trend_info and trend_info.trend_status is not None else "Stable"
        demand_growth = trend_info.demand_growth if trend_info and trend_info.demand_growth is not None else 0.0
        
        # What-If Simulation modifiers
        simulated_growth = demand_growth + sim_demand_growth_percent
        adjusted_daily_demand = avg_daily_demand * (1.0 + (simulated_growth / 100.0))
        if adjusted_daily_demand < 0: adjusted_daily_demand = 0
        
        # Context multipliers
        location_multiplier = 1.0
        seasonal_sales_multiplier = _relative_demand_multiplier(
            product_total.get(product_name, 0),
            season_product.get(product_name, 0),
            total_units,
            season_total,
        )
        season_multiplier = 1.0
        festival_multiplier = 1.0
        profile = "general"
        
        # Combine multipliers
        forecast_daily_demand = adjusted_daily_demand * location_multiplier * season_multiplier * festival_multiplier
        forecast_demand = forecast_daily_demand * stock_cover_days
        
        # 3. Inventory Conditions
        current_stock = product.get("current_stock")
        if current_stock is None and product_id in latest_stock:
            current_stock = latest_stock[product_id][1]
        current_stock = _integer(current_stock)
        
        # 4. Target Stock & Refill
        safety_stock = forecast_demand * sim_safety_stock_percent
        target_stock = int(math.ceil(forecast_demand + safety_stock))
        refill_units = max(0, target_stock - current_stock)
        
        stock_cover_days_actual = current_stock / forecast_daily_demand if forecast_daily_demand > 0 else 999.0
        
        # Coverage status categorization
        if stock_cover_days_actual <= (stock_cover_days * 0.2):
            coverage_status = "Critical"
        elif stock_cover_days_actual <= (stock_cover_days * 0.5):
            coverage_status = "Low"
        elif stock_cover_days_actual <= (stock_cover_days * 1.5):
            coverage_status = "Healthy"
        else:
            coverage_status = "Excess"
            
        # 5. Profit/Business Intelligence
        cost_price = float(product.get("cost_price", product.get("unit_cost", 0.0)))
        selling_price = float(product.get("selling_price", product.get("unit_price", 0.0)))
        revenue = selling_price * current_units
        profit = (selling_price - cost_price) * current_units
        margin = profit / revenue if revenue > 0 else 0.0
        
        # 6. Priority Scoring
        # 30% Stockout Risk, 20% Forecast Demand, 20% Trend, 15% Demand Growth, 10% Velocity (sold), 5% Profit
        stockout_risk_score = 100.0
        if current_stock > 0 and target_stock > 0:
            stockout_risk_score = min(100.0, max(0.0, 100.0 - (current_stock / target_stock) * 100.0))
        elif current_stock >= target_stock:
            stockout_risk_score = 0.0
            
        # Normalize forecast (cap at say 100 units/day for scoring)
        forecast_score = min(100.0, (forecast_daily_demand / 10.0) * 100.0)
        # Normalize growth (cap between -100 and +100 to 0-100)
        growth_score = min(100.0, max(0.0, (simulated_growth + 100) / 2.0))
        velocity_score = min(100.0, (current_units / (lookback_days * 5.0)) * 100.0)
        # Normalize profit margin (0-100)
        profit_score = min(100.0, max(0.0, margin * 100.0))
        
        priority_score = (
            (0.30 * stockout_risk_score) +
            (0.20 * forecast_score) +
            (0.20 * trend_score) +
            (0.15 * growth_score) +
            (0.10 * velocity_score) +
            (0.05 * profit_score)
        )
        
        # 7. Action Categorization (Dynamic)
        overstock_action = None
        if refill_units > 0:
            if stockout_risk_score >= 50.0 and trend_score >= 60.0:
                action = "refill_more"
            elif stockout_risk_score >= 25.0:
                action = "refill_normal"
            else:
                action = "refill_little"
        else:
            if trend_score < 40 and current_units < 5 and current_stock > target_stock * 2:
                action = "do_not_refill"
                overstock_action = "Clearance/Discount"
            else:
                action = "stock_sufficient"
                
        # Explainable Reason
        reason = (
            f"Forecast demand over {stock_cover_days} days is {int(forecast_demand)} units. "
            f"Current inventory is {current_stock}, meaning coverage is {stock_cover_days_actual:.1f} days ({coverage_status}). "
            f"Trend score is {trend_score:.1f} ({trend_status}) with growth at {simulated_growth:+.1f}%. "
            f"With {int(safety_stock)} safety stock, target is {target_stock}. "
            f"Therefore, {action.replace('_', ' ').title()} ({refill_units} units recommended)."
        )
        
        # Simple demand level for badges
        if avg_daily_demand > 5:
            demand_level = "high"
        elif avg_daily_demand > 1:
            demand_level = "medium"
        else:
            demand_level = "low"

        recommendations.append(ItemRecommendation(
            product_id=product_id,
            product_name=product_name,
            category=product.get("category", "Uncategorized"),
            size=product.get("size", ""),
            color=product.get("color", ""),
            action=action,
            demand_level=demand_level,
            units_sold=current_units,
            previous_units_sold=previous_units,
            average_daily_sales=avg_daily_demand,
            sales_trend_percent=simulated_growth,
            expected_units_for_stock_period=int(forecast_demand),
            fashion_profile=profile,
            location_multiplier=location_multiplier,
            seasonal_multiplier=seasonal_sales_multiplier,
            festival_multiplier=festival_multiplier,
            adjusted_expected_units=int(forecast_demand),
            safety_stock_units=int(safety_stock),
            current_stock=current_stock,
            reorder_level=0, # unused in dynamic formula
            target_stock=target_stock,
            recommended_refill_units=refill_units,
            priority_score=priority_score,
            stock_coverage_days=stock_cover_days_actual,
            stock_coverage_status=coverage_status,
            trend_score=trend_score,
            trend_status=trend_status,
            revenue=revenue,
            profit=profit,
            margin=margin,
            overstock_action=overstock_action,
            reason=reason,
        ))

    # Priority Sorting
    # Urgency first (Score) -> Stockout risk -> Forecast Demand -> Trend -> Sales
    recommendations.sort(key=lambda x: (
        x.priority_score,
        100 - x.stock_coverage_days, # Higher risk (lower coverage) first
        x.expected_units_for_stock_period,
        x.trend_score,
        x.units_sold
    ), reverse=True)

    if refill_only:
        recommendations = [r for r in recommendations if r.recommended_refill_units > 0]

    total_items = len(recommendations)
    total_pages = math.ceil(total_items / page_size) if total_items else 1
    page = max(1, min(page, total_pages))
    start_idx = (page - 1) * page_size
    end_idx = start_idx + page_size
    paged_recommendations = recommendations[start_idx:end_idx]

    action_counts = {
        "refill_more": 0,
        "refill_normal": 0,
        "refill_little": 0,
        "stock_sufficient": 0,
        "do_not_refill": 0,
    }
    for rec in recommendations:
        if rec.action in action_counts:
            action_counts[rec.action] += 1

    return ItemRecommendationsResponse(
        lookback_days=lookback_days,
        stock_cover_days=stock_cover_days,
        generated_from=previous_start.isoformat(),
        generated_to=anchor.isoformat(),
        method="dynamic_priority_scoring",
        data_source="mongodb_inventory_transactions_trends",
        location=location or "all",
        location_level="city" if location else "country",
        season=selected_season,
        festival=selected_festival if festival_label else None,
        page=page,
        page_size=page_size,
        total_items=total_items,
        total_pages=total_pages,
        action_counts=action_counts,
        recommendations=paged_recommendations,
    )

