"""URLens API: URL analysis with the frozen V3 model, exact segment SHAP and AI wording."""
import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from engines.v3_url import V3UrlEngine
from narration_settings import narration_available, narration_model
from routers import analyze

logging.basicConfig(level=logging.INFO, format="%(asctime)s  %(levelname)s  %(name)s  %(message)s")
logger = logging.getLogger("urlens")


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
        logger.info("AI wording on (model=%s).", narration_model())
    else:
        logger.warning("AI wording needs NARRATION_API_KEY in backend/.env; "
                       "template wording is shown until it is set.")
    yield


app = FastAPI(title="URLens (V3 URL research demo)", version="4.0.0", lifespan=lifespan)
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
        "ai_wording_configured": narration_available(),
    }
