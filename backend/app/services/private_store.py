"""Vercel storage. Only the API can read blobs. No user-supplied object URLs."""
import io
import json
import logging
import time
from datetime import datetime, timezone

import pyarrow as pa
import pyarrow.parquet as pq
from fastapi import HTTPException
from vercel.blob import BlobError, BlobNotFoundError, BlobPreconditionFailedError, sync

from app.config import DATASET_TTL_HOURS, MAX_UPLOAD_MB
from app.services.utils import PARSER_VERSION, _with_expiry, file_sha256

LOG = logging.getLogger(__name__)
PREFIX = "csv-v1/"
PART_SIZE = 4 * 1024 * 1024
TTL = DATASET_TTL_HOURS * 3600


def _write(path, body):
    sync.put_blob(path, body, access="private", allow_overwrite=True,
                  content_type="application/octet-stream", cache_control_max_age=60)


def _persist(dataset_id, table, source):
    # Keep the data and parser settings in one object so a failed write
    # cannot leave an inconsistent metadata/data pair.
    now = time.time()
    meta = {"id": dataset_id, "rows": table.num_rows, "source": source,
            "parser_version": PARSER_VERSION, "uploaded_at": now}
    fields = dict(table.schema.metadata or {})
    fields[b"csv_meta"] = json.dumps(meta).encode()
    buf = io.BytesIO()
    pq.write_table(table.replace_schema_metadata(fields), buf)
    _write(f"{PREFIX}datasets/{dataset_id}.parquet", buf.getvalue())
    return _with_expiry(meta, now)


def save(dataset_id, df, source):
    return _persist(dataset_id, pa.Table.from_pandas(df, preserve_index=False), source)


def fetch(dataset_id, *, renew=False):
    try:
        path = f"{PREFIX}datasets/{dataset_id}.parquet"
        if renew:
            # Probe the metadata API before download. A GET for an as-yet
            # missing object can cache a negative result across an upload.
            sync.head_blob(path)
        obj = sync.get_blob(path, access="private")
    except BlobNotFoundError:
        return None
    table = pq.read_table(pa.BufferReader(obj.body), use_threads=False)
    meta = json.loads(table.schema.metadata[b"csv_meta"])
    if meta["parser_version"] != PARSER_VERSION or time.time() >= meta["uploaded_at"] + TTL:
        return None
    if renew:
        return _persist(dataset_id, table, meta["source"])
    return table.to_pandas(), _with_expiry(meta, meta["uploaded_at"])


def receive_part(upload, index, count, digest, data):
    """Return the combined bytes on the last part. The caller validates all path inputs."""
    limit = int(MAX_UPLOAD_MB * 1024 * 1024)
    if index >= count or (count - 1) * PART_SIZE >= limit:
        raise HTTPException(400, "Invalid part number or upload size")
    if not 0 < len(data) <= PART_SIZE or (index < count - 1 and len(data) != PART_SIZE):
        raise HTTPException(400, "Invalid part length")
    paths = [f"{PREFIX}parts/{upload}/{i}" for i in range(count - 1)]
    if index < count - 1:
        _write(paths[index], data)
        return None
    try:
        previous = [sync.get_blob(p, access="private").body for p in paths]
    except BlobNotFoundError:
        raise HTTPException(409, "Incomplete upload. Please select the CSV again.")
    content = b"".join([*previous, data])
    if len(content) > limit or file_sha256(content) != digest:
        raise HTTPException(400, "Upload size or checksum mismatch")
    try:
        sync.delete_blob(paths)
    except BlobError:
        LOG.warning("Temporary upload parts will be removed by the next cleanup")
    return content


def cleanup():
    now = datetime.now(timezone.utc)
    removed = 0
    for item in sync.query_blobs(prefix=PREFIX):
        ttl = 3600 if item.pathname.startswith(PREFIX + "parts/") else TTL
        if (now - item.uploaded_at).total_seconds() >= ttl:
            try:
                # A simultaneous repeat upload may have refreshed the object.
                sync.delete_blob(item.url, if_match=item.etag)
                removed += 1
            except (BlobPreconditionFailedError, BlobNotFoundError):
                continue
    return removed
