# syntax=docker/dockerfile:1
FROM node:24-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/web-e2e/package.json apps/web-e2e/
RUN npm ci

COPY tsconfig.base.json ./
COPY apps/web apps/web

# The Google client ID is public. It stays empty until Release 2.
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

# The pinned speech model from docs/implementation/01-audio-spike.md.
ARG MODEL_BASE=https://huggingface.co/wundr-ai/zipformer-small-librispeech-en-wasm/resolve/909bffc2f4de5447907a9fd25161dd1170324f1d
ADD --chmod=644 --checksum=sha256:d51ae8e8b756ee5e53423ffada0c9702973f154f561aca7984fe0b12f4060178 \
    ${MODEL_BASE}/sherpa-onnx-asr.js /srv/spike-model/sherpa-onnx-asr.js
ADD --chmod=644 --checksum=sha256:81d0c0b69475597ecfedc2e57ac4706a81a764892c5ced78d22df9dabe066df4 \
    ${MODEL_BASE}/sherpa-onnx-wasm-main-asr-small.js /srv/spike-model/sherpa-onnx-wasm-main-asr-small.js
ADD --chmod=644 --checksum=sha256:a5c2a0a4e1ff65537ff12332f42eea4d30c09b023f0f2df4209ea04edae27bff \
    ${MODEL_BASE}/sherpa-onnx-wasm-main-asr-small.data /srv/spike-model/sherpa-onnx-wasm-main-asr-small.data
ADD --chmod=644 --checksum=sha256:907845245be65897580efd03d2a1fe7dfea495c617d18fc08a1f605bd5956d31 \
    ${MODEL_BASE}/sherpa-onnx-wasm-main-asr-small.wasm /srv/spike-model/sherpa-onnx-wasm-main-asr-small.wasm
