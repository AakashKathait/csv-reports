FROM python:3.14-slim

# No .pyc files in the image, and logs appear immediately
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

# Run as an unprivileged user that owns only the uploads folder
RUN useradd --create-home appuser && mkdir data && chown appuser data
USER appuser

# Render sets PORT; default to 8000 elsewhere. One worker: uploads live on this
# instance's disk and the expiry cleanup runs in-process.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
