const VISIBLE = 0.005;
const SHOWN_PARTS = 6;
const TITLES = {
  MALICIOUS: 'Malicious',
  BENIGN: 'Benign',
  WELL_KNOWN: 'Well-known site',
  BYPASSED: 'Not scanned',
  ERROR: 'Scan failed',
  PENDING: 'Scanning…',
};

const $ = (id) => document.getElementById(id);
const pct = (p) => `${(100 * p).toFixed(1)}%`;
const points = (e) => `${e >= 0 ? '+' : ''}${(100 * e).toFixed(1)}`;
const tone = (e, a) => (e >= 0 ? `rgba(251,146,60,${a})` : `rgba(56,189,248,${a})`);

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

function render(r) {
  $('error').hidden = true;
  if (!r) {
    $('result').hidden = true;
    return;
  }

  if (r.verdict === 'ERROR') {
    $('result').hidden = true;
    $('error').hidden = false;
    $('error').textContent = r.explanation || 'Scan failed.';
    setState('Error — not treated as benign', 'err');
    return;
  }

  if (r.verdict === 'BYPASSED') {
    $('result').hidden = false;
    const verdict = $('verdict');
    verdict.className = 'verdict BYPASSED';
    verdict.replaceChildren(
      el('b', '', TITLES.BYPASSED),
      el('span', '', 'URL analysis skipped'),
    );
    $('allow').hidden = true;
    $('brief').textContent = r.explanation || '';
    $('cleaned').textContent = r.v3?.input || '';
    $('legend').hidden = true;
    $('baseline').textContent = r.action || '';
    $('bars').replaceChildren();
    $('note').hidden = true;
    setState('Bypassed (not a benign verdict)', 'bypass');
    return;
  }

  const v3 = r.v3 || {};
  const verdict = $('verdict');
  verdict.className = `verdict ${r.verdict}`;
  const classLabel = v3.predicted_class
    ? `model: ${v3.predicted_class} ${pct(r.confidence || 0)} · risk ${r.risk_score}`
    : `risk ${r.risk_score}`;
  verdict.replaceChildren(el('b', '', TITLES[r.verdict] || r.verdict), el('span', '', classLabel));

  $('allow').hidden = !v3.allowlist_match;
  if (v3.allowlist_match) {
    $('allow').textContent =
      `${v3.allowlist_match} is on the app's disclosed allowlist. The model alone said: ` +
      `${v3.predicted_class} ${pct(r.confidence)}. Well known does not mean this page is harmless.`;
  }

  $('brief').textContent = r.explanation || '';
  renderUrl(v3.cleaned || '', v3.parts || []);
  document.querySelectorAll('.cls').forEach((n) => {
    n.textContent = v3.predicted_class || '';
  });

  const explained = v3.explained !== false && (v3.parts || []).length > 0;
  $('legend').hidden = !explained;
  if (!explained) {
    $('baseline').textContent = v3.explained === false
      ? 'Fast scan: segment explanation skipped. Use Analyse for full SHAP.'
      : (r.action || '');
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

async function analyse(url, explain = true) {
  $('error').hidden = true;
  $('go').disabled = true;
  setState('Scanning…', 'pending');
  try {
    const res = await send({ type: 'SCAN_URL', url, explain, remember: true });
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
    $('status').textContent = 'V3 online';
    $('status').className = 'status up';
  } else {
    $('status').textContent = 'offline';
    $('status').className = 'status down';
  }

  const settings = await send({ type: 'GET_SETTINGS' });
  if (settings?.backendUrl) $('api').value = settings.backendUrl;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url && /^https?:/i.test(tab.url)) $('url').value = tab.url;

  let shown = false;
  if (tab?.id != null) {
    const cached = await send({ type: 'GET_TAB_RESULT', tabId: tab.id });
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
  $('saveApi').addEventListener('click', async () => {
    const res = await send({ type: 'SET_SETTINGS', backendUrl: $('api').value.trim() });
    $('error').hidden = !res || res.ok;
    if (!res?.ok) {
      $('error').hidden = false;
      $('error').textContent = res?.error || 'Could not save settings';
    } else {
      setState(`Backend: ${res.backendUrl}`, 'ok');
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'PAGE_RESULT' && msg.result) {
      if (tab?.id != null && msg.tabId != null && msg.tabId !== tab.id) return;
      render(msg.result);
      if (msg.url) $('url').value = msg.url;
    }
  });

  if (!shown && $('url').value) analyse($('url').value, true);
  else if (!shown) setState('Open an http(s) page to auto-scan', 'bypass');
}

init();
