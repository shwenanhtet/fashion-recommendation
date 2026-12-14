from typing import Optional

from pydantic import BaseModel, Field


class HistoricalDemandPoint(BaseModel):
    period: str
    quantity: int
    transaction_count: int


class RegressionResult(BaseModel):
    slope: float
    intercept: float


class ForecastPoint(BaseModel):
    period: str
    quantity: int


class DemandPredictionResponse(BaseModel):
    available: bool
    message: Optional[str] = None
    product: str
    historical_demand: list[HistoricalDemandPoint] = Field(default_factory=list)
    recent_average_demand: Optional[float] = None
    previous_average_demand: Optional[float] = None
    growth_percentage: Optional[float] = None
    trend_direction: Optional[str] = None
    predicted_period: Optional[str] = None
    predicted_demand: Optional[int] = None
    forecast: list[ForecastPoint] = Field(default_factory=list)
    regression: Optional[RegressionResult] = None
    reasons: list[str] = Field(default_factory=list)


class ProductTrendResponse(BaseModel):
    product: str
    trend_score: Optional[float] = None
    trend_status: Optional[str] = None
    trend_direction: Optional[str] = None
    demand_growth: Optional[float] = None
    region: Optional[str] = None
    source: Optional[str] = None
    trend_period: Optional[str] = None
    recent_demand: Optional[float] = None
    reasons: list[str] = Field(default_factory=list)


class ProductTrendsResponse(BaseModel):
    items: list[ProductTrendResponse]
    trend_status_rule: str
