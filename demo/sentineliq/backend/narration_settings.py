"""Env-backed settings for optional public-briefing LLM polish."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

_ENV_FILE = Path(__file__).resolve().parent / ".env"
load_dotenv(_ENV_FILE)


def narration_api_key() -> str:
    return (os.getenv("NARRATION_API_KEY") or "").strip()


def narration_api_base() -> str:
    raw = (os.getenv("NARRATION_API_BASE") or "https://openrouter.ai/api/v1").strip()
    return raw.rstrip("/")


def narration_model() -> str:
    return (os.getenv("NARRATION_MODEL") or "openai/gpt-oss-120b").strip()


def narration_available() -> bool:
    return bool(narration_api_key())
