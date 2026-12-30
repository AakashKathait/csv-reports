import asyncio
import logging
import os
import secrets
from contextlib import asynccontextmanager
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from app.config import USE_BLOB, CLEANUP_INTERVAL_MINUTES, CORS_ORIGIN_REGEX, CORS_ORIGINS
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
    if USE_BLOB:
        yield
        return
    cleanup = asyncio.create_task(delete_expired_forever())
    yield
    cleanup.cancel()


app = FastAPI(title="CSV Reports API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_origin_regex=CORS_ORIGIN_REGEX,
    allow_methods=["*"],
    allow_headers=["*"]
)
@app.middleware("http")
async def no_dataset_cache(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/datasets"):
        response.headers["Cache-Control"] = "private, no-store"
    return response


app.include_router(datasets.router)
app.include_router(health.router)


@app.get("/internal/cleanup", include_in_schema=False)
def remove_expired(authorization: str = Header(default="")):
    secret = os.getenv("CRON_SECRET")
    if not USE_BLOB or not secret or not secrets.compare_digest(
        authorization.encode(), f"Bearer {secret}".encode()
    ):
        raise HTTPException(status_code=403, detail="Forbidden")
    from app.services.private_store import cleanup
    return {"removed": cleanup()}
