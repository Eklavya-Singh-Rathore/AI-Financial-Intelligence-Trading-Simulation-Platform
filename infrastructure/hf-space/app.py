"""MiniLM embeddings service for FinIntel market research."""

from __future__ import annotations

import logging
import os
import threading
import time
from typing import Any

try:  # ZeroGPU runtime hook - import before any CUDA use. Harmless elsewhere.
    import spaces  # type: ignore
except Exception:  # noqa: BLE001 - keep the API alive even if the hook breaks
    spaces = None  # type: ignore

import gradio as gr
import torch
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, model_validator

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("ai-inference-service")

APP_VERSION = "0.3.0"
EMBEDDING_MODEL_ID = os.environ.get(
    "EMBEDDING_MODEL_ID", "sentence-transformers/all-MiniLM-L6-v2"
)
SPACE_API_KEY = os.environ.get("SPACE_API_KEY", "")

torch.set_num_threads(2)
log.info("loading embedder=%s", EMBEDDING_MODEL_ID)
from sentence_transformers import SentenceTransformer  # noqa: E402

EMBEDDER = SentenceTransformer(EMBEDDING_MODEL_ID, device="cpu")
log.info("models ready")


# ---- REST API (attached to gradio's FastAPI at launch) ----------------------

api = APIRouter()


def _require_api_key(request: Request) -> None:
    if SPACE_API_KEY and request.headers.get("x-api-key") != SPACE_API_KEY:
        raise HTTPException(status_code=401, detail="invalid or missing X-API-Key")


class EmbedRequest(BaseModel):
    texts: list[str] = Field(min_length=1, max_length=64)
    normalize: bool = True

    @model_validator(mode="after")
    def _check_texts(self) -> "EmbedRequest":
        for t in self.texts:
            if len(t) > 10_000:
                raise ValueError("each text must be <= 10000 characters")
        return self


@api.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "embedding_loaded": EMBEDDER is not None,
        "device": "cpu",
        "torch": torch.__version__,
        "embedding_model_id": EMBEDDING_MODEL_ID,
        "app_version": APP_VERSION,
    }


@api.post("/embed")
def embed(payload: EmbedRequest, request: Request) -> dict[str, Any]:
    _require_api_key(request)

    started = time.perf_counter()
    try:
        vectors = EMBEDDER.encode(
            payload.texts,
            normalize_embeddings=payload.normalize,
            show_progress_bar=False,
        )
        out = [[float(x) for x in vec] for vec in vectors]
    except Exception as exc:  # noqa: BLE001 - never leak internals to callers
        log.exception("embed failed")
        raise HTTPException(
            status_code=500, detail=f"embed failed: {type(exc).__name__}"
        ) from exc

    elapsed_ms = int((time.perf_counter() - started) * 1000)
    log.info("embed ok texts=%d elapsed_ms=%d", len(payload.texts), elapsed_ms)
    return {
        "vectors": out,
        "dim": len(out[0]) if out else 0,
        "model_id": EMBEDDING_MODEL_ID,
        "elapsed_ms": elapsed_ms,
    }


# ---- Gradio UI (root page; also hosts the ZeroGPU smoke check) --------------


def _gpu_smoke() -> str:
    """Prove the ZeroGPU slice attaches. Never called by the backend."""
    return f"cuda_available={torch.cuda.is_available()} torch={torch.__version__}"


if spaces is not None:
    _gpu_smoke = spaces.GPU(duration=10)(_gpu_smoke)

with gr.Blocks(title="ai-inference-service") as demo:
    gr.Markdown(
        "## ai-inference-service\n"
        "API-only Space serving **MiniLM** embeddings for FinIntel market research.\n\n"
        "Endpoints: `GET /health` · `POST /embed` "
        "(see the repo's README for contracts). Inference runs on **CPU** and "
        "consumes no GPU quota; the button below only verifies the ZeroGPU "
        "runtime is healthy."
    )
    btn = gr.Button("ZeroGPU smoke test")
    out = gr.Textbox(label="result")
    btn.click(_gpu_smoke, outputs=out)


def _attach_api(fastapi_app) -> None:  # noqa: ANN001 - gradio's FastAPI subclass
    """Attach the REST routes ahead of gradio's own (no catch-all shadowing)."""
    fastapi_app.include_router(api)
    ours = [
        r
        for r in fastapi_app.router.routes
        if getattr(r, "path", None) in ("/health", "/embed")
    ]
    for route in ours:
        fastapi_app.router.routes.remove(route)
    fastapi_app.router.routes[:0] = ours
    log.info("REST routes attached: /health /embed")


# Module-level launch, like every classic Spaces app: the platform IMPORTS
# app.py (a __main__ guard never runs there) and only auto-launches `demo`
# itself when the import finishes without a live server - which would skip
# the route attachment. ssr_mode=False is required: gradio 6's SSR puts a
# Node proxy on the public port that only forwards gradio routes, so custom
# REST endpoints would 405. Launch non-blocking, bolt the REST routes onto
# gradio's live FastAPI app, then block to keep the process alive.
served_app, _local_url, _share_url = demo.launch(prevent_thread_lock=True, ssr_mode=False)
_attach_api(served_app)
threading.Event().wait()
