const VISIBLE = 0.005;
const SHOWN_PARTS = 6;
const CLASS_TITLES = {
  benign: 'Benign',
  phishing: 'Phishing',
  malware: 'Malware',
  defacement: 'Defacement',
};

const $ = (id) => document.getElementById(id);
const pct = (p) => `${(100 * p).toFixed(1)}%`;
const points = (e) => `${e >= 0 ? '+' : ''}${(100 * e).toFixed(1)}`;
const tone = (e, a) => (e >= 0 ? `rgba(251,146,60,${a})` : `rgba(56,189,248,${a})`);

let currentResult = null;
let narrationAvailable = false;
let activeTabId = null;

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function send(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (res) => {
      if (chrome.runtime.lastError) resolve({ error: chrome.runtime.lastError.message });
      else resolve(res);
    });
  });
}

/** Normalize legacy cached results so the UI never shows allowlist / WELL_KNOWN. */
function normalizeResult(r) {
  if (!r || typeof r !== 'object') return r;
  const v3 = r.v3 || {};
  const cls = v3.predicted_class;
  const modelVerdict =
    r.model_verdict ||
    (cls && cls !== 'bypassed' && cls !== 'allowed'
      ? cls === 'benign'
        ? 'BENIGN'
        : 'MALICIOUS'
      : r.verdict);
  const verdict =
    r.verdict === 'ERROR' || r.verdict === 'BYPASSED' || r.verdict === 'PENDING'
      ? r.verdict
      : modelVerdict === 'MALICIOUS' || modelVerdict === 'BENIGN'
        ? modelVerdict
        : r.verdict === 'WELL_KNOWN'
          ? modelVerdict || 'BENIGN'
          : r.verdict;

  let pb = r.public_briefing;
  const looksLegacy =
    !pb?.summary ||
    /allow\s*-?list|well[-\s]?known/i.test(
      [pb?.summary, pb?.advice, ...(pb?.noticed || []), r.explanation, r.action].join(' '),
    );
  if (looksLegacy && cls && v3.probabilities?.[cls] != null) {
    const conf = r.confidence ?? v3.probabilities[cls];
    const score = r.risk_score ?? 0;
    const band = r.risk_band || 'N/A';
    const parts = Array.isArray(v3.parts) ? [...v3.parts].sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)).slice(0, 3) : [];
    const noticed = parts.map((p) =>
      p.effect >= 0
        ? `The piece '${p.text}' most supported the ${cls} prediction (${points(p.effect)}).`
        : `The piece '${p.text}' pulled against the ${cls} prediction (${points(p.effect)}).`,
    );
    if (!noticed.length && v3.explained === false) {
      noticed.push('This was a quick scan of the link text.');
    }
    pb = {
      summary: `Our model classifies this link as ${cls} with ${pct(conf)} confidence (risk ${band}, ${score}/100).`,
      noticed,
      advice:
        r.action && !/allow\s*-?list|well[-\s]?known/i.test(r.action)
          ? r.action
          : cls === 'benign'
            ? 'Based on the link text alone, this looks low-risk. Stay alert for unusual login prompts or downloads — the page itself is not inspected.'
            : `Treat this link with caution. The model reads it as ${cls}.`,
      disclaimer:
        'This check scores the text of the link only. It does not open the page or inspect downloads.',
    };
  }

  return {
    ...r,
    verdict,
    model_verdict: modelVerdict || r.model_verdict,
    public_briefing: pb || r.public_briefing,
  };
}

function renderUrl(cleaned, parts) {
  const box = $('cleaned');
  box.replaceChildren();
  if (!parts?.length) {
    box.textContent = cleaned || '';
    return;
  }
  const max = Math.max(...parts.map((p) => Math.abs(p.effect)), 1e-9);
  let pos = 0;
  for (const p of parts) {
    if (p.start > pos) box.append(el('span', 'g', cleaned.slice(pos, p.start)));
    const span = el('span', 'p', cleaned.slice(p.start, p.end));
    if (Math.abs(p.effect) >= VISIBLE) {
      span.style.background = tone(p.effect, 0.15 + (0.6 * Math.abs(p.effect)) / max);
    }
    if (p.top) span.style.borderBottom = '2px solid #fff';
    span.title = `${p.text}: ${points(p.effect)} points`;
    box.append(span);
    pos = p.end;
  }
  if (pos < cleaned.length) box.append(el('span', 'g', cleaned.slice(pos)));
}

function renderBars(parts) {
  const box = $('bars');
  box.replaceChildren();
  if (!parts?.length) return;
  const max = Math.max(...parts.map((p) => Math.abs(p.effect)), 1e-9);
  [...parts]
    .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect))
    .slice(0, SHOWN_PARTS)
    .forEach((p) => {
      const row = el('div', 'bar');
      row.append(el('span', p.top ? 't top' : 't', p.text));
      const track = el('div', 'track');
      const fill = el('div', 'fill');
      fill.style.width = `${(50 * Math.abs(p.effect)) / max}%`;
      fill.style.background = tone(p.effect, 1);
      fill.style[p.effect >= 0 ? 'left' : 'right'] = '50%';
      track.append(fill);
      row.append(track);
      const v = el('span', 'v', points(p.effect));
      v.style.color = tone(p.effect, 1);
      row.append(v);
      box.append(row);
    });
}

function setState(text, kind) {
  const s = $('state');
  s.textContent = text;
  s.className = `state ${kind || ''}`;
  s.hidden = !text;
}

function renderPublic(r) {
  const pb = r.public_briefing || {};
  // Never fall back to research explanation (that path used to dump allowlist copy).
  $('summary').textContent = pb.summary || '';
  const ul = $('noticed');
  ul.replaceChildren();
  (pb.noticed || []).forEach((line) => ul.append(el('li', '', line)));
  $('advice').textContent = pb.advice || '';
  $('disclaimer').textContent = pb.disclaimer || '';

  const isAi = r.narration_mode === 'llm_polish';
  $('aiBadge').hidden = !isAi;
  const canPolish =
    narrationAvailable &&
    !isAi &&
    r.verdict !== 'ERROR' &&
    r.verdict !== 'BYPASSED' &&
    Boolean(pb.summary || r.public_briefing_offline?.summary);
  $('polish').hidden = !canPolish;
}

function render(raw) {
  const r = normalizeResult(raw);
  currentResult = r;
  $('error').hidden = true;
  if (!r) {
    $('result').hidden = true;
    return;
  }

  if (r.verdict === 'ERROR') {
    $('result').hidden = true;
    $('error').hidden = false;
    $('error').textContent = r.public_briefing?.summary || r.explanation || 'Scan failed.';
    setState('Error — not treated as benign', 'err');
    return;
  }

  const v3 = r.v3 || {};
  const cls = v3.predicted_class || '';
  const title =
    r.verdict === 'BYPASSED'
      ? 'Not scanned'
      : CLASS_TITLES[cls] || (r.verdict === 'MALICIOUS' ? 'Malicious' : 'Benign');
  const ringClass =
    r.verdict === 'BYPASSED'
      ? 'BYPASSED'
      : r.verdict === 'MALICIOUS' || (cls && cls !== 'benign' && cls !== 'allowed' && cls !== 'bypassed')
        ? 'MALICIOUS'
        : 'BENIGN';

  const verdict = $('verdict');
  verdict.className = `verdict ${ringClass}`;
  const classLabel = cls
    ? `${pct(r.confidence || 0)} confidence · risk ${r.risk_score}`
    : `risk ${r.risk_score}`;
  verdict.replaceChildren(el('b', '', title), el('span', '', classLabel));

  $('allow').hidden = true;
  renderPublic(r);

  renderUrl(v3.cleaned || v3.input || '', v3.parts || []);
  document.querySelectorAll('.cls').forEach((n) => {
    n.textContent = cls || '';
  });

  const explained = v3.explained !== false && (v3.parts || []).length > 0;
  $('legend').hidden = !explained;
  $('tech').hidden = r.verdict === 'BYPASSED' && !explained;
  if (!explained) {
    $('baseline').textContent =
      v3.explained === false
        ? 'Fast scan: segment explanation skipped. Use Analyse for full SHAP.'
        : '';
  } else {
    $('baseline').textContent =
      `With every part deleted ('${v3.empty_string}') the model scores ${v3.predicted_class} at ` +
      `${pct(v3.v_empty)}; the parts move it to ${pct(v3.v_full)}. Effects in points:`;
  }
  renderBars(v3.parts || []);
  $('note').hidden = !v3.explained || v3.in_study_range !== false;
  if (v3.explained && v3.in_study_range === false) {
    $('note').textContent =
      `This URL has ${v3.n_segments} parts; URLs with fewer than 6 were outside the explanation study.`;
  }
  $('result').hidden = false;
  setState(`Last scan · ${r.detection_mode || 'v3'} · ${r.narration_mode || 'offline_template'}`, 'ok');
}

async function analyse(url, explain = true) {
  $('error').hidden = true;
  $('go').disabled = true;
  setState('Scanning…', 'pending');
  try {
    const res = await send({
      type: 'SCAN_URL',
      url,
      explain,
      polish: explain,
      remember: true,
      tabId: activeTabId,
    });
    if (res?.error) throw new Error(res.error);
    render(res.result);
  } catch (e) {
    $('result').hidden = true;
    $('error').hidden = false;
    $('error').textContent = e.message || String(e);
    setState('Error', 'err');
  } finally {
    $('go').disabled = false;
  }
}

async function init() {
  const health = await send({ type: 'HEALTH' });
  narrationAvailable = Boolean(health?.health?.narration_available);
  if (health?.ok) {
    $('status').textContent = narrationAvailable ? 'V3 + AI wording' : 'V3 online';
    $('status').className = 'status up';
  } else {
    $('status').textContent = 'offline';
    $('status').className = 'status down';
  }

  const settings = await send({ type: 'GET_SETTINGS' });
  if (settings?.backendUrl) $('api').value = settings.backendUrl;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id ?? null;
  if (tab?.url && /^https?:/i.test(tab.url)) $('url').value = tab.url;

  let shown = false;
  if (activeTabId != null) {
    const cached = await send({ type: 'GET_TAB_RESULT', tabId: activeTabId });
    if (cached?.result) {
      render(cached.result);
      shown = true;
      if (cached.url && !$('url').value) $('url').value = cached.url;
    }
  }

  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    if ($('url').value.trim()) analyse($('url').value.trim(), true);
  });
  $('open').addEventListener('click', () => {
    const dash = settings?.dashboardUrl || 'http://127.0.0.1:5000/dashboard';
    chrome.tabs.create({ url: `${dash}?url=${encodeURIComponent($('url').value.trim())}` });
  });
  $('polish').addEventListener('click', async () => {
    if (!currentResult) return;
    $('polish').disabled = true;
    $('polish').textContent = 'Rewriting…';
    const res = await send({
      type: 'NARRATE',
      result: currentResult,
      remember: true,
      tabId: activeTabId,
      url: $('url').value.trim(),
    });
    $('polish').disabled = false;
    $('polish').textContent = 'Rewrite in plain English';
    if (!res?.ok) {
      $('error').hidden = false;
      $('error').textContent = res?.error || 'Narration failed';
      return;
    }
    render(res.result);
  });
  $('saveApi').addEventListener('click', async () => {
    const res = await send({ type: 'SET_SETTINGS', backendUrl: $('api').value.trim() });
    if (!res?.ok) {
      $('error').hidden = false;
      $('error').textContent = res?.error || 'Could not save settings';
    } else {
      setState(`Backend: ${res.backendUrl}`, 'ok');
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'PAGE_RESULT' && msg.result) {
      if (activeTabId != null && msg.tabId != null && msg.tabId !== activeTabId) return;
      render(msg.result);
      if (msg.url) $('url').value = msg.url;
    }
  });

  // Always re-scan so we do not keep stale WELL_KNOWN / allowlist copy from an old backend.
  if ($('url').value) analyse($('url').value, true);
  else if (!shown) setState('Open an http(s) page to auto-scan', 'bypass');
}

init();
