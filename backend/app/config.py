import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"

# Uploads are temporary: a dataset is deleted this long after it was last
# uploaded (uploading the same file again restarts the clock)
DATASET_TTL_HOURS = float(os.environ.get("DATASET_TTL_HOURS", "24"))

# How often the server looks for expired datasets to delete
CLEANUP_INTERVAL_MINUTES = 30

# Largest CSV accepted. Parsing needs several times the file size in memory,
# so keep this well under the server's RAM (512 MB on Render's free plan)
MAX_UPLOAD_MB = float(os.environ.get("MAX_UPLOAD_MB", "20"))

# Sites allowed to call the API from the browser, comma-separated
CORS_ORIGINS = [
    origin.strip()
    for origin in os.environ.get("CORS_ORIGINS", "http://localhost:3000").split(",")
    if origin.strip()
]
# Optional regex for origins that change per deploy, such as Vercel previews:
# https://your-project(-[a-z0-9-]+)?\.vercel\.app
CORS_ORIGIN_REGEX = os.environ.get("CORS_ORIGIN_REGEX") or None

# Vercel Functions have no shared writable disk. Fail closed if storage
# credentials are missing, rather than writing personal data to /tmp.
USE_BLOB = os.environ.get("VERCEL") == "1"
