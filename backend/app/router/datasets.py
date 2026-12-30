import io
import json
import re
import numpy as np
import pandas as pd
from fastapi import APIRouter, UploadFile, File, Query, HTTPException, Response
from app.services.utils import (
    dataset_id_for,
    file_sha256,
    is_current,
    load_meta,
    profile_columns,
    read_csv,
    save_dataset,
    touch,
)
from app.services.charts import ChartError, build_chart
from app.config import USE_BLOB, DATA_DIR, DATASET_TTL_HOURS, MAX_UPLOAD_MB
from app.schemas.charts import ChartRequest

if USE_BLOB:
    from app.services import private_store

router = APIRouter(
    prefix="/datasets",
    tags=["datasets"],
)


NOT_FOUND = (
    f"This dataset doesn't exist or has expired. Uploads are deleted after "
    f"{DATASET_TTL_HOURS:g} hours, so upload the CSV again."
)


def load_dataset(dataset_id: str) -> tuple[pd.DataFrame, dict]:
    # IDs are 32 hex chars; anything else (e.g. "..") must not reach the filesystem
    if not re.fullmatch(r"[0-9a-f]{32}", dataset_id):
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    if USE_BLOB:
        data = private_store.fetch(dataset_id)
        if data is None:
            raise HTTPException(status_code=404, detail=NOT_FOUND)
        return data
    meta = load_meta(dataset_id)
    if meta is None:
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    return pd.read_parquet(DATA_DIR / dataset_id / "data.parquet"), meta


@router.get("/lookup")
def lookup(sha256: str = Query(..., pattern=r"^[0-9a-f]{64}$")):
    """Lets the client skip uploading a file the server already has."""
    dataset_id = dataset_id_for(sha256)
    if USE_BLOB:
        result = private_store.fetch(dataset_id, renew=True)
        if result is None:
            raise HTTPException(status_code=404, detail="Dataset not found")
        return result
    meta = load_meta(dataset_id)
    if meta is None or not is_current(meta):
        raise HTTPException(status_code=404, detail="Dataset not found")
    # Counts as uploading it again, so restart its expiry clock
    return touch(dataset_id, meta)

@router.post("")
def upload_csv(file: UploadFile = File(...)):
    # Read at most one byte past the limit, so an oversized file isn't loaded whole
    max_bytes = int(MAX_UPLOAD_MB * 1024 * 1024)
    content = file.file.read(max_bytes + 1)
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"That file is over the {MAX_UPLOAD_MB:g} MB limit. Try a smaller CSV, or filter it down first.",
        )
    return parse_upload(content, file.filename)


@router.post("/parts/{upload}")
def upload_part(
    upload: str,
    index: int = Query(ge=0, le=4),
    count: int = Query(ge=2, le=5),
    digest: str = Query(pattern=r"^[0-9a-f]{64}$"),
    file: UploadFile = File(...),
):
    if not USE_BLOB or not re.fullmatch(r"[0-9a-f]{32}", upload):
        raise HTTPException(400, "Invalid upload")
    data = file.file.read(private_store.PART_SIZE + 1)
    content = private_store.receive_part(upload, index, count, digest, data)
    if content is None:
        return {"received": index}
    return parse_upload(content, file.filename)


def parse_upload(content, filename):
    dataset_id = dataset_id_for(file_sha256(content))
    meta = None if USE_BLOB else load_meta(dataset_id)
    if meta is not None and is_current(meta):
        return touch(dataset_id, meta)

    try:
        df, source = read_csv(io.BytesIO(content))
    except (pd.errors.EmptyDataError, pd.errors.ParserError) as e:
        raise HTTPException(status_code=400, detail=f"Couldn't read this file as a CSV: {e}")
    source["filename"] = filename
    if USE_BLOB:
        return private_store.save(dataset_id, df, source)
    return save_dataset(dataset_id, df, source)

@router.get("/{dataset_id}/preview")
def preview(dataset_id: str, limit: int = Query(20, ge=1, le=500)):
    df, meta = load_dataset(dataset_id)
    df = df.head(limit)
    # Show dates the way they looked in the CSV, not as ISO strings with milliseconds
    for col in df.select_dtypes(include="datetime").columns:
        has_time = (df[col].dropna().dt.normalize() != df[col].dropna()).any()
        df[col] = df[col].dt.strftime("%Y-%m-%d %H:%M:%S" if has_time else "%Y-%m-%d")
    df = df.replace({np.nan: None})
    records = json.loads(df.to_json(orient="records"))
    return {"columns": list(df.columns), "rows": records, "expires_at": meta["expires_at"]}

@router.get("/{dataset_id}/columns")
def columns(dataset_id: str):
    df, meta = load_dataset(dataset_id)
    return {"rows": len(df), "columns": profile_columns(df), "expires_at": meta["expires_at"]}

@router.post("/{dataset_id}/charts")
def create_chart(dataset_id: str, req: ChartRequest):
    df, meta = load_dataset(dataset_id)
    try:
        figure, info, steps = build_chart(df, req, meta)
    except ChartError as e:
        raise HTTPException(status_code=400, detail=str(e))
    # The figure is already JSON; splice it in rather than parsing and re-encoding it
    return Response(
        content=f'{{"figure":{figure},"info":{json.dumps(info)},"steps":{json.dumps(steps)}}}',
        media_type="application/json",
    )
