# syntax=docker/dockerfile:1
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

# Kokoro says the words of the lessons. Misaki 0.9.4 is pure Python and works with
# this Python version, but its metadata stops at 3.12.
COPY apps/api/requirements-voice.txt ./
RUN pip install --no-cache-dir -r requirements-voice.txt \
    && pip install --no-cache-dir --no-deps --ignore-requires-python misaki==0.9.4 \
    && mkdir -p /opt/voice-model
ENV VOICE_MODEL_DIRECTORY=/opt/voice-model
ARG VOICE_BASE=https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/dd4401a9add81ac692d20e240d22ec9dda82cc29
ADD --chmod=644 --checksum=sha256:651ea8291843a92276a4a003581a215cb07d15e47dde6fcfb1b768f9a1682054 \
    ${VOICE_BASE}/onnx/model.onnx /opt/voice-model/model.onnx
ADD --chmod=644 --checksum=sha256:d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b \
    ${VOICE_BASE}/voices/af_heart.bin /opt/voice-model/af_heart.bin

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
