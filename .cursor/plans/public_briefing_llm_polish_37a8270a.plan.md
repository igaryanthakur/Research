---
name: Public briefing LLM polish
overview: Add an always-on offline public briefing from V3+SHAP facts, plus optional OpenAI-compatible LLM polish (`openai/gpt-oss-120b`) gated by a backend `.env` API key, and surface both in the extension popup and blocked page while keeping hover tooltips short.
todos:
  - id: env-narration
    content: Add .env.example/.env placeholders, dotenv load, health.narration_available, gitignore
    status: completed
  - id: public-briefing
    content: Implement public_briefing() in briefing.py; attach on every analyze response
    status: completed
  - id: llm-narrator
    content: Add public_narrator.py for openai/gpt-oss-120b OpenAI-compatible polish + /narrate route
    status: completed
  - id: ext-ui-briefing
    content: Popup + blocked page show public_briefing; on-demand polish; hover stays short
    status: completed
  - id: tests-docs-briefing
    content: Tests for offline briefing + mocked LLM; update demo/README.md
    status: completed
isProject: false
---

# Public briefing + optional LLM polish

## Locked decisions
- **Decision source:** frozen V3 only; LLM never re-scores.
- **Offline first:** every full URL response includes a structured `public_briefing` built only from class, confidence, risk, allowlist, and top SHAP segments.
- **LLM:** OpenAI-compatible Chat Completions (default base `https://openrouter.ai/api/v1`) with model `openai/gpt-oss-120b`, via existing `httpx`.
- **When polish runs:** only if `NARRATION_API_KEY` is set **and** `explain=true` **and** form `polish=true` (extension sets this for page/popup/blocked full scans; hover uses `explain=false` so no LLM).
- **On-demand:** `POST /api/v1/narrate` accepts an existing analyze payload / public_briefing facts and returns polished copy (popup + blocked “Rewrite in plain English” button).
- **Secrets:** [`demo/sentineliq/backend/.env.example`](demo/sentineliq/backend/.env.example) + local `.env` (gitignored); never ship keys in the extension.

## Data flow

```mermaid
flowchart LR
  V3[V3UrlEngine] --> Facts[public_briefing facts]
  Facts --> Offline[offline_template]
  Facts --> Gate{key and polish?}
  Gate -->|no| Resp[API response]
  Gate -->|yes| LLM[gpt-oss-120b polish]
  LLM --> Resp
  Offline --> Resp
  Resp --> Popup[popup / blocked]
  Resp --> Hover[hover short label only]
```

## Backend

### 1. Env + config
Add to [`demo/sentineliq/backend/`](demo/sentineliq/backend/):
- `.env.example`:
  - `NARRATION_API_KEY=`
  - `NARRATION_API_BASE=https://openrouter.ai/api/v1`
  - `NARRATION_MODEL=openai/gpt-oss-120b`
- `.env` same keys (empty key for you to fill); ensure `.gitignore` covers `.env`.
- Load with `python-dotenv` in [`main.py`](demo/sentineliq/backend/main.py) lifespan (add dep to [`requirements.txt`](demo/sentineliq/backend/requirements.txt)).
- Health adds `narration_available: bool` (key present) without echoing the key.

### 2. Offline public briefing — extend [`briefing.py`](demo/sentineliq/backend/briefing.py)
Keep existing `explanation` / `action` for research/dashboard compatibility.

Add `public_briefing(r, risk_score, risk_band, verdict) -> dict`:
- `summary` — one sentence: class + confidence + risk band
- `noticed` — list of up to 3 strings from top |effect| segments (or “quick scan; no segment details” when `explained=false`)
- `advice` — class/allowlist-specific safe action (no invented site claims)
- `disclaimer` — short “scores URL text only / research demo”

Also keep `narration_mode`: `offline_template` until polish succeeds.

### 3. Narrator adapter — new [`xai/public_narrator.py`](demo/sentineliq/backend/xai/public_narrator.py)
Do **not** reuse Gemini templates as product copy. New small module:
- Input: JSON facts = `{verdict, predicted_class, confidence, risk_score, risk_band, allowlist_match, top_parts[{text,effect}], public_briefing}`
- Prompt: rewrite into friendlier `summary` / `noticed` / `advice`; **only** use provided facts; forbid new reasons, browsing claims, “confirmed hacked,” etc.; require closing line that wording was AI-assisted.
- Call `POST {base}/chat/completions` with `model=openai/gpt-oss-120b`, timeout ~12s.
- Parse JSON object from the model; on any failure return `None` (caller keeps offline).

### 4. Wire [`routers/analyze.py`](demo/sentineliq/backend/routers/analyze.py)
- Always attach `public_briefing` after V3.
- Form flag `polish` (default `true`); if key missing or `explain=false` or `polish=false`, skip LLM.
- On success: set `public_briefing` to polished version, `narration_mode=llm_polish`, keep original under `public_briefing_offline`.
- On failure: leave offline; `narration_mode=offline_template` (or `llm_unavailable`).

Add `POST /api/v1/narrate` (JSON body with facts or prior `public_briefing` + v3 highlights) for on-demand polish.

### 5. Tests
- Unit tests for `public_briefing` content (allowlist, malicious class, fast/unexplained).
- Narrator tests with `httpx` mocked: success path, missing key, malformed model JSON → offline fallback.
- API: analyze without key never calls network; with monkeypatched narrator returns `llm_polish`.

## Extension UI

### Popup ([`popup.html`](demo/sentineliq/extension/popup/popup.html) / [`popup.js`](demo/sentineliq/extension/popup/popup.js))
- Show `public_briefing.summary`, bullet `noticed`, `advice`, `disclaimer` (textContent only).
- Keep SHAP bars as secondary “technical detail.”
- If health `narration_available` and current result is offline-only: button **Rewrite in plain English** → `NARRATE` via background → refresh briefing; show “AI wording” badge when `narration_mode=llm_polish`.

### Blocked page
- Prefer `public_briefing` fields in query or fetch narrate on load if only legacy explanation params exist.
- Same polish button when narration available.
- Pass richer briefing through blocked URL params carefully (length limits) or store last block result in `chrome.storage.session` keyed by URL (preferred over huge query strings).

### Hover
- Unchanged short label: class + verdict + risk only (no briefing / no LLM).

### Background
- Full page/popup scans: `explain=true`, `polish=true`.
- Hover/mail: `explain=false` (no polish).
- Message type `NARRATE` → `POST /api/v1/narrate`.

## Docs
Update [`demo/README.md`](demo/README.md): copy `.env.example` → `.env`, set `NARRATION_API_KEY`, restart uvicorn; note model id and that polish is wording-only.

## Out of scope
- Dashboard React rewrite (can consume `public_briefing` later; API field is enough).
- Replacing V3 or enabling phishing/email engines.
- Committing real API keys.