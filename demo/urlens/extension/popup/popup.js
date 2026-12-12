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

const AI_LABEL = {
  ai_wording: { text: 'AI wording · score from V3', off: false },
  ai_unavailable: { text: 'AI wording unavailable · template text', off: true },
};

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
  $('summary').textContent = pb.summary || '';
  const ul = $('noticed');
  ul.replaceChildren();
  (pb.noticed || []).forEach((line) => ul.append(el('li', '', line)));
  $('advice').textContent = pb.advice || '';
  $('disclaimer').textContent = pb.disclaimer || '';

  const label = AI_LABEL[r.narration_mode];
  $('aiBadge').hidden = !label;
  if (label) {
    $('aiBadge').textContent = label.text;
    $('aiBadge').className = `ai-badge${label.off ? ' off' : ''}`;
  }
}

function render(r) {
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
  const ringClass = r.verdict === 'BYPASSED' || r.verdict === 'MALICIOUS' ? r.verdict : 'BENIGN';

  const verdict = $('verdict');
  verdict.className = `verdict ${ringClass}`;
  const classLabel = cls
    ? `${pct(r.confidence || 0)} confidence · risk ${r.risk_score}`
    : `risk ${r.risk_score}`;
  verdict.replaceChildren(el('b', '', title), el('span', '', classLabel));

  renderPublic(r);

  renderUrl(v3.cleaned || v3.input || '', v3.parts || []);
  document.querySelectorAll('.cls').forEach((n) => {
    n.textContent = cls || '';
  });

  const explained = v3.explained !== false && (v3.parts || []).length > 0;
  $('legend').hidden = !explained;
  $('tech').hidden =
    (r.verdict === 'BYPASSED' || r.detection_mode === 'well_known_domain') && !explained;
  if (!explained) {
    $('baseline').textContent =
      v3.explained === false
        ? 'Quick scan: segment explanation skipped. Use Analyse for full SHAP.'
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
  setState(`Last scan · ${r.detection_mode || 'v3'}`, 'ok');
}

async function analyse(url) {
  $('error').hidden = true;
  $('go').disabled = true;
  setState('Scanning…', 'pending');
  try {
    const res = await send({ type: 'SCAN_URL', url, explain: true, remember: true, tabId: activeTabId });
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
  if (health?.ok) {
    $('status').textContent = health.health?.ai_wording_configured ? 'V3 + AI wording' : 'V3 online · no AI key';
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
    if ($('url').value.trim()) analyse($('url').value.trim());
  });
  $('open').addEventListener('click', () => {
    const dash = settings?.dashboardUrl || 'http://127.0.0.1:5000/dashboard';
    chrome.tabs.create({ url: `${dash}?url=${encodeURIComponent($('url').value.trim())}` });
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

  if (!shown && $('url').value) analyse($('url').value);
  else if (!shown) setState('Open an http(s) page to auto-scan', 'bypass');
}

init();
