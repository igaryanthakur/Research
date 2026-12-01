const API = 'http://127.0.0.1:8000';
const DASHBOARD = 'http://127.0.0.1:5000/dashboard';
const VISIBLE = 0.005;
const SHOWN_PARTS = 6;
const TITLES = { MALICIOUS: 'Malicious', BENIGN: 'Benign', WELL_KNOWN: 'Well-known site' };

const $ = id => document.getElementById(id);
const pct = p => `${(100 * p).toFixed(1)}%`;
const points = e => `${e >= 0 ? '+' : ''}${(100 * e).toFixed(1)}`;
const tone = (e, a) => (e >= 0 ? `rgba(251,146,60,${a})` : `rgba(56,189,248,${a})`);

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderUrl(cleaned, parts) {
  const box = $('cleaned');
  box.replaceChildren();
  const max = Math.max(...parts.map(p => Math.abs(p.effect)), 1e-9);
  let pos = 0;
  for (const p of parts) {
    if (p.start > pos) box.append(el('span', 'g', cleaned.slice(pos, p.start)));
    const span = el('span', 'p', cleaned.slice(p.start, p.end));
    if (Math.abs(p.effect) >= VISIBLE) span.style.background = tone(p.effect, 0.15 + 0.6 * Math.abs(p.effect) / max);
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
  const max = Math.max(...parts.map(p => Math.abs(p.effect)), 1e-9);
  [...parts].sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)).slice(0, SHOWN_PARTS).forEach(p => {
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

function render(r) {
  const v3 = r.v3;
  const verdict = $('verdict');
  verdict.className = `verdict ${r.verdict}`;
  verdict.replaceChildren(el('b', '', TITLES[r.verdict]), el('span', '', `model: ${v3.predicted_class} ${pct(r.confidence)}`));

  $('allow').hidden = !v3.allowlist_match;
  if (v3.allowlist_match) {
    $('allow').textContent = `${v3.allowlist_match} is on the app's disclosed allowlist. The model alone said: ` +
      `${v3.predicted_class} ${pct(r.confidence)}. Well known does not mean this page is harmless.`;
  }
  renderUrl(v3.cleaned, v3.parts);
  document.querySelectorAll('.cls').forEach(n => { n.textContent = v3.predicted_class; });
  $('baseline').textContent = v3.n_units === 0
    ? 'This address has no letter or digit parts, so there is nothing to explain.'
    : `With every part deleted ('${v3.empty_string}') the model scores ${v3.predicted_class} at ` +
      `${pct(v3.v_empty)}; the parts move it to ${pct(v3.v_full)}. Effects in points:`;
  renderBars(v3.parts);
  $('note').hidden = v3.in_study_range;
  $('note').textContent = `This URL has ${v3.n_segments} parts; URLs with fewer than 6 were outside the explanation study.`;
  $('result').hidden = false;
}

async function analyse(url) {
  $('error').hidden = true;
  $('go').disabled = true;
  try {
    const body = new FormData();
    body.append('threat_type', 'url');
    body.append('content', url);
    const res = await fetch(`${API}/api/v1/analyze`, { method: 'POST', body });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || `Request failed (${res.status})`);
    render(data);
  } catch (e) {
    $('result').hidden = true;
    $('error').hidden = false;
    $('error').textContent = e.message === 'Failed to fetch'
      ? 'Backend not reachable on 127.0.0.1:8000. Start it first (see demo/README.md).'
      : e.message;
  } finally {
    $('go').disabled = false;
  }
}

async function init() {
  fetch(`${API}/api/v1/health`).then(r => r.json()).then(h => {
    $('status').textContent = h.status === 'ok' ? 'V3 online' : 'loading';
    $('status').className = `status ${h.status === 'ok' ? 'up' : 'down'}`;
  }).catch(() => { $('status').textContent = 'offline'; $('status').className = 'status down'; });

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url && /^https?:/i.test(tab.url)) $('url').value = tab.url;

  $('form').addEventListener('submit', e => {
    e.preventDefault();
    if ($('url').value.trim()) analyse($('url').value.trim());
  });
  $('open').addEventListener('click', () => {
    chrome.tabs.create({ url: `${DASHBOARD}?url=${encodeURIComponent($('url').value.trim())}` });
  });
  if ($('url').value) analyse($('url').value);
}

init();
