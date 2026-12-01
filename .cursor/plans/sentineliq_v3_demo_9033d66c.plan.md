---
name: SentinelIQ V3 demo
overview: Trim your hackathon SentinelIQ product into a Sem 3 demo shell (extension + React + FastAPI) where the only live path is URL analysis via the frozen V3 stack and plain-English segment SHAP. Other engines stay in the repo but are hidden from the demo UI.
todos:
  - id: scaffold
    content: Vendor trimmed SentinelIQ into demo/sentineliq/ with demo README and hackathon/V3 attribution
    status: pending
  - id: v3-bridge
    content: Replace URL engine with V3 StackModel + exact segment SHAP + allowlist; add unit tests
    status: pending
  - id: api-wire
    content: Wire FastAPI URL-only analyze path; stub other threat types; disable Firestore for local demo
    status: pending
  - id: ui-extension
    content: URL-only React dashboard and extension; segment bars + template briefing + example URLs
    status: pending
  - id: smoke-docs
    content: Local smoke run, screenshots, update README/RSPJ4/Draft4 Stage 6 to the demo path
    status: pending
isProject: false
---

# SentinelIQ shell + V3 URL demo (Stage 6, option 3)

Written after your choice: **1B + 2A**. This replaces the Streamlit-only Stage 6 approach for the examiner demo. The research experiment and paper stay unchanged; this is packaging.

## Goal

A corporate-looking demo examiners can click: paste or scan a URL, see a risk-style verdict from **your** V3 model, and see **which parts of the URL** moved the score. It must not claim WHOIS, BERT, Gemini, or rule weights as explanations of V3.

## Fixed decisions

| Decision | Choice |
|---|---|
| Product surface | Keep SentinelIQ shell: FastAPI + React dashboard + Chrome extension |
| Live analysis path | URL only, powered by frozen V3 |
| Other engines (phishing, injection, anomaly, email) | Left in code; hidden or labeled "not in this demo" in UI |
| Explanations | Exact SHAP on URL segments (delete rule), same as the paper; plain-English wording |
| WHOIS / DOM / Safe Browsing / BERT | Not used on the demo URL path |
| Gemini narration | Offline template built from real segment effects only (no invented reasons) |
| Allowlist | Disclosed app-layer override; model answer always still shown |
| Hosting | Local demo for presentation (no deploy required) |
| Code location | Trimmed copy under [`demo/sentineliq/`](demo/sentineliq/) in this research repo so one project folder is handed in |
| Streamlit plan | Superseded for the demo; keep [`.cursor/plans/v3_web_app_7c2e91b4.plan.md`](.cursor/plans/v3_web_app_7c2e91b4.plan.md) as historical; do not build Streamlit unless this path fails |

## Architecture

```mermaid
flowchart LR
  Ext[Chrome_extension] --> API
  UI[React_dashboard] --> API
  subgraph API [FastAPI_demo]
    Analyze["/api/v1/analyze threat_type=url"]
    Allow[Disclosed_allowlist]
    V3[StackModel_V3]
    Seg[Exact_segment_SHAP]
    Narr[Template_briefing]
  end
  Analyze --> Allow
  Allow --> V3
  V3 --> Seg
  Seg --> Narr
  Narr --> Ext
  Narr --> UI
```

Shared scoring/explanation logic lives in the research package already: [`malicious_url_xai/src/explain_v3.py`](malicious_url_xai/src/explain_v3.py) (`StackModel`, `units`, `coalition_values`, `exact_shapley`, `unit_text`) and [`malicious_url_xai/src/features.py`](malicious_url_xai/src/features.py) (`normalize_url`, `hostname`). New thin demo helpers wrap those; they do not retrain or touch [`results/`](malicious_url_xai/results/).

## What changes in SentinelIQ

Source: your fork [`igaryanthakur/sentineliq`](https://github.com/igaryanthakur/sentineliq) (hackathon team work).

1. **Vendor a trimmed tree** into `demo/sentineliq/` (backend, frontend, extension, README). Drop large zips, pitch HTML, and unused assets if they bloat the hand-in.
2. **Replace URL engine** ([`sentineliq/backend/engines/url_detector.py`](https://github.com/igaryanthakur/sentineliq/blob/master/sentineliq/backend/engines/url_detector.py)):
   - Remove BERT / transformers load and WHOIS / DOM / Safe Browsing from the demo path.
   - `detect_url` becomes: normalize URL → V3 `predict_proba` → four-class map to product verdict → segment SHAP → feature list for the UI.
3. **Map V3 classes to product verdict** (fixed):
   - `benign` → BENIGN
   - `phishing` / `malware` / `defacement` → MALICIOUS (keep predicted class name in the response payload for honesty)
4. **SHAP payload for the existing UI**: convert each unit into `{feature: unit_text, weight: abs(phi)*scale, direction: positive|negative}` so the React/extension SHAP bars still render, but values are real segment effects.
5. **Narration**: replace Gemini-driven URL briefing with a template: predicted class, top raising/lowering parts, baseline sentence (“with every part deleted the model scores X%”), and the allowlist line when it fires.
6. **Allowlist**: same strict hostname rules as the Streamlit plan (no match for `paypal.com.…xyz` or `google.com@evil…`).
7. **Router / UI**:
   - Dashboard and extension default to `threat_type=url` only.
   - Other threat-type controls removed or disabled with “Not part of this research demo”.
8. **Dependencies**: demo backend requirements based on the research venv (xgboost, lightgbm, scikit-learn, joblib, numpy, pandas) + FastAPI/uvicorn. Do **not** require torch/transformers for the demo path.
9. **Artifacts**: demo loads `malicious_url_xai/artifacts/v3/` (local path). Document that artifacts are not in git; presenter must have them on the machine.

## Examiner-facing story (fixed wording)

- **Research:** four-class URL classifier + SHAP vs LIME study (already done).
- **Product demo:** how that classifier can sit behind a browser/dashboard tool and show readable reasons.
- **Who it helps:** analysts/users who need a quick URL check with “which parts of the address drove the score,” not a silent block.
- **Limits said on screen:** research demo; old public dataset; never opens the URL; allowlist is disclosed; short URLs were outside the explanation study when under 6 segments.

## Implementation steps (each committed before the next)

1. **Scaffold:** copy trimmed SentinelIQ into `demo/sentineliq/`; add `demo/README.md` with run instructions; note hackathon origin and that this Sem 3 demo uses V3 only for URL.
2. **Core bridge:** `demo/sentineliq/backend/engines/v3_url.py` (or rewrite `url_detector.py`) calling research `StackModel` + segment SHAP; unit tests for allowlist, additivity of effects, and match against one saved main-sample SHAP row.
3. **Wire API:** `/api/v1/analyze` URL path uses the bridge; reject or stub other threat types with a clear message; turn off Firestore writes for local demo.
4. **Frontend + extension:** URL-only UI; show class name + probabilities + segment bars + briefing; example URLs (held-out + Google / fake PayPal cases).
5. **Smoke run:** local backend + dashboard + one extension scan; save 2–3 screenshots under `documentation/app_screenshots/`.
6. **Docs:** update [`README.md`](README.md), [`RSPJ4.txt`](RSPJ4.txt), Draft 4 Stage 6 to point at `demo/sentineliq/` instead of Streamlit.

## Tests (done when these pass)

- V3 probabilities for fixed URLs match `check.py` within 1e-6.
- Segment effects sum to full score minus empty-URL score within 1e-6.
- One main-sample URL: demo SHAP matches `results/v3/xai/main/shap_values.csv` (delete rule) within 1e-9 when cleaning does not change the string.
- Allowlist match / non-match cases (same four negatives as the Streamlit plan).
- Request with `threat_type` other than `url` returns the stub message, not a silent BERT path.
- `check_frozen("v3")` still clean; no files under `results/v3/` overwritten except optional new `results/v3/app/` notes if you save everyday cases.

## Risks (honest)

- Larger than Streamlit; exam-day failure modes are Node + Python + extension load. Mitigate with a rehearsed script: start backend, open dashboard, use dashboard URL box even if extension fails.
- First model load is slow (~111 MB stack). Start before the presentation.
- Presenting “full SentinelIQ” while other engines are stubbed must be said aloud once so it does not look like false advertising.

## Explicitly out of scope

- Retraining V3, changing the protocol, regenerating XAI results.
- Re-enabling BERT / WHOIS / DOM as V3 explanations.
- Deploying to Render/Vercel for marks.
- Building the Streamlit app in parallel.
