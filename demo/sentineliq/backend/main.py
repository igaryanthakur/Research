"""SentinelIQ research demo API: URL analysis with the frozen V3 model only.

The hackathon engines (phishing text, prompt injection, anomaly, email) and Firebase are not
loaded; /api/v1/analyze answers 501 for those threat types.
"""
import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from engines.v3_url import V3UrlEngine
from narration_settings import narration_available, narration_model
from routers import analyze

logging.basicConfig(level=logging.INFO, format="%(asctime)s  %(levelname)s  %(name)s  %(message)s")
logger = logging.getLogger("sentineliq")


@asynccontextmanager
async def lifespan(app: FastAPI):
    start = time.monotonic()
    logger.info("Loading the V3 stack (first load takes a while)...")
    app.state.url_engine = V3UrlEngine()
    engine = app.state.url_engine
    logger.info("V3 ready in %.1f s; model files match freeze.json: %s",
                time.monotonic() - start, engine.checksum_ok)
    if not engine.checksum_ok:
        logger.warning("Model files differ from results/v3/freeze.json: this is not the frozen V3.")
    if narration_available():
        logger.info("Narration polish enabled (model=%s).", narration_model())
    else:
        logger.info("Narration polish off (set NARRATION_API_KEY in backend/.env to enable).")
    yield


app = FastAPI(title="SentinelIQ research demo (V3 URL)", version="3.1.0-demo", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
app.include_router(analyze.router, prefix="/api/v1")


@app.get("/health")
@app.get("/api/v1/health")
def health(request: Request):
    engine = getattr(request.app.state, "url_engine", None)
    return {
        "status": "ok" if engine else "loading",
        "url_mode": "v3_stack" if engine else "not_loaded",
        "model_checksum_ok": bool(engine and engine.checksum_ok),
        "narration_available": narration_available(),
        "other_engines": "not part of this research demo",
    }
