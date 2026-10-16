import hashlib
import json
import shutil
import time
import warnings
from datetime import datetime, timezone
import numpy as np
import pandas as pd
from pandas.api.types import (
    is_bool_dtype,
    is_datetime64_any_dtype,
    is_numeric_dtype,
    is_object_dtype,
    is_string_dtype,
)
from app.config import DATA_DIR, DATASET_TTL_HOURS

# Bump when parsing changes, so cached uploads get parsed again
PARSER_VERSION = 5

# Up to this many distinct values, a column is treated as categories
CATEGORY_MAX_UNIQUE = 50

# Year-first dates like 2026-09-01
ISO_DATE = r"\d{4}-\d{1,2}-\d{1,2}"

# "1,299" or "-12,345.67", but not "1,2,3"
THOUSANDS = r"-?\d{1,3}(?:,\d{3})+(?:\.\d+)?"


def dataset_id_for(sha256: str) -> str:
    """
    Derives a dataset ID from the SHA-256 hex digest of the uploaded file,
    so uploading the same bytes again resolves to the same dataset.
    """
    return sha256[:32]


def file_sha256(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def _uploaded_at(meta: dict, meta_path) -> float:
    # Datasets saved before expiry existed have no uploaded_at; use the file's age
    return meta.get("uploaded_at") or meta_path.stat().st_mtime


def _with_expiry(meta: dict, uploaded_at: float) -> dict:
    """Adds when the dataset will be deleted, as an ISO 8601 UTC time."""
    expires = uploaded_at + DATASET_TTL_HOURS * 3600
    return {**meta, "expires_at": datetime.fromtimestamp(expires, timezone.utc).isoformat()}


def load_meta(dataset_id: str) -> dict | None:
    """
    Returns the stored metadata for a dataset, or None if it doesn't exist
    or has expired (an expired dataset is deleted on the spot).
    meta.json is written last, so its presence means the dataset is complete.
    """
    meta_path = DATA_DIR / dataset_id / "meta.json"
    if not meta_path.exists():
        return None
    meta = json.loads(meta_path.read_text())
    uploaded_at = _uploaded_at(meta, meta_path)
    if time.time() - uploaded_at > DATASET_TTL_HOURS * 3600:
        delete_dataset(dataset_id)
        return None
    return _with_expiry(meta, uploaded_at)


def touch(dataset_id: str, meta: dict) -> dict:
    """Restarts a dataset's expiry clock, e.g. when the same file is uploaded again."""
    now = time.time()
    stored = {k: v for k, v in meta.items() if k != "expires_at"}
    (DATA_DIR / dataset_id / "meta.json").write_text(json.dumps({**stored, "uploaded_at": now}, indent=2))
    return _with_expiry(stored, now)


def delete_dataset(dataset_id: str) -> None:
    shutil.rmtree(DATA_DIR / dataset_id, ignore_errors=True)


def delete_expired() -> int:
    """
    Deletes every expired dataset, plus leftovers from uploads that failed
    before writing meta.json. Returns how many were deleted.
    """
    if not DATA_DIR.exists():
        return 0
    removed = 0
    for dataset_dir in DATA_DIR.iterdir():
        if not dataset_dir.is_dir():
            continue
        if (dataset_dir / "meta.json").exists():
            # load_meta deletes the dataset if it has expired
            if load_meta(dataset_dir.name) is None:
                removed += 1
        elif time.time() - dataset_dir.stat().st_mtime > 3600:
            delete_dataset(dataset_dir.name)
            removed += 1
    return removed


def is_current(meta: dict) -> bool:
    """Whether a cached dataset was parsed by the current parser."""
    return meta.get("parser_version") == PARSER_VERSION


def read_csv(file) -> tuple[pd.DataFrame, dict]:
    """
    Reads a CSV file and returns a pandas DataFrame.

    Args:
        file: The uploaded CSV file.

    Returns:
        The loaded DataFrame, and how it was read (the encoding and which
        columns were converted), so the chart builder can show the code.
    """
    # Excel on Windows saves CSVs in the system code page, not UTF-8:
    # cp932 (Shift-JIS) on Japanese systems, cp1252 on Western ones
    for encoding in ("utf-8-sig", "cp932", "cp1252", "latin-1"):
        try:
            file.seek(0)
            df = pd.read_csv(file, encoding=encoding)
            df, conversions = infer_types(df.replace([np.inf, -np.inf], np.nan))
            return df, {"encoding": encoding, "conversions": conversions}
        except UnicodeDecodeError:
            continue


def infer_types(df: pd.DataFrame) -> tuple[pd.DataFrame, list[dict]]:
    """
    Converts text columns that hold numbers or dates to real numeric and
    datetime columns. read_csv leaves "1,299" and "2026-09-09 15:35" as
    text, which can't be summed, averaged or grouped by month.
    A column is only converted when every non-empty value parses.

    Returns:
        The DataFrame, and a record of each conversion made.
    """
    conversions = []
    for col in df.columns:
        s = df[col]
        if not (is_string_dtype(s) or is_object_dtype(s)):
            continue
        values = s.dropna().astype(str).str.strip()
        if values.empty:
            continue

        cleaned = values.mask(values.str.fullmatch(THOUSANDS), values.str.replace(",", "", regex=False))
        numbers = pd.to_numeric(cleaned, errors="coerce")
        if numbers.notna().all():
            df[col] = numbers.reindex(s.index)
            conversions.append({
                "column": col,
                "to": "number",
                "thousands": bool(values.str.contains(",", regex=False).any()),
            })
            continue

        # Dates always contain a digit; without this check words like "May" parse as dates
        if not values.str.contains(r"\d").all():
            continue
        dayfirst = _is_dayfirst(values)
        if dayfirst is None:
            continue
        sample = values.sample(min(len(values), 500), random_state=0)
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                if _parse_dates(sample, dayfirst).isna().any():
                    continue
                dates = _parse_dates(values, dayfirst)
        except (ValueError, TypeError, OverflowError):
            continue
        if dates.notna().all() and is_datetime64_any_dtype(dates):
            df[col] = dates.reindex(s.index)
            conversions.append({
                "column": col,
                "to": "datetime",
                "dayfirst": dayfirst,
                "has_iso": bool(values.str.match(ISO_DATE).any()),
            })
    return df, conversions


def _parse_dates(values: pd.Series, dayfirst: bool) -> pd.Series:
    # dayfirst also flips ISO dates (2026-09-01 becomes 9 January), so
    # year-first values are parsed as ISO and only the rest use dayfirst
    iso = values.str.match(ISO_DATE)
    parts = [
        pd.to_datetime(values[iso], errors="coerce", format="ISO8601"),
        pd.to_datetime(values[~iso], errors="coerce", format="mixed", dayfirst=dayfirst),
    ]
    return pd.concat([p for p in parts if not p.empty]).reindex(values.index)


def _is_dayfirst(values: pd.Series) -> bool | None:
    """
    Decides how to read dates like 08/10/2026 from the column's other values:
    a first number over 12 (23/09/2026) means day-first, a second number
    over 12 (09/23/2026) means month-first. Returns None when both occur,
    since the column can't be read consistently either way.
    """
    parts = values.str.extract(r"^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}").dropna().astype(int)
    if parts.empty:
        return False
    first_is_day = (parts[0] > 12).any()
    second_is_day = (parts[1] > 12).any()
    if first_is_day and second_is_day:
        return None
    return bool(first_is_day)


def column_kind(s: pd.Series) -> str:
    if is_bool_dtype(s):
        return "boolean"
    if is_numeric_dtype(s):
        return "number"
    if is_datetime64_any_dtype(s):
        return "datetime"
    return "category" if s.nunique() <= CATEGORY_MAX_UNIQUE else "text"


def profile_columns(df: pd.DataFrame) -> list[dict]:
    """
    Describes each column for the chart builder: its kind, how many distinct
    and missing values it has, its range, and its values when there are few.
    """
    profile = []
    for col in df.columns:
        s = df[col]
        kind = column_kind(s)
        unique = int(s.nunique())
        info = {"name": col, "kind": kind, "unique": unique, "nulls": int(s.isna().sum())}
        if kind in {"number", "datetime"} and s.notna().any():
            lo, hi = s.min(), s.max()
            if kind == "datetime":
                info["min"], info["max"] = lo.isoformat(), hi.isoformat()
            else:
                # numpy scalars aren't JSON serializable; .item() gives a Python number
                info["min"], info["max"] = getattr(lo, "item", lambda: lo)(), getattr(hi, "item", lambda: hi)()
        if unique <= CATEGORY_MAX_UNIQUE and kind != "datetime":
            info["values"] = sorted(s.dropna().unique().tolist(), key=str)
        profile.append(info)
    return profile


def save_dataset(dataset_id: str, df: pd.DataFrame, source: dict) -> dict:
    """
    Stores a DataFrame as parquet with its metadata and returns the metadata.
    `source` records how the file was read (name, encoding, conversions).
    """
    dataset_dir = DATA_DIR / dataset_id
    dataset_dir.mkdir(parents=True, exist_ok=True)
    df.to_parquet(dataset_dir / "data.parquet", index=False)

    meta = {
        "id": dataset_id,
        "rows": len(df),
        "parser_version": PARSER_VERSION,
        "source": source,
        "uploaded_at": time.time(),
    }
    (dataset_dir / "meta.json").write_text(
        json.dumps(meta, indent=2)
    )
    return _with_expiry(meta, meta["uploaded_at"])


def read_parquet(file):
    """
    Reads a Parquet file and returns a pandas DataFrame.

    Args:
        file: The uploaded Parquet file.

    Returns:
        pd.DataFrame: The loaded DataFrame.
    """
    return pd.read_parquet(file)
