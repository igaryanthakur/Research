# SentinelIQ V3 URL demo (Stage 6)

A local demo of the research model: paste or scan a URL, get the frozen V3 model's four-class
prediction, and see which parts of the address moved the score (exact SHAP over URL segments,
delete rule, the same code as the main experiment).

It reuses the look of **SentinelIQ**, a hackathon project by our team
([igaryanthakur/sentineliq](https://github.com/igaryanthakur/sentineliq), commit `13cc582`).
In this demo **only URL analysis is live**, and it is powered by V3 only. The hackathon's
BERT, WHOIS, DOM fetch, Safe Browsing, Gemini/Featherless narration, Firebase and the
phishing-text, prompt-injection, anomaly and email-body engines are **not used**. The other engine
files are kept in `sentineliq/backend/` for reference but are never imported; the API answers
`501 Not part of this research demo` for those threat types.

Nothing here retrains V3 or writes under `malicious_url_xai/results/`.

## What it shows

- Prediction and all four class probabilities from `StackModel` (`malicious_url_xai/src/explain_v3.py`).
- The cleaned URL (`normalize_url`, scheme and one `www.` removed) with each part coloured by
  whether it raises or lowers the predicted class's score; the top 3 parts are underlined.
- The baseline: the score with every part deleted. Effects add up exactly to full score minus baseline.
- A briefing built only from those numbers (template; no language model).
- Risk score = 100 × (1 − P(benign)), banded LOW < 35 ≤ MEDIUM < 60 ≤ HIGH < 80 ≤ CRITICAL.
- A **disclosed allowlist** (`sentineliq/backend/data/allowlist.txt`, 20 domains): a URL whose real
  hostname is a listed domain or its subdomain is labelled "well-known site". The model's own answer
  is always shown next to it. It never enters any reported accuracy figure.

## Requirements

- The V3 artifacts in `malicious_url_xai/artifacts/v3/` (not in git; copy the folder from a machine
  that has it, see "How to run" in the main README). The backend checks four model files against
  `results/v3/freeze.json` at start.
- The research venv `malicious_url_xai/.venv` plus four web packages:
  `malicious_url_xai\.venv\Scripts\python.exe -m pip install -r demo\sentineliq\backend\requirements.txt`
- Node.js 20+ for the dashboard (and for the optional extension unit tests).

## Run (three steps, from the repository root, PowerShell)

1. Backend (start first; loading the 111 MB stack takes a few seconds):

   ```powershell
   cd demo\sentineliq\backend
   ..\..\..\malicious_url_xai\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
   ```

2. Dashboard (second terminal; first time only: `npm install`):

   ```powershell
   cd demo\sentineliq\frontend
   npm run dev
   ```

   Open http://127.0.0.1:5000/dashboard. `?url=...` in the address analyses that URL directly.

3. Extension: Chrome or Edge → `chrome://extensions` → Developer mode on → **Load unpacked** →
   choose `demo\sentineliq\extension` (no build step). Reload the extension after code changes.

### Extension behaviour (V3 URL only)

| Trigger | What is sent | API |
|--------|----------------|-----|
| Page load / SPA URL change | Current page URL | `POST /api/v1/analyze` with `explain=true` |
| Link hover / mail links | Link URL | same endpoint with `explain=false` (predict only, faster) |
| Popup Analyse | URL in the box | `explain=true` |

- **Badge** on the toolbar icon shows OK / ! / ERR / — (bypassed).
- **Hover** shows a floating tooltip next to the link (all verdicts, including benign), after a short
  “scanning…” state while V3 responds. Reload the page after loading/reloading the extension so the
  content script is injected.
- **Click block**: if a link was already scored **MALICIOUS** with risk ≥ 65, navigation is stopped and
  `blocked.html` offers Go back / safe search / **Proceed anyway** (1-hour scoped allow, persisted in
  `chrome.storage.local` so it survives service-worker restarts). Pending or failed scans never block.
- **Gmail / Outlook**: content script extracts up to 8 external links from the open message and scores
  those URLs with V3. Email body, sender, and attachments are **not** sent to the backend.
- **Bypass** (chrome://, localhost/private IPs, first-party demo hosts): shown as **Not scanned**, never as benign.
- **Backend down**: popup and badge show an explicit error. Failures are never cached as verdicts.

Popup settings allow changing the backend base URL; only `http://127.0.0.1` and `http://localhost`
are accepted.

### Privacy (what leaves the browser)

- **Sent:** URL strings only, to the configured local backend (`127.0.0.1` / `localhost` by default).
- **Never sent:** page HTML, passwords, cookies, tokens, full email bodies, or credentials.
- **Local cache:** successful URL verdicts in the service worker (TTL 30 minutes, max 500 entries);
  recent history (50 items) and the proceed-anyway allow list in `chrome.storage.local`.
- Permissions: `storage`, `activeTab`, `tabs`, `webNavigation`, `alarms`, plus host access to the
  local API. Content scripts match `http(s)` pages and Gmail/Outlook hosts listed in `manifest.json`.

## API notes

```http
POST /api/v1/analyze
Content-Type: multipart/form-data

threat_type=url
content=https://example.com/path
explain=true|false   # default true; false = predict only (no segment SHAP)
```

Other `threat_type` values still return `501`.

## Tests

```powershell
cd demo\sentineliq\backend
..\..\..\malicious_url_xai\.venv\Scripts\python.exe -m pytest -q

cd ..\extension
node --test shared\utils.test.mjs
```

Backend tests cover V3 probabilities vs `check.py`, SHAP additivity, allowlist, 501 stubs, and the
fast `explain=false` path. Extension tests cover URL normalize, bypass, cache TTL/error handling,
block threshold, and whitelist TTL.

## Example URLs

`sentineliq/backend/data/examples.json`. Held-out test URLs were drawn by `make_examples.py`
(seed 42, pilot and main XAI URLs excluded) and picked by hand for being inoffensive on a
projector, including one wrong prediction each way. This pick is a presentation choice, not a
research result. Three everyday URLs the model gets wrong are included on purpose:
`google.com` (phishing 88.0%), the Gmail inbox (phishing 92.9%) and a fake PayPal URL (benign 91.3%).

## Limits to say on screen

Research demo, not a security product. Old public dataset. It reads only the text of the URL and
never opens it. The allowlist is disclosed. URLs with fewer than 6 parts were outside the
explanation study (the page says so when it happens). The hackathon engines are switched off.
Richer non-technical explanations are planned later; the popup currently uses the existing template briefing.

## Layout

```text
demo/sentineliq/
  backend/   main.py (V3 only), routers/analyze.py (explain flag), engines/v3_url.py,
             briefing.py, data/, tests/, make_examples.py,
             hackathon files not loaded: config.py, engines/{phishing,...}.py, scoring/, xai/, db/
  frontend/  React + Vite + Tailwind; landing page and URL-only dashboard
  extension/ MV3 service worker, content scripts, blocked interstitial, popup
             shared/utils.js (+ Node tests)
  assets/    SentinelIQ logo
```
