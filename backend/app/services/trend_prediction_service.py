import asyncio
import os
import time
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any, Optional

from app.database.mongodb import get_database
from app.models.dashboard_models import DashboardFilters
from app.models.trend_prediction_models import (
    DemandPredictionResponse,
    ForecastPoint,
    HistoricalDemandPoint,
    ProductTrendResponse,
    ProductTrendsResponse,
    RegressionResult,
)

MIN_PREDICTION_PERIODS = 3
STABLE_SLOPE_RATIO = 0.02
TREND_STATUS_RULE = (
    "Project-defined 0-100 score bands: >=80 Strongly Trending, >=60 Trending, "
    ">=40 Stable, >=20 Declining, <20 Strongly Declining."
)
TREND_CACHE_SECONDS = 300.0
_trend_cache: dict[tuple[Any, ...], tuple[float, ProductTrendsResponse]] = {}
_trend_cache_lock = asyncio.Lock()


def _month_key(value: datetime) -> str:
    return value.strftime("%Y-%m")


def _next_month(period: str, offset: int = 1) -> str:
    year, month = map(int, period.split("-"))
    month += offset
    year += (month - 1) // 12
    month = (month - 1) % 12 + 1
    return f"{year:04d}-{month:02d}"


def _month_range(first: str, last: str) -> list[str]:
    result = [first]
    while result[-1] != last:
        result.append(_next_month(result[-1]))
    return result


def _uses_daily_periods(filters: DashboardFilters) -> bool:
    """Use daily observations when the selected window is 45 days or shorter."""
    if not filters.start_date or not filters.end_date:
        return False
    return (filters.end_date.date() - filters.start_date.date()).days <= 45


def _period_key(value: datetime, daily: bool) -> str:
    return value.strftime("%Y-%m-%d" if daily else "%Y-%m")


def _next_period(period: str, offset: int = 1) -> str:
    if len(period) == 10:
        value = datetime.strptime(period, "%Y-%m-%d") + timedelta(days=offset)
        return value.strftime("%Y-%m-%d")
    return _next_month(period, offset)


def _period_range(first: str, last: str, daily: bool) -> list[str]:
    if not daily:
        return _month_range(first, last)
    start = datetime.strptime(first, "%Y-%m-%d")
    end = datetime.strptime(last, "%Y-%m-%d")
    return [
        (start + timedelta(days=offset)).strftime("%Y-%m-%d")
        for offset in range((end - start).days + 1)
    ]


async def _historical_by_product(filters: DashboardFilters) -> dict[str, list[HistoricalDemandPoint]]:
    daily = _uses_daily_periods(filters)
    match: dict[str, Any] = {}
    if filters.start_date or filters.end_date:
        date_filter: dict[str, datetime] = {}
        if filters.start_date:
            date_filter["$gte"] = filters.start_date
        if filters.end_date:
            date_filter["$lte"] = filters.end_date.replace(
                hour=23, minute=59, second=59, microsecond=999999
            )
        match["transaction_date"] = date_filter
    if filters.category:
        match["category"] = filters.category
    if filters.product:
        match["product_name"] = filters.product

    pipeline: list[dict[str, Any]] = []
    if match:
        pipeline.append({"$match": match})
    pipeline.extend([
        {
            "$group": {
                "_id": {
                    "product": "$product_name",
                    "period": {
                        "$dateToString": {
                            "format": "%Y-%m-%d" if daily else "%Y-%m",
                            "date": "$transaction_date",
                        }
                    },
                },
                "quantity": {
                    "$sum": {
                        "$convert": {
                            "input": "$quantity",
                            "to": "int",
                            "onError": 0,
                            "onNull": 0,
                        }
                    }
                },
                "transactions": {
                    "$addToSet": {"$ifNull": ["$order_id", "$transaction_id"]}
                },
            }
        },
        {"$sort": {"_id.product": 1, "_id.period": 1}},
    ])

    documents = await get_database()[
        os.getenv("MONGODB_COLLECTION", "transactions")
    ].aggregate(pipeline).to_list(length=None)

    totals: dict[str, dict[str, dict[str, int]]] = defaultdict(dict)
    for document in documents:
        product = str(document.get("_id", {}).get("product") or "").strip()
        period = str(document.get("_id", {}).get("period") or "").strip()
        if product and period:
            totals[product][period] = {
                "quantity": int(document.get("quantity", 0)),
                "transaction_count": len(document.get("transactions", [])),
            }

    result: dict[str, list[HistoricalDemandPoint]] = {}
    for product, periods in totals.items():
        keys = sorted(periods)
        if not keys:
            continue
        first_period = _period_key(filters.start_date, daily) if filters.start_date else keys[0]
        last_period = _period_key(filters.end_date, daily) if filters.end_date else keys[-1]
        result[product] = [
            HistoricalDemandPoint(
                period=period,
                quantity=int(periods.get(period, {}).get("quantity", 0)),
                transaction_count=int(
                    periods.get(period, {}).get("transaction_count", 0)
                ),
            )
            for period in _period_range(first_period, last_period, daily)
        ]

    # A product selected from inventory is still a valid zero-demand series
    # when it has no transactions in the requested window. Keeping the zero
    # observations lets the UI distinguish "no demand" from missing data.
    if filters.product and filters.start_date and filters.end_date:
        has_product = any(
            product.casefold() == filters.product.casefold()
            for product in result
        )
        if not has_product:
            first_period = _period_key(filters.start_date, daily)
            last_period = _period_key(filters.end_date, daily)
            result[filters.product] = [
                HistoricalDemandPoint(
                    period=period,
                    quantity=0,
                    transaction_count=0,
                )
                for period in _period_range(first_period, last_period, daily)
            ]
    return result


def _regression(values: list[int]) -> RegressionResult:
    count = len(values)
    sum_x = count * (count - 1) / 2
    sum_y = sum(values)
    sum_xy = sum(index * value for index, value in enumerate(values))
    sum_xx = sum(index * index for index in range(count))
    denominator = count * sum_xx - sum_x * sum_x
    slope = (count * sum_xy - sum_x * sum_y) / denominator if denominator else 0.0
    intercept = (sum_y - slope * sum_x) / count
    return RegressionResult(slope=round(slope, 4), intercept=round(intercept, 4))
def _calculate_accuracy(
    actual: list[int],
    predicted: list[float],
) -> dict[str, Optional[float]]:
    """
    Evaluate forecast performance.

    Metrics:
    - WAPE: Weighted Absolute Percentage Error
    - MAE: Mean Absolute Error
    - RMSE: Root Mean Squared Error
    - Forecast Score: 100 - WAPE

    WAPE is used instead of MAPE because the dataset
    contains many zero-demand periods.
    """

    if not actual or not predicted:
        return {
            "wape": None,
            "mae": None,
            "rmse": None,
            "forecast_score": None,
        }

    pairs = list(zip(actual, predicted))

    # -----------------------------
    # MAE
    # -----------------------------
    absolute_errors = [
        abs(actual_value - predicted_value)
        for actual_value, predicted_value in pairs
    ]

    mae = sum(absolute_errors) / len(absolute_errors)

    # -----------------------------
    # RMSE
    # -----------------------------
    squared_errors = [
        (actual_value - predicted_value) ** 2
        for actual_value, predicted_value in pairs
    ]

    rmse = (
        sum(squared_errors) / len(squared_errors)
    ) ** 0.5

    # -----------------------------
    # WAPE
    # -----------------------------
    total_actual = sum(
        abs(actual_value)
        for actual_value, _ in pairs
    )

    if total_actual == 0:
        wape = None
        forecast_score = None
    else:
        total_absolute_error = sum(absolute_errors)

        wape = (
            total_absolute_error
            / total_actual
        ) * 100

        forecast_score = max(
            0.0,
            100.0 - wape
        )

    return {
        "wape": round(wape, 2) if wape is not None else None,
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "forecast_score": (
            round(forecast_score, 2)
            if forecast_score is not None
            else None
        ),
    }
def _calculate_historical_accuracy(
    values: list[int],
) -> dict[str, Optional[float]]:
    """
    Historical backtesting evaluation.

    The most recent 20% of observations are held out
    as a test set and predicted using a regression model
    trained on the earlier observations.
    """

    empty_result = {
        "wape": None,
        "mae": None,
        "rmse": None,
        "forecast_score": None,
    }

    # Need enough observations for train/test evaluation
    if len(values) < 6:
        print(
            "[Prediction Accuracy] "
            "Not enough historical data for backtesting."
        )
        return empty_result

    # Use 20% for testing, minimum 2 observations
    test_size = max(
        2,
        round(len(values) * 0.2),
    )

    train_size = len(values) - test_size

    # Need at least 3 observations for training
    if train_size < 3:
        print(
            "[Prediction Accuracy] "
            "Not enough training data."
        )
        return empty_result

    train_values = values[:train_size]
    actual_values = values[train_size:]

    # Train regression on historical training data
    regression = _regression(train_values)

    predicted_values = []

    for index in range(
        train_size,
        len(values),
    ):
        prediction = (
            regression.intercept
            + regression.slope * index
        )

        # Demand cannot be negative
        prediction = max(0, prediction)

        predicted_values.append(prediction)

    # Calculate evaluation metrics
    metrics = _calculate_accuracy(
        actual_values,
        predicted_values,
    )

    # Debug information
    print(
        "\n[Accuracy Backtest]"
        f"\n  All values: {values}"
        f"\n  Training values: {train_values}"
        f"\n  Actual test values: {actual_values}"
        f"\n  Predicted test values: "
        f"{[round(value, 2) for value in predicted_values]}"
        f"\n  WAPE: {metrics['wape']}%"
        f"\n  MAE: {metrics['mae']} units"
        f"\n  RMSE: {metrics['rmse']} units"
        f"\n  Forecast Score: "
        f"{metrics['forecast_score']}%"
    )

    return metrics

def _demand_comparison(values: list[int]) -> tuple[float, float, Optional[float]]:
    window = min(3, len(values) // 2)
    if window == 0:
        average = sum(values) / len(values) if values else 0.0
        return average, 0.0, None
    previous = sum(values[-2 * window : -window]) / window
    recent = sum(values[-window:]) / window
    growth = None if previous == 0 else ((recent - previous) / previous) * 100
    return recent, previous, growth


def _direction(slope: float, average: float) -> str:
    # Project rule: a monthly slope within 2% of mean demand is treated as stable.
    threshold = max(abs(average) * STABLE_SLOPE_RATIO, 0.01)
    if slope > threshold:
        return "Increasing"
    if slope < -threshold:
        return "Decreasing"
    return "Stable"


def _prediction_reasons(direction: str, growth: Optional[float], predicted: int, recent: float) -> list[str]:
    article = "an" if direction == "Increasing" else "a"
    reasons = [f"Historical demand shows {article} {direction.lower()} direction."]
    if growth is not None:
        verb = "increased" if growth > 0 else "decreased" if growth < 0 else "did not change"
        reasons.append(f"Demand {verb} by {abs(growth):.1f}% compared with the previous period average.")
    if predicted > recent:
        reasons.append("Predicted demand is higher than recent average demand.")
    elif predicted < recent:
        reasons.append("Predicted demand is lower than recent average demand.")
    return reasons


async def get_prediction(
    filters: DashboardFilters,
    product: str,
    periods: int = 1,
) -> DemandPredictionResponse:

    product = product.strip()

    series_by_product = await _historical_by_product(
        filters.model_copy(update={"product": product})
    )

    series = series_by_product.get(product)

    if series is None:
        # Product matching is case-insensitive.
        series = next(
            (
                points
                for name, points in series_by_product.items()
                if name.casefold() == product.casefold()
            ),
            None,
        )

    if not series or len(series) < MIN_PREDICTION_PERIODS:
        return DemandPredictionResponse(
            available=False,
            message=(
                f"Insufficient historical data. "
                f"At least {MIN_PREDICTION_PERIODS} "
                f"{'daily' if _uses_daily_periods(filters) else 'monthly'} observations are required."
            ),
            product=product,
            historical_demand=series or [],
        )

    # -----------------------------------------
    # Historical demand values
    # -----------------------------------------
    values = [point.quantity for point in series]

    # -----------------------------------------
    # Calculate historical prediction accuracy
    # -----------------------------------------
    accuracy_metrics = _calculate_historical_accuracy(values)

    print(
        f"\n[Prediction Accuracy] {product}"
        f"\n  WAPE: {accuracy_metrics['wape']}%"
        f"\n  MAE: {accuracy_metrics['mae']} units"
        f"\n  RMSE: {accuracy_metrics['rmse']} units"
        f"\n  Forecast Score: "
        f"{accuracy_metrics['forecast_score']}%"
    )

    # -----------------------------------------
    # Train final model using ALL historical data
    # -----------------------------------------
    regression = _regression(values)

    recent, previous, growth = _demand_comparison(values)

    direction = _direction(
        regression.slope,
        sum(values) / len(values),
    )

    # -----------------------------------------
    # Generate future forecast
    # -----------------------------------------
    forecast = [
        ForecastPoint(
            period=_next_period(
                series[-1].period,
                offset,
            ),
            quantity=max(
                0,
                round(
                    regression.intercept
                    + regression.slope
                    * (len(values) - 1 + offset)
                ),
            ),
        )
        for offset in range(1, periods + 1)
    ]

    predicted = forecast[0].quantity

    # -----------------------------------------
    # Return prediction response
    # -----------------------------------------
    return DemandPredictionResponse(
        available=True,
        product=product,
        historical_demand=series,
        recent_average_demand=round(recent, 2),
        previous_average_demand=round(previous, 2),
        growth_percentage=(
            round(growth, 2)
            if growth is not None
            else None
        ),
        trend_direction=direction,
        predicted_period=forecast[0].period,
        predicted_demand=predicted,
        forecast=forecast,
        regression=regression,
        reasons=_prediction_reasons(
            direction,
            growth,
            predicted,
            recent,
        ),
    )
def _trend_status(score: Optional[float]) -> Optional[str]:
    if score is None:
        return None
    if score >= 80:
        return "Strongly Trending"
    if score >= 60:
        return "Trending"
    if score >= 40:
        return "Stable"
    if score >= 20:
        return "Declining"
    return "Strongly Declining"


def _internal_demand_score(
    recent: float,
    previous: float,
    growth: Optional[float],
    direction: Optional[str],
) -> float:
    """Map transaction momentum to the existing fixed 0-100 trend bands."""
    if recent <= 0 and previous <= 0:
        return 0.0
    if growth is not None:
        return round(max(0.0, min(100.0, 50.0 + growth / 2.0)), 2)
    if previous <= 0 < recent:
        return 80.0
    return {"Increasing": 70.0, "Decreasing": 30.0}.get(direction or "", 50.0)


def _trend_reasons(
    score: Optional[float],
    direction: Optional[str],
    growth: Optional[float],
    *,
    external: bool = True,
) -> list[str]:
    reasons: list[str] = []
    if growth is not None:
        verb = "increased" if growth > 0 else "decreased" if growth < 0 else "did not change"
        reasons.append(f"Demand {verb} by {abs(growth):.1f}% compared with the previous period average.")
    if direction:
        reasons.append(f"Historical demand direction is {direction.lower()}.")
    if score is not None:
        score_type = "external trend" if external else "transaction-based demand"
        reasons.append(f"The latest {score_type} score is {score:.1f} out of 100 ({_trend_status(score)}).")
    return reasons


async def _get_product_trends_uncached(
    filters: DashboardFilters,
    limit: int = 10,
) -> ProductTrendsResponse:
    query: dict[str, Any] = {}

    if filters.product:
        query["product_name"] = filters.product

    trend_cursor = (
        get_database()[
            os.getenv(
                "MONGODB_TRENDS_COLLECTION",
                "product_trends",
            )
        ]
        .find(
            query,
            {
                "_id": 0,
                "product_name": 1,
                "date": 1,
                "region": 1,
                "trend_score": 1,
                "source": 1,
            },
        )
        .sort("date", -1)
    )
    history = await _historical_by_product(filters)
    trend_docs = await trend_cursor.to_list(length=None)

    docs_by_product: dict[
        str,
        list[dict[str, Any]],
    ] = defaultdict(list)

    for document in trend_docs:
        product_name = str(
            document.get("product_name", "")
        ).strip()

        if product_name:
            docs_by_product[product_name].append(document)

    items: list[ProductTrendResponse] = []

    for product, series in history.items():
        values = [point.quantity for point in series]
        recent, previous, growth = _demand_comparison(values)

        direction = (
            _direction(
                _regression(values).slope,
                sum(values) / len(values),
            )
            if len(values) >= 2
            else None
        )

        product_documents = docs_by_product.get(product, [])
        latest_documents: list[dict[str, Any]] = []

        if product_documents:
            latest_date = max(
                document.get("date") or datetime.min
                for document in product_documents
            )

            latest_documents = [
                document
                for document in product_documents
                if document.get("date") == latest_date
            ]

        scores = [
            float(document["trend_score"])
            for document in latest_documents
            if document.get("trend_score") is not None
        ]

        external_score = (
            round(sum(scores) / len(scores), 2)
            if scores
            else None
        )
        score = external_score if external_score is not None else _internal_demand_score(
            recent,
            previous,
            growth,
            direction,
        )

        representative = (
            max(
                latest_documents,
                key=lambda document: float(
                    document.get(
                        "trend_score",
                        float("-inf"),
                    )
                ),
            )
            if latest_documents
            else {}
        )

        trend_date = representative.get("date")

        items.append(
            ProductTrendResponse(
                product=product,
                trend_score=score,
                trend_status=_trend_status(score),
                trend_direction=direction,
                demand_growth=(
                    round(growth, 2)
                    if growth is not None
                    else None
                ),
                region=representative.get("region") or "All locations",
                source=representative.get("source") or "Internal transaction history",
                trend_period=(
                    trend_date.isoformat()
                    if hasattr(trend_date, "isoformat")
                    else str(trend_date)
                    if trend_date
                    else None
                ),
                recent_demand=round(recent, 2),
                reasons=_trend_reasons(
                    score,
                    direction,
                    growth,
                    external=external_score is not None,
                ),
            )
        )

    items.sort(
        key=lambda item: (
            item.trend_score is not None,
            item.trend_score or -1,
            item.recent_demand or 0,
        ),
        reverse=True,
    )

    return ProductTrendsResponse(
        items=items[:limit],
        trend_status_rule=TREND_STATUS_RULE,
    )


async def get_product_trends(
    filters: DashboardFilters,
    limit: int = 10,
) -> ProductTrendsResponse:
    cache_key = (
        filters.start_date.isoformat() if filters.start_date else "",
        filters.end_date.isoformat() if filters.end_date else "",
        (filters.category or "").casefold(),
        (filters.product or "").casefold(),
        limit,
    )
    cached = _trend_cache.get(cache_key)
    if cached and time.monotonic() - cached[0] < TREND_CACHE_SECONDS:
        return cached[1]

    async with _trend_cache_lock:
        cached = _trend_cache.get(cache_key)
        if cached and time.monotonic() - cached[0] < TREND_CACHE_SECONDS:
            return cached[1]
        result = await _get_product_trends_uncached(filters, limit)
        _trend_cache[cache_key] = (time.monotonic(), result)
        return result
