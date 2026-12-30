# One image for the migration, the API, and the worker.
# Keep this Python version equal to the one in .github/workflows/ci.yml.
FROM python:3.14-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONPATH=/app \
    MEDIA_DIRECTORY=/data/media

RUN apt-get update \
    && apt-get install --yes --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY apps/api/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY apps/api/alembic.ini ./
COPY apps/api/audio_practice ./audio_practice
COPY apps/api/migrations ./migrations
COPY apps/api/demo ./demo

# A new named volume copies the ownership of this directory.
RUN useradd --system --uid 10001 app \
    && mkdir -p /data/media \
    && chown app /data/media

USER app

CMD ["uvicorn", "audio_practice.main:app", "--host", "0.0.0.0", "--port", "8000"]
