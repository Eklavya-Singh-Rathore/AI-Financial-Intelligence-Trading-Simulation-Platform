---
title: AI Inference Service
emoji: 📈
colorFrom: indigo
colorTo: green
sdk: gradio
sdk_version: 6.20.0
app_file: app.py
pinned: false
license: mit
short_description: MiniLM embeddings API for FinIntel
---

# AI Inference Service

This private Hugging Face Space serves 384-dimensional MiniLM sentence embeddings for FinIntel news retrieval and research memory. Embedding inference runs on CPU.

| Endpoint | Purpose |
|---|---|
| GET /health | Liveness and loaded model metadata |
| POST /embed | Embed 1–64 texts with optional normalization |

The embedding request accepts an array in `texts` and a `normalize` flag that defaults to true. The response includes `vectors`, `dim`, `model_id`, and `elapsed_ms`.

Configure the backend with `EMBEDDINGS_MODE=remote`, `INFERENCE_SPACE_URL`, and a read-scoped `HF_TOKEN` for the private Space. If the Space defines `SPACE_API_KEY`, set the same secret in the backend as `INFERENCE_SPACE_API_KEY`.
