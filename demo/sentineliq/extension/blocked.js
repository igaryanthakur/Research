(() => {
  const params = new URLSearchParams(location.search);
  const destFromQuery = params.get('url') || '';
  let dest = destFromQuery;
  let currentResult = null;
  let narrationAvailable = false;

  const $ = (id) => document.getElementById(id);

  function send(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, (res) => {
        if (chrome.runtime.lastError) resolve(null);
        else resolve(res);
      });
    });
  }

  function paint(result, fallbackUrl) {
    currentResult = result;
    const v3 = result?.v3 || {};
    dest = v3.input || fallbackUrl || dest;
    const cls = v3.predicted_class || params.get('class') || 'malicious';
    const risk = result?.risk_score ?? params.get('risk') || '';
    $('meta').textContent = [cls, risk !== '' && `risk ${risk}`].filter(Boolean).join(' · ');
    $('dest').textContent = dest || '(unknown destination)';
    $('title').textContent =
      cls === 'benign' ? 'This destination looks low-risk' : `This destination looks like ${cls}`;

    const pb = result?.public_briefing || {};
    const legacy = /allow\s*-?list|well[-\s]?known/i.test(
      [pb.summary, pb.advice, result?.explanation, result?.action].filter(Boolean).join(' '),
    );
    $('summary').textContent = !legacy && pb.summary
      ? pb.summary
      : `Our model classifies this link as ${cls}` +
        (result?.confidence != null ? ` with ${(100 * result.confidence).toFixed(1)}% confidence` : '') +
        '.';
    const ul = $('noticed');
    ul.replaceChildren();
    const noticed = (!legacy && pb.noticed) || [];
    noticed.forEach((line) => {
      const li = document.createElement('li');
      li.textContent = line;
      ul.appendChild(li);
    });
    $('advice').textContent =
      (!legacy && pb.advice) ||
      'Treat this link with caution. Do not enter passwords or personal details here.';
    $('disclaimer').textContent =
      pb.disclaimer ||
      'This check scores the text of the link only. It does not open the page or inspect downloads.';

    const isAi = result?.narration_mode === 'llm_polish' && !legacy;
    $('aiBadge').hidden = !isAi;
    const canPolish =
      narrationAvailable &&
      !isAi &&
      Boolean(pb.summary || result?.public_briefing_offline?.summary);
    $('polish').hidden = !canPolish;
  }

  async function init() {
    const health = await send({ type: 'HEALTH' });
    narrationAvailable = Boolean(health?.health?.narration_available);

    const stored = await send({ type: 'GET_BLOCK_RESULT' });
    if (stored?.result && (!destFromQuery || stored.url === destFromQuery || !stored.url)) {
      paint(stored.result, stored.url || destFromQuery);
    } else if (stored?.result && destFromQuery && stored.url && stored.url.includes(destFromQuery.slice(0, 40))) {
      paint(stored.result, destFromQuery);
    } else {
      paint(null, destFromQuery);
    }

    $('back').addEventListener('click', () => {
      if (history.length > 1) history.back();
      else location.href = 'https://www.google.com/';
    });

    $('polish').addEventListener('click', async () => {
      if (!currentResult) return;
      $('polish').disabled = true;
      $('polish').textContent = 'Rewriting…';
      const res = await send({
        type: 'NARRATE',
        result: currentResult,
        updateBlock: true,
        url: dest,
      });
      $('polish').disabled = false;
      $('polish').textContent = 'Rewrite in plain English';
      if (res?.ok) paint(res.result, dest);
    });

    const confirm = $('confirm');
    const go = $('go');
    let seconds = 5;
    let timer = null;

    function tick() {
      go.textContent = seconds > 0 ? `Proceed in ${seconds}…` : 'Proceed anyway';
      go.disabled = !(confirm.checked && seconds <= 0);
    }

    function startCountdown() {
      clearInterval(timer);
      seconds = 5;
      tick();
      timer = setInterval(() => {
        seconds -= 1;
        if (seconds <= 0) clearInterval(timer);
        tick();
      }, 1000);
    }

    confirm.addEventListener('change', () => {
      if (confirm.checked) startCountdown();
      else {
        clearInterval(timer);
        seconds = 5;
        tick();
      }
    });
    tick();

    go.addEventListener('click', async () => {
      if (go.disabled || !dest) return;
      go.disabled = true;
      const tab = await chrome.tabs.getCurrent().catch(() => null);
      chrome.runtime.sendMessage(
        { type: 'WHITELIST_AND_NAVIGATE', url: dest, tabId: tab?.id },
        (res) => {
          if (chrome.runtime.lastError || !res?.ok) {
            go.disabled = false;
            go.textContent = 'Could not allow — try again';
          }
        },
      );
    });
  }

  init();
})();
