import asyncio
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import CLEANUP_INTERVAL_MINUTES, CORS_ORIGIN_REGEX, CORS_ORIGINS
from app.router import datasets, health
from app.services.utils import delete_expired

logger = logging.getLogger("uvicorn.error")


async def delete_expired_forever():
    """Deletes expired uploads on startup and then every few minutes."""
    while True:
        try:
            removed = await asyncio.to_thread(delete_expired)
            if removed:
                logger.info("Deleted %d expired dataset(s)", removed)
        except Exception:
            # Keep the loop alive; the next run tries again
            logger.exception("Failed to delete expired datasets")
        await asyncio.sleep(CLEANUP_INTERVAL_MINUTES * 60)


@asynccontextmanager
async def lifespan(app: FastAPI):
    cleanup = asyncio.create_task(delete_expired_forever())
    yield
    cleanup.cancel()


app =FastAPI(title="CSV Reports API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_origin_regex=CORS_ORIGIN_REGEX,
    allow_methods=["*"],
    allow_headers=["*"]
)
app.include_router(datasets.router)
app.include_router(health.router)
