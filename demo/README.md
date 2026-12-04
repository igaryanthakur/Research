# SentinelIQ V3 URL demo (Stage 6)

A local demo of the research model: paste or scan a URL, get the frozen V3 model's four-class
prediction, and see which parts of the address moved the score (exact SHAP over URL segments,
delete rule, the same code as the main experiment).

It reuses the look of **SentinelIQ**, a hackathon project by our team
([igaryanthakur/sentineliq](https://github.com/igaryanthakur/sentineliq), commit `13cc582`).
In this demo **only URL analysis is live**, and it is powered by V3 only. The hackathon's
BERT, WHOIS, DOM fetch, Safe Browsing, Gemini/Featherless narration, Firebase and the
phishing-text, prompt-injection, anomaly and email engines are **not used**. The other engine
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
- Node.js 20+ for the dashboard.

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

3. Extension (optional): Chrome or Edge, `chrome://extensions`, Developer mode on, "Load unpacked",
   choose `demo\sentineliq\extension`. The popup reads only the current tab's address, sends it to
   the local backend, and has a button to open the full analysis in the dashboard. If the extension
   fails on the day, use the dashboard's URL box; it shows the same result.

## Tests

```powershell
cd demo\sentineliq\backend
..\..\..\malicious_url_xai\.venv\Scripts\python.exe -m pytest -q
```

56 tests, including: probabilities equal `check.py` within 1e-6; effects add up within 1e-6; one
main-run URL reproduces `results/v3/xai/main/shap_values.csv` (delete rule) within 1e-9; held-out
examples reproduce their saved test predictions; allowlist match and the four must-not-match cases
(`paypal.com.secure-login.verify-account.xyz/update`, `google.com@evil.example/login`,
`evil.example/google.com`, `notgoogle.com`); other threat types get the 501 stub; `check_frozen("v3")`
is still clean.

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

## Layout

```text
demo/sentineliq/
  backend/   main.py (V3 only), routers/analyze.py, engines/v3_url.py (bridge to the research code),
             briefing.py, data/ (allowlist, examples), tests/, make_examples.py,
             hackathon files not loaded: config.py, engines/{phishing,prompt_injection,anomaly,...}.py,
             scoring/, xai/, db/
  frontend/  React + Vite + Tailwind; landing page and URL-only dashboard
  extension/ Manifest V3 popup (activeTab only)
  assets/    SentinelIQ logo
```
