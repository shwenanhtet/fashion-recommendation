import asyncio
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo.errors import PyMongoError

PROJECT_DIR = Path(__file__).resolve().parent.parent
ROOT_ENV_FILE = PROJECT_DIR / ".env"
ENV_DIR_FILE = PROJECT_DIR / "env" / ".env"
load_dotenv(ROOT_ENV_FILE if ROOT_ENV_FILE.exists() else ENV_DIR_FILE)

from app.database.mongodb import (
    close_mongodb_connection,
    connect_to_mongodb,
    get_mongodb_error,
    is_mongodb_connected,
)
from app.models.dashboard_models import DashboardFilters
from app.routes.auth import router as auth_router
from app.routes.dashboard import router as dashboard_router
from app.routes.inventory import router as inventory_router
from app.routes.product_analysis import router as product_analysis_router
from app.routes.products import router as products_router
from app.routes.transactions import router as transactions_router
from app.routes.trends_predictions import router as trends_predictions_router
from app.services.inventory_filter_service import get_inventory_filters
from app.services.recommendation_service import get_item_recommendations
from app.services.trend_prediction_service import get_product_trends

DEFAULT_CORS_ORIGINS = (
    "https://fashion-recommendation.pages.dev,"
    "http://localhost:3000,"
    "http://127.0.0.1:3000,"
    "http://localhost:5173,"
    "http://127.0.0.1:5173,"
    "http://localhost:4173,"
    "http://127.0.0.1:4173"
)


def _get_cors_origins() -> list[str]:
    """Return allowed browser origins for credentialed CORS requests."""
    raw_origins = os.getenv("CORS_ORIGINS", DEFAULT_CORS_ORIGINS)
    origins = [
        origin.strip().rstrip("/")
        for origin in raw_origins.split(",")
        if origin.strip()
    ]
    return origins or [
        "https://fashion-recommendation.pages.dev",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]


def _get_cors_origin_regex() -> Optional[str]:
    regex = os.getenv("CORS_ORIGIN_REGEX", "").strip()
    return regex or None


async def _warm_slow_page_data() -> None:
    # Let the first dashboard request take priority, then prepare data used by
    # pages the user is likely to visit next. Failures are handled by the real
    # endpoint when it is requested and must not stop application startup.
    await asyncio.sleep(2)
    if not is_mongodb_connected():
        return
    for load in (
        lambda: get_inventory_filters(),
        lambda: get_product_trends(DashboardFilters(), limit=40),
        lambda: get_item_recommendations(page_size=1),
    ):
        try:
            await load()
        except Exception:
            # A later endpoint request will report a real Atlas error.
            continue


@asynccontextmanager
async def lifespan(app: FastAPI):
    await connect_to_mongodb()
    warmup_task = asyncio.create_task(_warm_slow_page_data())
    try:
        yield
    finally:
        warmup_task.cancel()
        await close_mongodb_connection()


app = FastAPI(
    title="Pink Clover Fashion Shop Analytics API",
    description="Module 2 - Dashboard API for DAM Capstone Project",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_cors_origins(),
    allow_origin_regex=_get_cors_origin_regex(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(dashboard_router)
app.include_router(product_analysis_router)
app.include_router(inventory_router)
app.include_router(products_router)
app.include_router(trends_predictions_router)
app.include_router(transactions_router)


@app.exception_handler(PyMongoError)
async def pymongo_exception_handler(_request: Request, exc: PyMongoError):
    return JSONResponse(
        status_code=503,
        content={
            "detail": (
                "Database connection failed. Verify MONGODB_URI in backend/.env "
                f"and ensure MongoDB is reachable ({type(exc).__name__})."
            )
        },
    )


@app.get("/")
async def root():
    return {
        "service": "Pink Clover Fashion Shop Analytics API",
        "docs": "/docs",
        "health": "/api/health",
    }


@app.get("/api/health")
async def health_check():
    payload = {
        "status": "ok",
        "module": "dashboard-and-product-analysis",
        "data_source": "mongodb",
        "database_connected": is_mongodb_connected(),
    }
    db_error = get_mongodb_error()
    if db_error:
        payload["database_error"] = db_error
    return payload
