# syntax=docker/dockerfile:1
FROM node:24-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/web-e2e/package.json apps/web-e2e/
RUN npm ci

COPY tsconfig.base.json ./
COPY apps/web apps/web

# The Google client ID is public. Without it, sign-in is unavailable.
ARG VITE_GOOGLE_CLIENT_ID=

# Error monitoring. The DSN is public. The token stays in this build stage and
# is not in the final image.
ARG VITE_SENTRY_DSN=
ARG SENTRY_AUTH_TOKEN=
ARG SENTRY_ORG=
ARG SENTRY_PROJECT=

# Vite reads the build arguments from the environment.
RUN npx vite build --config apps/web/vite.config.mts

FROM caddy:2-alpine

COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv

# Zipformer Small for client-side subtitle drafts.
ARG MODEL_BASE=https://huggingface.co/wundr-ai/zipformer-small-librispeech-en-wasm/resolve/909bffc2f4de5447907a9fd25161dd1170324f1d
ADD --chmod=644 --checksum=sha256:d51ae8e8b756ee5e53423ffada0c9702973f154f561aca7984fe0b12f4060178 \
    ${MODEL_BASE}/sherpa-onnx-asr.js /srv/spike-model/sherpa-onnx-asr.js
ADD --chmod=644 --checksum=sha256:81d0c0b69475597ecfedc2e57ac4706a81a764892c5ced78d22df9dabe066df4 \
    ${MODEL_BASE}/sherpa-onnx-wasm-main-asr-small.js /srv/spike-model/sherpa-onnx-wasm-main-asr-small.js
ADD --chmod=644 --checksum=sha256:a5c2a0a4e1ff65537ff12332f42eea4d30c09b023f0f2df4209ea04edae27bff \
    ${MODEL_BASE}/sherpa-onnx-wasm-main-asr-small.data /srv/spike-model/sherpa-onnx-wasm-main-asr-small.data
ADD --chmod=644 --checksum=sha256:907845245be65897580efd03d2a1fe7dfea495c617d18fc08a1f605bd5956d31 \
    ${MODEL_BASE}/sherpa-onnx-wasm-main-asr-small.wasm /srv/spike-model/sherpa-onnx-wasm-main-asr-small.wasm

# TinyASR weights for offline practice. The WASM runtime ships with the app.
ARG TINYASR_BASE=https://huggingface.co/thoratsr7/TinyASR/resolve/7e3e169f9063fa15561e978c0a488ba9bf6d5f92/models
ADD --chmod=644 --checksum=sha256:7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20 \
    ${TINYASR_BASE}/en-es-it-pt.tzf.gz /srv/tinyasr-model/en-es-it-pt.tzf.gz
ADD --chmod=644 --checksum=sha256:4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13 \
    ${TINYASR_BASE}/silero_vad.onnx.gz /srv/tinyasr-model/silero_vad.onnx.gz
