---
name: V3 web app (Stage 6)
overview: One local Streamlit page that classifies a URL with the frozen V3 stack and shows which parts of the URL moved the score, using the experiment's own exact-SHAP code. A small disclosed allowlist handles well-known domains. No training, no new experiment, nothing under results/ is overwritten.
todos:
  - id: deps
    content: Install streamlit with `-c requirements-lock.txt` so no pinned package changes; refresh requirements-lock.txt; run pytest and `train_v3.py verify`; commit
    status: pending
  - id: logic
    content: Write src/app_logic.py (analyze, allowlist match, safe HTML rendering, model-file checksum check) and tests/test_app_logic.py; commit
    status: pending
  - id: data
    content: Write app_data/allowlist.txt (hand-picked) and make_app_examples.py; draw candidate test URLs; Aryan picks the ones safe to show; commit app_data/examples.csv
    status: pending
  - id: page
    content: Write app.py (Streamlit page) and one headless smoke test; commit
    status: pending
  - id: cases
    content: Run the app by hand on the examples; save screenshots to documentation/app_screenshots/ and the everyday-URL cases to results/v3/app/everyday_cases.json; commit
    status: pending
  - id: docs
    content: Add "Run the web app" to README; update RSPJ4 current position and Draft 4 stage status; commit
    status: pending
isProject: false
---

# V3 web app (Stage 6)

Written 16 Nov 2026, after the V3 main run. Follows `RSPJ4.txt` section 8 and Draft 4 section 4.5.

## 1. What is built

A single Streamlit page, run locally with `streamlit run app.py` from `malicious_url_xai/`.

- **In:** one URL typed or chosen from example buttons.
- **Out:** the cleaned URL, the predicted class, four probabilities, and the URL with its parts coloured by how they moved the model's score.

It is a research demonstration. It is not a security product and the page says so.

## 2. Decisions this plan follows

| Decision | Reason |
|---|---|
| Web app, not a browser extension | The model is a 111 MB Python stack. An extension would need this same backend plus extra front-end work. |
| "No HTTPS" is never a reason | The scheme is removed before the model sees the URL (the leakage finding). Reasons come only from what the model sees. |
| Allowlist in the app layer, disclosed | V3 calls `google.com` phishing. The allowlist is shown as an app rule with the model's own answer still visible. It never enters any reported accuracy figure. |
| One explainer: exact SHAP, delete rule | It is the protocol's primary setting. SHAP and LIME agree closely on V3 (mean top-3 Jaccard 0.797), so a second explainer adds clutter. Exact SHAP values add up exactly to the change in probability. |
| Two colours, no "flagged because" list | For 34 of 50 phishing URLs in the main run, the score with every part deleted was higher than the score of the full URL. A one-directional list of reasons would be wrong for those. |
| The page states the masking rule | The top-3 parts change a lot between delete and placeholder masking (0.492 overlap). |
| Demo mainly on held-out test URLs | The model reflects the dataset, not today's web. |

## 3. One change from "reuse check.py"

The app reuses `StackModel` from `src/explain_v3.py`, not the functions inside `check.py`.

- `check.py` reloads the model on every call and has no way to score many masked strings at once.
- `StackModel` is the wrapper the experiment used. The main run confirmed it reproduces the saved test probabilities to 3.4e-8.
- `check.py` stays as the command-line tool and is not edited. A test asserts that the app and `check.py` give the same probabilities for the same URLs.

So the app reuses the *experiment's* code path, which is the stronger guarantee that the app explains the same model the paper explains.

## 4. Files

All new. No frozen file is edited (`results/v3/freeze.json` does not list `check.py`, `src/explain_v3.py` or `requirements-lock.txt`).

```text
malicious_url_xai/
├── app.py                      # Streamlit page only: widgets and layout
├── src/app_logic.py            # everything testable, no Streamlit import
├── app_data/
│   ├── allowlist.txt           # hand-picked domains, one per line
│   └── examples.csv            # example URLs for the buttons
├── make_app_examples.py        # draws candidate examples from the test set
├── tests/test_app_logic.py
└── results/v3/app/everyday_cases.json   # written once, for the report
documentation/app_screenshots/
```

## 5. What `src/app_logic.py` does

`analyze(model, raw_url) -> dict`, in this order:

1. **Input checks.** Strip whitespace. Reject empty input and input longer than 2,000 characters with a message. (In the throwaway check of section 9 an empty string scored 95.6% phishing, so it must never reach the model.)
2. **Clean.** `normalize_url` from `src/features.py`, the same function used for training. The page shows the cleaned URL and says the scheme and `www.` were removed.
3. **Classify.** `StackModel.predict_proba` on the cleaned URL. Predicted class = highest probability.
4. **Explain.** Units from `units()` (same segments, same cap of 10). `coalition_values` with the delete rule, then `exact_shapley`, for the predicted class. No LIME, no sampling, no seed. At most 1,024 model calls; the main run measured a median of 54 ms at 6 units and 440 ms at 10.
5. **Baseline.** Keep `v(empty)`, the score of the URL with every part deleted, and the leftover punctuation string.
6. **Allowlist.** See section 7.

Edge cases:

- **0 parts** (for example `./?`): show the prediction only, with "nothing to explain".
- **1 or 2 parts:** explain them all; no "top 3".
- **Fewer than 6 parts:** explanation is shown with a note that such URLs were outside the study.
- **More than 10 segments:** neighbouring segments are merged into 10 parts, exactly as in the experiment; a merged part is coloured as one span.

`check_model_files()` hashes `final_model.joblib`, `ngram_vectorizer.joblib` and `feature_names.json` and compares them with `results/v3/freeze.json`. The page footer shows "V3, frozen 15 Nov 2026, checksum verified". The full 46-file check is not run on every start because it is slow.

## 6. The page

```text
[ title ]  Malicious URL check — research demonstration
[ note  ]  Trained on an old public dataset. It reads only the text of the URL
           and never opens it. It makes mistakes on everyday sites.

[ URL box                                        ] [ Check ]
Examples from the held-out test set:  [..] [..] [..] [..]
Everyday URLs the model gets wrong:   [..] [..] [..]

Cleaned URL:   mail.google.com/mail/u/0/        (scheme and www. removed)
Allowlist:     (only if matched; see section 7)
Prediction:    PHISHING  92.9%
               benign ..% | defacement ..% | malware ..% | phishing 92.9%

How the parts of the URL moved the phishing score
  mail . google . com / mail / u / 0 /          <- coloured spans
  With every part deleted ( ..//// ) the model scores 92.1%.
  The parts move it to 92.9%:
  part      effect
  com       -13.2 points   lowers the phishing score
  mail      +6.3 points    raises the phishing score
  ...
How this is computed (expander)
```

Rules for this section:

- **Two colours:** one for parts that raise the predicted class's score, one for parts that lower it. Strength of colour follows the size of the effect. Parts with an effect under 0.5 points stay uncoloured (a display choice only).
- **Always show the baseline sentence** ("with every part deleted the model scores X%"). It is what makes the phishing cases honest.
- **Effects are in percentage points** and add up exactly to (full score − baseline score). A test checks this.
- **Top 3** parts by size of effect are marked when the URL has at least 3 parts, matching k = 3 in the study.
- **"How this is computed" expander:** "Each part is deleted in every combination, the URL is re-scored each time, and each part gets its average effect (exact Shapley values). Replacing parts with other characters instead of deleting them can give different top parts."
- **Forbidden wording:** "no HTTPS", "safe", "flagged because".

## 7. Allowlist

- **Source:** about 20 hand-picked, widely known domains in `app_data/allowlist.txt` (for example `google.com`, `youtube.com`, `wikipedia.org`, `github.com`, `amazon.com`, `microsoft.com`, `apple.com`, `paypal.com`). The file header says it is hand-picked and dated. A ranked list such as Tranco would need a download and a citation for no real gain in a demo.
- **Match rule:** take the hostname of the cleaned URL, lower-case it, and match when it equals a listed domain or ends with `.` + a listed domain. Nothing else counts.
- **Must not match** (each is a test):
  - `paypal.com.secure-login.verify-account.xyz/update`: the real host ends in `.xyz`;
  - `google.com@evil.example/login`: the real host is `evil.example`;
  - `evil.example/google.com`: the name is only in the path;
  - `notgoogle.com`.
- **On screen:** "`google.com` is on this app's allowlist of well-known sites, so the app shows it as *well-known site*. The model alone said: phishing 88.0%." The model's probabilities and explanation stay visible below.
- **Honest limit, stated on the page:** being on the allowlist means the site is well known, not that this exact page is safe. Well-known sites also host user content.

## 8. Example URLs

Two groups of buttons, clearly labelled.

**Held-out test URLs** (`app_data/examples.csv`):

- `make_app_examples.py` reads `results/v3/test_predictions.csv` and, with seed 42, draws 5 candidates for each of 10 slots: 2 correct predictions per class with at least 6 segments, 1 phishing URL predicted benign and 1 benign URL predicted phishing.
- **Aryan picks one per slot.** Reason: the dataset contains adult and offensive URLs (the main run's case table has one that looks like an adult site), and these will be on a projector. This pick is a presentation choice, not a research result, and the file header says so.
- The two wrong predictions are kept on purpose. A demo with only successes is less defensible than one that shows a known mistake.

**Everyday URLs the model gets wrong** (not from the dataset): `https://www.google.com`, `https://mail.google.com/mail/u/0/`, `http://paypal.com.secure-login.verify-account.xyz/update`.

## 9. The Google case for the report

A throwaway check on 16 Nov 2026 (not a saved result yet) gave:

| URL | Model | Score with every part deleted | Effect of the parts |
|---|---|---|---|
| `google.com` | phishing 88.0% | 95.3% for the string `.` | `google` −2.6 points, `com` −4.6 points |
| `mail.google.com/mail/u/0/` | phishing 92.9% | 92.1% for `..////` | `com` −13.2, `mail` +6.3 and +4.4, others small |
| fake PayPal URL | benign 91.3% | 36.0% | `xyz` +55.8, `com` +22.6, `login` +17.7, `verify` −22.2 |

This is the "explainer reveals dataset bias" example: the model already calls a bare `.` phishing at 95%, and the word `google` hardly moves it. The model is reacting to the shape of the URL, not to its words. For the fake PayPal URL the ending `xyz` is what pushes it to benign.

Step `cases` saves these through `analyze()` into `results/v3/app/everyday_cases.json` so the report can cite a file. They are three anecdotes, not a measurement, and are reported as such.

## 10. Safety rules for the page

- The app never opens, fetches or resolves a URL.
- URLs are shown as plain text only, never as clickable links. Malware and phishing URLs from the dataset may still be live.
- The coloured URL is built as HTML, so every piece of user text is escaped with `html.escape` first. A test feeds `<script>` and `"><img>` inputs.
- Nothing typed into the app is logged or written to disk. The app writes no files.

## 11. Steps, in order, each committed before the next

1. **deps.** `pip install streamlit -c requirements-lock.txt`. A dry run on 16 Nov showed this adds streamlit 1.67.0 and its own dependencies and changes none of the pinned packages. If the real install wants to change numpy, pandas, scikit-learn, xgboost, lightgbm or pyarrow, stop. Then `pip freeze` into `requirements-lock.txt`, run `pytest` (70 pass) and `python train_v3.py verify`.
2. **logic.** `src/app_logic.py` and its tests.
3. **data.** Allowlist file; candidate examples; Aryan's pick.
4. **page.** `app.py`, with `st.cache_resource` so the model loads once, and one headless smoke test using `streamlit.testing.v1.AppTest`.
5. **cases.** Manual run, screenshots, `everyday_cases.json`.
6. **docs.** README, `RSPJ4.txt`, Draft 4.

## 12. Tests (done when all pass)

- App probabilities equal `check.py`'s output for the example URLs (to 1e-6).
- Effects add up to full score minus baseline score (to 1e-6) for every example.
- For a URL from the main sample (one that cleaning leaves unchanged), the app's effects equal the saved `shap_values.csv` delete-rule values (to 1e-9). This proves the app shows the paper's explanation.
- Allowlist: the four "must not match" cases, plus `mail.google.com`, `GOOGLE.COM` and `google.com:443` matching.
- Input checks: empty, whitespace, over-long.
- Edge cases: 0, 1, 2, 5 and more than 10 segments.
- HTML escaping.
- `check_model_files()` fails on a changed temp file.
- Headless smoke test: the page loads and one example renders without an exception.
- `check_frozen("v3")` still clean; `git status` shows nothing changed under `results/` except the new `results/v3/app/` file.

## 13. Risks

| Risk | Handling |
|---|---|
| An evaluator types an everyday URL and the model is wrong | Banner on the page, allowlist, examples first, and the wrong cases shown openly as a limitation. |
| The allowlist looks like hiding a weakness | The model's own answer is always shown next to it, and the list is in the report. |
| An allowlisted site hosts a bad page | Wording on the page: well known, not safe. |
| An offensive URL on the projector | Manual pick of examples (section 8). |
| Installing Streamlit changes a pinned library | Constraint file, then `pytest` and `verify`. |
| Slow first load | The model loads once (`st.cache_resource`) with a spinner. Start the app before the presentation. |
| Explanation on very short URLs looks thin | Note under 6 segments; the baseline sentence carries the meaning (section 9). |

## 14. Not in this plan

- Hosting the app online (the model files are not in git; local demo is enough).
- A browser extension.
- Showing LIME, placeholder masking, or explanations for classes other than the predicted one.
- Any change to the model, the features, `check.py`, the protocol or saved results.
- The report and slides (Stage 7).
