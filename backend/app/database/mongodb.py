import logging
import os
from typing import Optional

import certifi
from motor.motor_asyncio import (
    AsyncIOMotorClient,
    AsyncIOMotorCollection,
    AsyncIOMotorDatabase,
)

from app.database.indexes import ensure_indexes

logger = logging.getLogger(__name__)

_client: Optional[AsyncIOMotorClient] = None
_db: Optional[AsyncIOMotorDatabase] = None
_mongodb_connected: bool = False
_mongodb_error: Optional[str] = None


def get_mongodb_uri() -> str:
    return os.getenv("MONGODB_URI", "mongodb://localhost:27017")


def get_mongodb_db_name() -> str:
    return os.getenv("MONGODB_DB", "fashion_shop")


def get_sales_collection_name() -> str:
    return os.getenv("MONGODB_COLLECTION", "sales")


def is_mongodb_connected() -> bool:
    return _mongodb_connected


def get_mongodb_error() -> Optional[str]:
    return _mongodb_error


async def connect_to_mongodb() -> None:
    global _client, _db, _mongodb_connected, _mongodb_error

    if _client is not None:
        return

    _client = AsyncIOMotorClient(
        get_mongodb_uri(),
        tlsCAFile=certifi.where(),
        serverSelectionTimeoutMS=5000,
        connectTimeoutMS=5000,
        maxPoolSize=20,
        minPoolSize=5,
    )
    _db = _client[get_mongodb_db_name()]

    try:
        await _client.admin.command("ping")
        await ensure_indexes(_db)
        _mongodb_connected = True
        _mongodb_error = None
    except Exception as exc:
        # Keep the API server alive so /api/health and /api/auth/login stay
        # reachable instead of triggering Nginx 502 Bad Gateway responses.
        _mongodb_connected = False
        _mongodb_error = str(exc)
        logger.warning("MongoDB unreachable during startup: %s", exc)


async def close_mongodb_connection() -> None:
    global _client, _db, _mongodb_connected, _mongodb_error
    if _client is not None:
        _client.close()
    _client = None
    _db = None
    _mongodb_connected = False
    _mongodb_error = None


def get_database() -> AsyncIOMotorDatabase:
    if _db is None:
        raise RuntimeError(
            "MongoDB is not connected. Call connect_to_mongodb() first."
        )
    return _db


def get_sales_collection() -> AsyncIOMotorCollection:
    return get_database()[get_sales_collection_name()]
