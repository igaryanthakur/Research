# Malicious URL Detection with ML and XAI

Four-class URL classification (benign, defacement, malware, phishing) from the text of the URL alone, with a study of how well SHAP and LIME agree when explaining the classifier.

The repository serves two outputs:

- **Sem 3 research project:** the V3 classifier, a demo app (URLens, `demo/urlens/`) that classifies a URL and shows which parts of it drove the result, and the report.
- **Sem 4 research paper:** a short paper on SHAP vs LIME agreement and cost for malicious-URL classification.

## Current results

| Version | Role | Model | Inputs | Test accuracy | Macro-F1 |
|---|---|---|---:|---:|---:|
| V1 | Baseline; proves the dataset leakage | Random Forest | 24 lexical features | 0.8471 | 0.8269 |
| V2 | Intermediate; preliminary SHAP/LIME study | XGBoost | 36 lexical/structural features | 0.9089 | 0.8863 |
| V3 | **Final model** | XGBoost + LightGBM logistic stack | 48 lexical + 300 character TF-IDF features | **0.9485** | **0.9338** |

V3 is final and frozen at 94.85%. No further training or tuning is planned.

## How to run

All commands are for Windows PowerShell, starting from the repository root.

### Requirements

- Python 3.13 and Node.js 20 or newer.
- The trained model files in `malicious_url_xai/artifacts/` (about 1 GB, **not in git**). On a new machine, copy this folder over from a machine that has it. Do not retrain to recreate it: `train_v3.py final` refuses to run once `results/v3/test_metrics.json` exists, and the demo checks the model files against the checksums in `results/v3/freeze.json`.

### One-time setup

```powershell
cd malicious_url_xai
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-lock.txt
pip install -r ..\demo\urlens\backend\requirements.txt
cd ..\demo\urlens\frontend
npm install
```

The first `pip install` covers the research code; the second adds the four web packages the demo backend needs (FastAPI, Uvicorn, python-multipart, httpx).

### Run the demo app

Terminal 1, the backend (wait for `V3 ready ... model files match freeze.json: True`, a few seconds):

```powershell
cd demo\urlens\backend
..\..\..\malicious_url_xai\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Terminal 2, the dashboard:

```powershell
cd demo\urlens\frontend
npm run dev
```

Open http://127.0.0.1:5000/dashboard, paste a URL and press **Analyse**, or click one of the example buttons. Adding `?url=<address>` to the dashboard link analyses that address straight away. The footer shows "V3 backend online" once the dashboard reaches the backend. Stop either server with `Ctrl+C`.

### Load the browser extension (Chrome or Edge)

The backend (Terminal 1 above) must be running first; the extension sends URLs to `http://127.0.0.1:8000`.

1. Open `chrome://extensions` (Edge: `edge://extensions`).
2. Turn on **Developer mode** (top-right toggle; Edge: left sidebar).
3. Click **Load unpacked** and choose the folder `demo\urlens\extension` (the folder that contains `manifest.json`). There is no build step.
4. Pin the URLens icon from the puzzle-piece menu so the badge is visible.
5. Open or **refresh** any `http(s)` page. The badge shows the result, the popup shows the class, confidence and explanation, and hovering a link shows a small tooltip.

After changing extension code, or after restarting the backend with new code, click **Reload** on the extension card and refresh open tabs. If the popup says "offline", the backend is not running on port 8000.

The extension only labels URLs; it never blocks navigation.

AI wording: every full scan shows a plain-language explanation reworded by a language model. Copy `demo\urlens\backend\.env.example` to `.env`, set `NARRATION_API_KEY` (an OpenRouter key), and restart the backend. Without a working key the template wording is shown, labelled "AI wording unavailable". Further detail is in `demo/README.md`.

### Run from the command line

```powershell
cd malicious_url_xai
.\.venv\Scripts\Activate.ps1
python check.py "https://example.com/path"     # classify one URL
python -m pytest                               # research tests
python train_v3.py verify                      # saved model reloads and matches its test results
```

On a machine without a GPU, XGBoost prints several "Changing updater ... / No visible GPU" warnings when it loads. They are harmless.

## Status and direction

Done:

- V1, V2 and V3 classifiers, with saved metrics and predictions.
- Dataset leakage analysis: URL scheme and `www.` formatting reveal the class; removing them lowers the V1 baseline from 94.02% to 84.71% and exposes 4,047 contradictory labels.
- Preliminary SHAP vs LIME study on the frozen **V2** XGBoost model (500 URLs, top-5 of 36 features):
  - mean top-5 Jaccard **0.1730**; 95.6% of URLs below the pre-fixed 0.50 threshold;
  - mean full-ranking Spearman **-0.0101**;
  - LIME mean local R² **0.1560**;
  - a post-hoc null baseline (`results/v2/xai/null_baseline.json`).
- V3 frozen with a checksum manifest (`results/v3/freeze.json`); experiment protocol fixed in `documentation/v3_protocol.md` before any V3 explanation was computed; 20-URL pilot passed every gate.
- **Main experiment** — SHAP vs LIME on the **V3 stack** (200 URLs, 50 per predicted class, top-3 URL segments, all 348 features recomputed for each masked URL):
  - the two explainers largely agree: mean top-3 Jaccard **0.797** (95% CI 0.760–0.833), chance 0.269. The hypothesis of considerable disagreement (below 0.50), fixed before the run, was **not supported**;
  - agreement differs by predicted class (delete masking): benign 0.884, defacement 0.920, malware 0.744, phishing 0.640;
  - the masking rule matters more than the explainer: the same explainer under delete vs placeholder masking gives a mean top-3 Jaccard of only **0.492** (SHAP) and 0.510 (LIME);
  - exact SHAP needs 2^n model calls (median 256) and LIME always 1,000; median time 144 ms vs 439 ms.
  - post hoc (11 Dec 2026, `posthoc_pairwise_v3.py`): under delete masking malware and phishing do not differ (Holm p = 0.255), so "malware and phishing agree least", not "phishing agrees least"; under placeholder masking only defacement stands out.
- **Demo app** URLens in `demo/urlens/` (see `demo/README.md`): FastAPI backend, React dashboard and MV3 extension (auto page/link/mail-URL scans, no blocking) with the frozen V3 stack as the only engine. It shows the prediction, the four probabilities, exact SHAP effects of each URL part (delete rule) and an AI-worded plain-language explanation. 60 backend and 7 extension tests pass.
- Report: `Research_Project_Documentation_Malicious_URL_XAI.docx` / `.pdf` (report figures redrawn by `documentation/figures/make_report_figures.py`).

Not done yet:

- App screenshots (to be taken by hand and inserted as Figures 8.8 and 8.9 in the report).
- Slides.

The V2 explanation results describe V2 only. They must not be presented as explanations of V3, and the V2 and V3 agreement numbers are not comparable (36 engineered features vs URL segments).

Stages, in order:

1. Add a shuffled null baseline to the saved V2 explanation results. *(done)*
2. Freeze V3 with a checksum manifest. *(done)*
3. Write and approve the V3 experiment protocol. *(done)*
4. Build the segment explainer and run a 20-URL pilot (5 per predicted class). *(done)*
5. Run the full V3 experiment and analysis. *(done)*
6. Build the demo app (`demo/urlens/`). *(done)*
7. Write the report *(done)* and slides *(next)*.

`documentation/project_documentation_draft4.md` holds the full plan, the proposal draft, the main result (section 3.6) and a plain-English guide.

## Project layout

```text
malicious_phish.csv            # Kaggle dataset, 651,191 URLs
RSPJ4.txt                      # current project context prompt
RSPJ.txt                       # original pre-project plan (superseded)
malicious_url_xai/
├── src/                       # cleaning, V1/V2/V3 features, freeze check, V3 segment explainer
├── tests/                     # 73 tests
├── prepare.py / train.py      # V1
├── prepare_v2.py / train_v2.py
├── explain_v2.py / analyze_v2.py / null_baseline_v2.py
├── prepare_v3.py / train_v3.py / freeze_v3.py
├── explain_v3.py / analyze_v3.py     # V3 pilot, main run and analysis
├── posthoc_pairwise_v3.py     # post-hoc pairwise class tests (reads saved results only)
├── check.py                   # latest-model URL prediction
├── artifacts/                 # generated models/features (not in git)
└── results/                   # saved metrics and XAI outputs
demo/
├── README.md                  # how to run the Stage 6 demo
└── urlens/                    # URLens: backend (V3 only), frontend, MV3 extension (auto URL scan)
documentation/
├── figures/                          # corrected report figures + make_report_figures.py
├── project_documentation_draft.md    # V1 record
├── project_documentation_draft2.md   # V2 and V2 SHAP/LIME record
├── project_documentation_draft3.md   # V3 record
├── project_documentation_draft4.md   # current direction, main result and roadmap
├── v3_protocol.md                    # V3 experiment protocol and Amendment 1
├── day1_log.txt
├── day2_log.txt
└── day3_log.txt
```

## Verify the current project

Setup is described under [How to run](#how-to-run). Always activate `malicious_url_xai\.venv` before running project commands.

```powershell
cd malicious_url_xai
python -m pytest
python train_v3.py verify
cd ..\demo\urlens\backend
..\..\..\malicious_url_xai\.venv\Scripts\python.exe -m pytest -q
cd ..\extension
node --test shared\utils.test.mjs
```

Expected status (tests last confirmed 11 Dec 2026):

```text
73 passed                                                            # research tests
Verified: final model reloads and matches saved test probabilities.
60 passed                                                            # backend tests
tests 7, pass 7                                                      # extension tests
```


The saved XGBoost model prints a GPU-to-CPU fallback warning on a machine without a visible GPU. Verification is successful when it exits with code 0 and prints the message above.

## Check one URL

```powershell
python check.py "https://example.com/path"
```

`check.py` selects the latest available model, currently V3, and prints the normalized URL, predicted class and four class probabilities. For the explanation of a single URL, use the demo app (`demo/README.md`).

Known behaviour: because the dataset's short bare-domain URLs are mostly phishing, many benign short URLs are predicted as phishing. The model learned the dataset's habits, not the real web. Treat the tool as a research demonstration, not a security product.

## Pipeline commands

### V1 baseline and leakage analysis

```powershell
python prepare.py
python train.py
```

V1 provides the Random Forest baseline, the raw-versus-normalized ablation and the first hostname-overlap evidence.

### V2 classifier and preliminary SHAP/LIME study

```powershell
python prepare_v2.py
python train_v2.py baseline ablation lr rf xgb select final verify

python explain_v2.py
python explain_v2.py --stability
python explain_v2.py --retime
python analyze_v2.py --times explanation_times_retime.csv
```

V2 outputs are under `artifacts/v2/`, `results/v2/` and `results/v2/xai/`.

### V3 final classifier

Historical build sequence:

```powershell
python prepare_v3.py
python train_v3.py ablatesingle ensemble stack select
python train_v3.py final
python train_v3.py verify
```

The final V3 result already exists. Do **not** remove `results/v3/test_metrics.json` or rerun model selection to chase a better test score. For normal use, run only:

```powershell
python train_v3.py verify
```

V3 outputs are under `artifacts/v3/` and `results/v3/`.

### V3 explanation experiment

Historical sequence. The pilot and the main run have been run once and refuse to run again; their saved outputs are never regenerated.

```powershell
python freeze_v3.py
python explain_v3.py --pilot
python explain_v3.py --main
python analyze_v3.py
```

`analyze_v3.py` only reads saved values and can be rerun. Results are under `results/v3/xai/main/`; start with `xai_summary.json`, `case_table.csv` and `figures/`.

## Methodological safeguards

- URLs are normalized by removing a leading scheme and one leading `www.` before feature extraction.
- Normalized URLs with contradictory labels are removed, then duplicates are collapsed.
- V3 reuses the fixed V2 stratified train/validation/test split.
- The character TF-IDF vocabulary is fitted on training URLs only.
- No WHOIS, DNS, page content or network lookups are used.
- Candidate models are selected using validation metrics, not test metrics.
- Seed 42 is used for reproducibility.
- Saved models, predictions and feature order are verified after reload.
- The V3 explanation protocol (units, k, threshold, sample, tests) was fixed and committed before any V3 explanation was computed; the one later change is a dated amendment made before the main run.

## Important limitations

- The same test partition was reported in V1 and V2 before V3 was designed. V3 was evaluated once by its own final stage, but its result is not a fully independent confirmatory estimate.
- Approximately 75.3% of test URLs share a hostname with train+validation.
- V3 accuracy is 0.9683 on seen hostnames and 0.8881 on unseen hostnames.
- Character n-grams may learn repeated campaigns, templates, hostnames or source-specific text.
- The unseen-host group has only 21 defacement URLs.
- The model reflects the dataset's habits; many benign short URLs are predicted as phishing.
- SHAP/LIME agreement measures consistency, not explanation correctness. Both explainers give different top segments when the masking rule changes.
- The V3 explanation experiment covers only URLs with at least 6 segments (66.2% of test URLs, 34.7% of predicted-phishing URLs).
- Only one dataset is used; there is no external validation.

## Documentation

- `Research_Project_Documentation_Malicious_URL_XAI.docx` / `.pdf` — the Sem 3 report; it supersedes the drafts below where they differ.
- `documentation/project_documentation_draft4.md` — development record: idea, proposal draft, current status, next stages and a plain-English guide.
- `documentation/project_documentation_draft3.md` and `day3_log.txt` — V3 methodology, results and development log.
- `documentation/project_documentation_draft2.md` and `day2_log.txt` — V2 classifier and the preliminary SHAP/LIME record.
- `documentation/project_documentation_draft.md` and `day1_log.txt` — V1 baseline and the leakage finding.
