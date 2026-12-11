# URLens: V3 URL research demo (Stage 6)

A local demo of the research model: paste or scan a URL, get the frozen V3 model's four-class
prediction, and see which parts of the address moved the score (exact SHAP over URL segments,
delete rule, the same code as the main experiment). Every full scan also shows a short
plain-language explanation reworded by a language model.

The only engine is the frozen V3 stack. Nothing here retrains V3 or writes under
`malicious_url_xai/results/`.

## What it shows

- Prediction and all four class probabilities from `StackModel` (`malicious_url_xai/src/explain_v3.py`).
- The cleaned URL (`normalize_url`, scheme and one `www.` removed) with each part coloured by
  whether it raises or lowers the predicted class's score; the top 3 parts are underlined.
- The baseline: the score with every part deleted. Effects add up exactly to full score minus baseline.
- Risk score = 100 × (1 − P(benign)), banded LOW < 35 ≤ MEDIUM < 60 ≤ HIGH < 80 ≤ CRITICAL.
- A **plain-language explanation** ("What this means"). The backend first builds it from a template
  (prediction, confidence, risk and the top URL parts), then asks a language model to reword it.
  This happens on **every full scan**. The AI wording never changes the class, the probabilities
  or the risk score. If no key is set or the provider fails, the template text is shown and
  labelled "AI wording unavailable".
- A note when the URL has fewer than 6 parts (such URLs were outside the explanation study).

There is no allowlist: every verdict is the model's own answer.

## Requirements

- The V3 artifacts in `malicious_url_xai/artifacts/v3/` (not in git; copy the folder from a machine
  that has it, see "How to run" in the main README). The backend checks four model files against
  `results/v3/freeze.json` at start.
- The research venv `malicious_url_xai/.venv` plus backend web packages:
  `malicious_url_xai\.venv\Scripts\python.exe -m pip install -r demo\urlens\backend\requirements.txt`
- Node.js 20+ for the dashboard (and for the extension unit tests).

### AI wording key (`.env`)

```powershell
cd demo\urlens\backend
copy .env.example .env
# Edit .env and set NARRATION_API_KEY=...
```

| Variable | Default | Meaning |
|----------|---------|---------|
| `NARRATION_API_KEY` | empty | OpenRouter (or other OpenAI-compatible) key; without it the template wording is shown |
| `NARRATION_API_BASE` | `https://openrouter.ai/api/v1` | OpenAI-compatible base URL |
| `NARRATION_MODEL` | `openai/gpt-oss-120b` | Chat model id |

The key stays on the backend. `/api/v1/health` reports `ai_wording_configured` without echoing the
key, and the backend logs a warning at start-up when no key is set. Restart uvicorn after changing `.env`.

## Run (three steps, from the repository root, PowerShell)

1. Backend (start first; loading the 111 MB stack takes a few seconds):

   ```powershell
   cd demo\urlens\backend
   ..\..\..\malicious_url_xai\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
   ```

2. Dashboard (second terminal; first time only: `npm install`):

   ```powershell
   cd demo\urlens\frontend
   npm run dev
   ```

   Open http://127.0.0.1:5000/dashboard. `?url=...` in the address analyses that URL directly.

3. Extension: Chrome or Edge → `chrome://extensions` → Developer mode on → **Load unpacked** →
   choose `demo\urlens\extension` (no build step). Reload the extension after code changes.

### Extension behaviour (V3 URL only)

| Trigger | What is sent | Scan |
|--------|----------------|-----|
| Page load / SPA URL change | Current page URL | full (`explain=true`, includes AI wording) |
| Link hover / mail links | Link URL | quick (`explain=false`, class only, no AI call) |
| Popup Analyse | URL in the box | full |

- **Badge** on the toolbar icon shows OK / ! / ERR / — (not scanned).
- **Hover** shows a floating tooltip next to the link (all verdicts, including benign), after a short
  "scanning…" state. Reload the page after loading/reloading the extension so the content script is injected.
- **No blocking.** The extension only labels URLs; it never stops, delays or redirects navigation.
- **Gmail / Outlook**: a content script extracts up to 8 external links from the open message and
  scores those URLs. Email body, sender and attachments are **not** sent to the backend.
- **Not scanned** (chrome://, localhost/private IPs, first-party demo hosts): shown as **Not scanned**, never as benign.
- **Backend down**: popup and badge show an explicit error. Failures are never cached as verdicts.

Popup settings allow changing the backend base URL; only `http://127.0.0.1` and `http://localhost`
are accepted.

### Privacy (what leaves the browser)

- **Sent to the local backend:** URL strings only (`127.0.0.1` / `localhost` by default).
- **Sent by the backend to the AI wording provider (full scans only):** the briefing facts
  (class, confidence, risk, top URL parts and the template text). Never the full URL, page HTML or passwords.
- **Never sent:** page HTML, passwords, cookies, tokens, email bodies or credentials.
- **Local cache:** successful verdicts in the service worker (TTL 30 minutes, max 500 entries) and
  recent history (50 items) in `chrome.storage.local`.
- Permissions: `storage`, `activeTab`, `tabs`, `alarms`, plus host access to the local API. Content
  scripts match `http(s)` pages and the Gmail/Outlook hosts listed in `manifest.json`.

## API notes

```http
POST /api/v1/analyze
Content-Type: multipart/form-data

content=https://example.com/path
explain=true|false   # default true; false = quick scan (class only, no SHAP, no AI wording)
```

The response includes `scan_id`, `verdict`, the V3 result, `public_briefing` and `narration_mode`:
`ai_wording` (reworded; `public_briefing_template` keeps the template), `ai_unavailable`
(template shown because the provider failed or no key is set) or `offline_template` (quick scan).
Other endpoints: `GET /api/v1/health`, `GET /api/v1/model`, `GET /api/v1/examples`.

## Tests

```powershell
cd demo\urlens\backend
..\..\..\malicious_url_xai\.venv\Scripts\python.exe -m pytest -q    # 60 tests

cd ..\extension
node --test shared\utils.test.mjs                                    # 7 tests
```

Backend tests cover V3 probabilities vs `check.py` (within 1e-6), SHAP additivity (within 1e-6),
reproduction of one main-run URL's saved Shapley values (within 1e-9), the freeze check, the quick
`explain=false` path, AI wording on full scans, the template fallback, that quick scans never call
the provider, and that the facts sent to the provider never contain the full URL. The provider is
stubbed, so the tests need no network. Extension tests cover URL normalisation, not-scanned URLs,
cache TTL and error handling, the backend-origin check, and that no blocking helpers exist.

## Example URLs

`urlens/backend/data/examples.json`. Held-out test URLs were drawn by `make_examples.py`
(seed 42, pilot and main XAI URLs excluded) and picked by hand for being inoffensive on a
projector, including one wrong prediction each way. This pick is a presentation choice, not a
research result. A few everyday URLs are listed separately as **known failure cases**: because the
dataset's short URLs are mostly phishing, many benign short URLs are predicted as phishing.

## Limits to say on screen

Research demo, not a security product. Old public dataset. It reads only the text of the URL and
never opens it. Benign short URLs are often predicted as phishing (a dataset habit). URLs with
fewer than 6 parts were outside the explanation study (the page says so when it happens).

## Layout

```text
demo/urlens/
  backend/   main.py, routers/analyze.py (analyze, model, examples), engines/v3_url.py,
             briefing.py (template briefing + risk bands), narration_settings.py,
             xai/public_narrator.py (AI wording), .env.example, data/examples.json,
             make_examples.py, tests/
  frontend/  React + Vite + Tailwind; landing page and URL dashboard
  extension/ MV3 service worker, content scripts (page, links, Gmail/Outlook), popup,
             shared/utils.js (+ Node tests)
  assets/    URLens logo
```
